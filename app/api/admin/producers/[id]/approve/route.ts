import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { producerSetup } from '@/lib/producer-setup';
import { resolveAdminTask } from '@/lib/task-queue';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPermission('users.manage');
  if ('error' in admin) return admin.error;
  const userId = Number((await params).id);
  if (!Number.isSafeInteger(userId) || userId < 1) return NextResponse.json({error:'Invalid producer.'},{status:400});
  const profile = await prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({where:{id:userId},include:{producerProfile:true}});
    if (!user || user.role !== 'PRODUCER' || user.status !== 'ACTIVE' || !producerSetup(user.producerProfile,[]).storefrontReady) return null;
    const updated = await tx.producerProfile.updateMany({where:{userId,status:{in:['pending_review','active']},active:true},data:{status:'active'}});
    if (!updated.count) return null;
    await tx.auditLog.create({data:{actorType:'admin',actorId:'sub' in admin?Number(admin.sub):null,entity:'producer',entityId:String(userId),action:'producer.store_approved',metadata:{beatReviewRequired:true}}});
    return tx.producerProfile.findUnique({where:{userId}});
  });
  if (!profile) return NextResponse.json({error:'The producer must have an active account and a complete submitted storefront.'},{status:409});
  await resolveAdminTask(`producer:${userId}:store:review`,'Producer storefront approved. Beats retain their individual review status.').catch(error=>console.error('Store review task resolution deferred',{userId,error}));
  return NextResponse.json({profile});
}
