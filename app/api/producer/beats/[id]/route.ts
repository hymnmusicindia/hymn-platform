import { NextResponse } from "next/server";
import { requireRole } from "@/lib/access";
import { updateBeat, deleteBeat } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { beatMutationSchema } from "@/lib/validation";
import { createAdminTaskOnce } from "@/lib/task-queue";
import { Prisma } from "@prisma/client";
import { localPrivateStorage } from "@/lib/private-storage";
import { deleteUploadedFileByUrl } from "@/lib/storage";
import { beatMetadataRequiresReview } from "@/lib/beat-price-policy";
import { autoPublishProducerBeat } from '@/lib/beat-publication';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const result = await requireRole(["producer", "admin"]);
  if ("error" in result) return result.error;

  const { id } = await params;
  const beatId = Number(id);
  
  if (!Number.isInteger(beatId) || beatId <= 0) return NextResponse.json({ error: "Invalid beat identifier." }, { status: 400 });
  const prismaBeat = await prisma.beat.findUnique({ where: { id: beatId } });
  if (!prismaBeat) return NextResponse.json({ error: "Beat not found." }, { status: 404 });
  
  if (result.user.role === "producer" && prismaBeat.userId !== result.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (result.user.role === 'producer' && !['PUBLISHED','PENDING_REVIEW','DRAFT','CHANGES_REQUESTED'].includes(prismaBeat.status)) return NextResponse.json({error:'This beat cannot be edited in its current state.'},{status:409});

  try {
    const payload = beatMutationSchema.parse(await request.json());
    if((payload.sampleDeclaration||prismaBeat.sampleDeclaration)!=="NO_UNCONTROLLED_SAMPLES")payload.exclusivePrice=0;
    if(payload.sampleDeclaration==="LICENSED_SAMPLES"&&!await prisma.storedAsset.count({where:{entityType:"BEAT",entityId:String(beatId),category:"BEAT_SAMPLE_LICENSE",ownerUserId:prismaBeat.userId,deletedAt:null}}))return NextResponse.json({error:"Attach the sample agreement using the sample licence upload before changing the declaration."},{status:400});
    if(result.user.role==="producer"&&payload.sampleDeclaration&&payload.sampleDeclaration!==prismaBeat.sampleDeclaration)return NextResponse.json({error:"Use Attach licence / authorization evidence to update sample permissions, or contact HYMN to correct an original-material declaration."},{status:409});
    const merged = { ...prismaBeat, ...payload };
    if (payload.sampleDeclaration !== undefined || payload.sampleDisclosure !== undefined) beatMutationSchema.parse({ sampleDeclaration: merged.sampleDeclaration, sampleDisclosure: merged.sampleDisclosure });
    beatMutationSchema.parse({ price: payload.price ?? prismaBeat.mp3PriceCents / 100, generalPrice: payload.generalPrice ?? prismaBeat.generalPriceCents / 100, stemPrice: payload.stemPrice ?? prismaBeat.priceCents / 100, exclusivePrice: payload.exclusivePrice ?? prismaBeat.exclusivePriceCents / 100 });
    if (result.user.role === "producer" && payload.enabled === true && prismaBeat.status !== "PUBLISHED") return NextResponse.json({ error: "This beat must be approved before it can be enabled." }, { status: 409 });
    const updated = await updateBeat(beatId, payload);
    if (!updated) {
      return NextResponse.json({ error: "Failed to update beat in database." }, { status: 500 });
    }
    const metadataChanged = result.user.role === "producer" && beatMetadataRequiresReview(prismaBeat, payload);
    if (metadataChanged) {
      // A correction request remains a manual review until the team clears it.
      const wasRestricted = !['PUBLISHED','PENDING_REVIEW','DRAFT'].includes(prismaBeat.status) || prismaBeat.reviewIssues != null;
      if (!wasRestricted && await autoPublishProducerBeat(beatId).catch(()=>false)) return NextResponse.json({ beat: { ...updated, status:'PUBLISHED', enabled:prismaBeat.status==='PUBLISHED' ? updated.enabled : true } });
      await prisma.beat.update({ where: { id: beatId }, data: { status: "PENDING_REVIEW", enabled: false, reviewIssues: wasRestricted ? { reason:'Review the corrected beat before publishing.' } : Prisma.JsonNull } });
      await createAdminTaskOnce({ eventKey: `producer:${result.user.id}:beat:${beatId}:review`, type: "Beat Awaiting Approval", priority: "normal", title: `Updated beat ready for review: ${updated.title}`, body: "Producer updated beat metadata. Review the current files and fields.", href: `/admin?tab=operations&beatId=${beatId}`, entityType: "beat", entityId: beatId });
      return NextResponse.json({ beat: { ...updated, status: "PENDING_REVIEW", enabled: false, reviewIssues: null } });
    }
    return NextResponse.json({ beat: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update beat.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const result = await requireRole(["producer", "admin"]);
  if ("error" in result) return result.error;

  const { id } = await params;
  const beatId = Number(id);
  
  if (!Number.isInteger(beatId) || beatId <= 0) return NextResponse.json({ error: "Invalid beat identifier." }, { status: 400 });
  const prismaBeat = await prisma.beat.findUnique({ where: { id: beatId }, include: { audio: true, preview: true, artwork: true, deliverableAsset: true } });
  if (!prismaBeat) return NextResponse.json({ error: "Beat not found." }, { status: 404 });
  
  if (result.user.role === "producer" && prismaBeat.userId !== result.user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  try {
    const [purchaseCount, saleCount, promotionCount] = await Promise.all([
      prisma.beatPurchase.count({ where: { beatId } }),
      prisma.beatSale.count({ where: { beatId } }),
      prisma.marketplacePromotion.count({ where: { beatId } })
    ]);
    // Public inventory may acquire a campaign while removal is in progress.
    // Archive it so financial references and delivery files remain recoverable.
    if (purchaseCount > 0 || saleCount > 0 || promotionCount > 0 || ['PUBLISHED','EXCLUSIVE_RESERVED','EXCLUSIVELY_SOLD'].includes(prismaBeat.status)) {
      const archived = await prisma.beat.update({ where: { id: beatId }, data: { enabled: false, status: "ARCHIVED" } });
      await prisma.auditLog.create({ data: { actorId: result.user.id, action: "BEAT_ARCHIVED", entity: "beat", entityId: String(beatId), metadata: { purchaseCount, saleCount, promotionCount } } });
      return NextResponse.json({ success: true, archived: true, beat: archived });
    }
    if (prismaBeat.deliverableAsset) await localPrivateStorage.delete({ assetId: prismaBeat.deliverableAsset.id, requesterUserId: result.user.id, isAdmin: result.user.role === "admin" });
    await Promise.all([deleteUploadedFileByUrl(prismaBeat.preview?.publicUrl), deleteUploadedFileByUrl(prismaBeat.artwork?.publicUrl)]);
    const uploadIds = [prismaBeat.audioUploadId, prismaBeat.previewUploadId, prismaBeat.artworkUploadId].filter((value): value is number => Number.isInteger(value));
    await deleteBeat(beatId);
    if (uploadIds.length) await prisma.upload.deleteMany({ where: { id: { in: uploadIds } } });
    await prisma.auditLog.create({ data: { actorId: result.user.id, action: "BEAT_DRAFT_DELETED", entity: "beat", entityId: String(beatId) } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete beat.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

// vercel trigger 7
