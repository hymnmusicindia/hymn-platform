import type { Prisma } from '@prisma/client';
import { BEAT_BULK_PRODUCT } from './commerce-offers';

/** Restore only the actual redeemed credits after a completed cash refund; never pay them out as cash. */
export async function restoreBulkCheckoutCredits(tx:Prisma.TransactionClient,order:{id:number;userId:number;productId:string;referralCreditsUsed:number}) {
  if(order.productId!==BEAT_BULK_PRODUCT||order.referralCreditsUsed<=0)return;
  const idempotencyKey=`bulk-checkout:${order.id}:credit-refund`;
  if(await tx.creditLedgerEntry.findUnique({where:{idempotencyKey}}))return;
  const user=await tx.user.update({where:{id:order.userId},data:{referralCredits:{increment:order.referralCreditsUsed}},select:{referralCredits:true}});
  await tx.creditLedgerEntry.create({data:{userId:order.userId,type:'BULK_CHECKOUT_CREDIT_REFUND',bucket:'HYMN_CREDIT',amount:order.referralCreditsUsed,currency:'INR',direction:'credit',sourceType:'checkout_order',sourceId:String(order.id),description:'HYMN credits restored after the bulk purchase was refunded.',idempotencyKey,status:'posted',balanceAfter:user.referralCredits}});
}
