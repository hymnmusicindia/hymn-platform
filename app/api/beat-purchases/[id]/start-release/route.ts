import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { createNotificationOnce } from "@/lib/notifications";
import { logAuditEvent } from "@/lib/audit-log";
import { ensureClaimedContributorParty, syncTrackContributions } from "@/lib/contributor-identity";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(); if ("error" in user) return user.error;
  const raw = await request.text();
  let options: {package?:string;returnTo?:string} = {};
  try { options = raw ? JSON.parse(raw) : {}; if (!options || typeof options !== 'object' || Array.isArray(options) || (options.package && options.package !== 'BEAT_SINGLE_120_V1')) throw Error(); }
  catch { return NextResponse.json({error:'Invalid release package.'},{status:400}); }
  const href = (id:number) => options.returnTo === 'bundles' ? `/bundles?resume=${id}&service=distribution` : `/distribution/start?resume=${id}`;
  const purchaseId = Number((await params).id);
  if(!Number.isSafeInteger(purchaseId)||purchaseId<=0)return NextResponse.json({error:'Invalid beat purchase.'},{status:400});
  const purchase = await prisma.beatPurchase.findUnique({ where: { id: purchaseId } });
  if (!purchase || purchase.userId !== user.user.id || !purchase.hasAccess) return NextResponse.json({ error: "Beat purchase not found." }, { status: 404 });
  if (!purchase.licenseUrl) return NextResponse.json({ error: "The beat license must be generated before starting a release." }, { status: 409 });
  if (purchase.releaseId) return NextResponse.json({ releaseId: purchase.releaseId, href: href(purchase.releaseId) });
  const beat = await prisma.beat.findUnique({ where: { id: purchase.beatId }, include: { producerParty: true } });
  if (!beat) return NextResponse.json({ error: "Beat not found." }, { status: 404 });
  const producer = await prisma.user.findUnique({ where: { id: beat.userId } });
  const producerParty = beat.producerParty ?? await ensureClaimedContributorParty(beat.userId, producer?.name ?? `Producer #${beat.userId}`);
  const release = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${purchase.id})`;
    const current = await tx.beatPurchase.findFirst({ where: { id: purchase.id, userId: user.user.id, hasAccess: true } });
    if (!current?.licenseUrl) throw new Error("Beat licence is no longer available.");
    if (current.releaseId) return tx.release.findFirstOrThrow({ where: { id: current.releaseId, userId: user.user.id } });
    const created = await tx.release.create({ data: {
      userId: user.user.id, title: beat.title, artistName: user.user.name, genre: beat.genre, releaseDate: new Date(), status: "DRAFT", releaseType: "single", paymentStatus: "pending",
      metadata: { ...(options.package === 'BEAT_SINGLE_120_V1' ? {beatSinglePackage:'BEAT_SINGLE_120_V1'} : {}), mood: beat.mood, beatPurchaseId: purchase.id, license_receipt_url: purchase.licenseUrl, licenseAgreementUrl: `/licenses/${purchase.id}`, contentType: purchase.licenseType === "exclusive" ? "Exclusive Licensed" : "Non-Exclusive Licensed", beatTitle: beat.title, bpm: beat.bpm, musicalKey: beat.keySignature, producerCredit: producerParty.professionalName, producerPartyId: producerParty.publicId, licenseType: purchase.licenseType }
    } });
    const track = await tx.track.create({ data: { releaseId: created.id, title: beat.title, trackNumber: 1, primaryArtist: user.user.name, metadata: { producers: producerParty.professionalName, bpm: beat.bpm, musicalKey: beat.keySignature } } });
    await syncTrackContributions(tx, { trackId: track.id, actorUserId: user.user.id, contributions: [{ partyId: producerParty.id, role: "producer", artistName: producerParty.professionalName }] });
    await tx.releaseTrackBeatLink.create({ data: { trackId: track.id, beatId: beat.id, beatPurchaseId: purchase.id, producerPartyId: producerParty.id } });
    await tx.beatPurchase.update({ where: { id: purchase.id }, data: { releaseId: created.id, producerPartyId: producerParty.id } });
    return created;
  });
  await Promise.all([
    createNotificationOnce({ eventKey: `release:${release.id}:created_from_beat`, userId: user.user.id, title: "Release draft created", body: `Your ${beat.title} draft includes the beat license and producer credit.`, type: "release", href: `/distribution/start?resume=${release.id}`, actionLabel: "Continue release" }),
    logAuditEvent({ actorType: "user", actorId: user.user.id, entityType: "release", entityId: release.id, action: "release.created_from_beat", newValue: { beatPurchaseId: purchase.id } })
  ]);
  return NextResponse.json({ releaseId: release.id, href: href(release.id) }, { status: 201 });
}
