import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { FIRST_RELEASE_PROMOTION_CODE, FIRST_RELEASE_BASE_DISCOUNT } from './first-release-promotion';

export async function setFirstReleaseOfferActive(active:boolean,actorId:number|null) {
  return prisma.$transaction(async tx=>{
    const previous=await tx.promotion.findUnique({where:{code:FIRST_RELEASE_PROMOTION_CODE}});
    const offer=await tx.promotion.upsert({where:{code:FIRST_RELEASE_PROMOTION_CODE},create:{code:FIRST_RELEASE_PROMOTION_CODE,name:'First Release Free',product:'SINGLE_RELEASE',discountType:'fixed_base_fee',discountValue:FIRST_RELEASE_BASE_DISCOUNT,active},update:{active}});
    if(!previous||previous.active!==active)await tx.auditLog.create({data:{actorType:'admin',actorId,action:active?'FIRST_RELEASE_OFFER_ENABLED':'FIRST_RELEASE_OFFER_DISABLED',entity:'promotion',entityId:String(offer.id),metadata:{code:offer.code,previousActive:previous?.active??null,active}}});
    return {active:offer.active};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
