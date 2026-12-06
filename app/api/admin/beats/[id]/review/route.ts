import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { validateBeatReadiness } from "@/lib/beat-readiness";
import { createNotificationOnce } from "@/lib/notifications";
import { resolveAdminTask } from "@/lib/task-queue";
import { logAuditEvent } from "@/lib/audit-log";
import { Prisma } from "@prisma/client";
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPermission("users.manage"); if ("error" in admin) return admin.error;
  const id = Number((await params).id); const body = await request.json().catch(() => ({}));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid beat ID." }, { status: 400 });
  if (body.decision !== "approved" && body.decision !== "changes_requested") return NextResponse.json({ error: "Choose approved or changes_requested." }, { status: 400 });
  const beat = await prisma.beat.findUnique({ where: { id }, include: { audio: true, artwork: true } });
  if (!beat) return NextResponse.json({ error: "Beat not found." }, { status: 404 });
  if (body.decision === "approved") {
    const profile = await prisma.producerProfile.findUnique({where:{userId:beat.userId}});
    if (!profile?.active || profile.status !== "active") return NextResponse.json({error:"Approve the producer storefront before approving its beats."},{status:409});
  }
  const readiness = validateBeatReadiness({ ...beat, price: beat.priceCents / 100, generalPrice: beat.generalPriceCents / 100, exclusivePrice: beat.exclusivePriceCents / 100, audioUrl: beat.audio?.publicUrl ?? undefined, artworkUrl: beat.artwork?.publicUrl ?? undefined });
  if (body.decision === "approved" && !readiness.ready) return NextResponse.json({ error: "Incomplete beat cannot be approved.", readiness }, { status: 400 });
  if(body.decision==='approved' && beat.sampleDeclaration==='LICENSED_SAMPLES' && !await prisma.storedAsset.count({where:{entityType:'BEAT',entityId:String(id),category:'BEAT_SAMPLE_LICENSE',ownerUserId:beat.userId,assetType:'private_ownership_proof',deletedAt:null}})) return NextResponse.json({error:'A private sample licence or certificate is required before approval.'},{status:400});
  if (body.decision === "changes_requested" && !String(body.reason ?? "").trim()) return NextResponse.json({ error: "A correction reason is required." }, { status: 400 });
  const updated = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM beats WHERE id = ${id} FOR UPDATE`;
    const current=await tx.beat.findUniqueOrThrow({where:{id}});if(current.updatedAt.getTime()!==beat.updatedAt.getTime())return null;
    const updated = await tx.beat.update({ where: { id }, data: { status: body.decision === "approved" ? "PUBLISHED" : "CHANGES_REQUESTED",...(beat.sampleDeclaration!=="NO_UNCONTROLLED_SAMPLES"?{exclusivePriceCents:0}:{}), enabled: body.decision === "approved", reviewIssues: body.decision === "approved" ? Prisma.JsonNull : { reason: String(body.reason).trim(), issues: readiness.issues } } });
    if (body.decision === 'approved') await tx.auditLog.create({data:{actorType:'admin',actorId:'sub' in admin ? Number(admin.sub) : null,entity:'producer',entityId:String(beat.userId),action:'producer.beats_auto_publish_unlocked',metadata:{firstApprovedBeatId:id}}});
    return updated;
  });
  if(!updated)return NextResponse.json({error:"The beat changed while being reviewed. Refresh and review the latest version."},{status:409});
  const sideEffects = await Promise.allSettled([
    createNotificationOnce({ eventKey: `producer:${beat.userId}:beat:${beat.id}:${body.decision}`, userId: beat.userId, title: body.decision === "approved" ? "Beat approved" : "Beat changes requested", body: body.decision === "approved" ? `${beat.title} is approved for the Beat Store.` : String(body.reason), type: "beat", href: "/producer/dashboard?tab=manage", actionLabel: "Manage beat" }),
    resolveAdminTask(`producer:${beat.userId}:beat:${beat.id}:review`, `Beat ${body.decision}.`),
    logAuditEvent({ actorType: "admin", actorId: "sub" in admin ? admin.sub : null, entityType: "beat", entityId: id, action: `beat.${body.decision}`, oldValue: { status: beat.status, enabled: beat.enabled }, newValue: { status: updated.status, enabled: updated.enabled }, metadata: { reason: body.reason ?? null } })
  ]);
  sideEffects.forEach((result, index) => { if (result.status === "rejected") console.error("Beat review side effect failed", { beatId: id, decision: body.decision, operation: ["notification", "task", "audit"][index], error: result.reason }); });
  return NextResponse.json({ beat: updated, readiness });
}
// vercel trigger 9
