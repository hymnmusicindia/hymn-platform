import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { razorpay, verifyCapturedRazorpayPayment } from './razorpay';
import { promotionDailyMinor } from './marketplace-ranking';
type Db=Prisma.TransactionClient;
export type PromotionKind='BEAT'|'ENGINEER_GIG';
export async function eligiblePromotionTarget(db:Db,userId:number,kind:PromotionKind,targetId:number){
 if(!await db.user.findFirst({where:{id:userId,status:'ACTIVE'},select:{id:true}}))return false;
 if(kind==='BEAT')return !!await db.beat.findFirst({where:{id:targetId,userId,enabled:true,status:'PUBLISHED',user:{producerProfile:{status:'active'}}},select:{id:true}});
 const listing=await db.studioServiceListing.findFirst({where:{id:targetId,active:true,paused:false,serviceType:'MIXING_MASTERING',engineerProfile:{sellerState:'ACTIVE',availability:'AVAILABLE',contributorParty:{claimedByUserId:userId}}},include:{engineerProfile:true}});
 if(!listing)return false;
 const open=await db.studioServiceOrder.count({where:{engineerProfileId:listing.engineerProfileId,status:{notIn:['COMPLETED','CANCELLED','REFUNDED','EXPIRED']}}});return open<listing.engineerProfile.maxActiveOrders;
}
export async function promotionRate(now=new Date()){
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),key=`marketplace-rate:${date}`;
 const saved=await prisma.growthEvent.findUnique({where:{key}});if(saved)return saved.properties as {dailyMinor:number;date:string;version:string};
 const since=new Date(now.getTime()-28*86400000);
 const [traffic]=await prisma.$queryRaw<{visitorDays:bigint;impressions:bigint;clicks:bigint}[]>`SELECT COUNT(DISTINCT visitor_id || ':' || created_at::date::text) FILTER (WHERE event='marketplace_visit') AS "visitorDays", COUNT(*) FILTER (WHERE event='promotion_impression') AS impressions, COUNT(*) FILTER (WHERE event='promotion_click') AS clicks FROM growth_events WHERE source='marketplace' AND created_at>=${since} AND event IN ('marketplace_visit','promotion_impression','promotion_click')`;
 const dailyMinor=promotionDailyMinor(Number(traffic.visitorDays)/28,Number(traffic.impressions),Number(traffic.clicks));
 const value={dailyMinor,date,version:'traffic-v1'};
 return (await prisma.growthEvent.upsert({where:{key},create:{key,event:'marketplace_daily_rate',source:'marketplace',properties:value},update:{}})).properties as typeof value;
}
export async function promotionTargets(userId:number){
 const [beats,listings]=await Promise.all([prisma.beat.findMany({where:{userId,enabled:true,status:'PUBLISHED',user:{producerProfile:{status:'active'}}},select:{id:true,title:true}}),prisma.studioServiceListing.findMany({where:{active:true,paused:false,engineerProfile:{contributorParty:{claimedByUserId:userId},sellerState:'ACTIVE',availability:'AVAILABLE'}},select:{id:true,title:true}})]);
 return [...beats.map(row=>({...row,kind:'BEAT' as const})),...listings.map(row=>({...row,kind:'ENGINEER_GIG' as const}))];
}
export async function createPromotion(userId:number,input:{kind:PromotionKind;targetId:number;days:number;requestKey:string;expectedDailyMinor:number}){
 if(![1,3,7,14,30].includes(input.days))throw Error('Choose 1, 3, 7, 14 or 30 days.');
 const existing=await prisma.marketplacePromotion.findUnique({where:{requestKey:input.requestKey}});
 if(existing){if(existing.userId!==userId||existing.kind!==input.kind||(existing.beatId||existing.listingId)!==input.targetId||existing.days!==input.days)throw Error('Checkout retry belongs to a different promotion.');return existing;}
 if(!razorpay)throw Error('Promotion checkout is temporarily unavailable.');
 const rate=await promotionRate();if(rate.dailyMinor!==input.expectedDailyMinor)throw Error('The daily rate changed. Review the updated price before paying.');
 const campaign=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
  if(!await eligiblePromotionTarget(tx,userId,input.kind,input.targetId))throw Error('Only your published beats or available engineering gigs can be promoted.');
  const target=input.kind==='BEAT'?{beatId:input.targetId}:{listingId:input.targetId};
  if(await tx.marketplacePromotion.findFirst({where:{...target,status:{in:['CREATING_ORDER','AWAITING_PAYMENT','ACTIVE','PAUSED','PAYMENT_REVIEW']},OR:[{endsAt:null},{endsAt:{gt:new Date()}}]}}))throw Error('This item already has an active or pending promotion. Open the existing campaign.');
  const saved=await tx.marketplacePromotion.create({data:{userId,kind:input.kind,...target,requestKey:input.requestKey,dailyMinor:rate.dailyMinor,days:input.days,amountMinor:rate.dailyMinor*input.days}});
  await tx.auditLog.create({data:{actorId:userId,action:'MARKETPLACE_PROMOTION_CHECKOUT_CREATED',entity:'marketplace_promotion',entityId:saved.id,metadata:{termsAccepted:true,termsVersion:'marketplace-v1',dailyMinor:rate.dailyMinor,days:input.days,amountMinor:saved.amountMinor,pricingDate:rate.date}}});return saved;
 });
 try{const order=await razorpay.orders.create({amount:campaign.amountMinor,currency:'INR',receipt:`promo-${campaign.id.slice(0,30)}`,notes:{marketplacePromotionId:campaign.id}});
  if(Number(order.amount)!==campaign.amountMinor||String(order.currency)!=='INR')throw Error('Payment order amount mismatch.');
  await prisma.marketplacePromotion.updateMany({where:{id:campaign.id,status:'CREATING_ORDER',razorpayOrderId:null,paidAt:null},data:{razorpayOrderId:order.id,status:'AWAITING_PAYMENT'}});
  return prisma.marketplacePromotion.findUniqueOrThrow({where:{id:campaign.id}});
 }catch{await prisma.marketplacePromotion.updateMany({where:{id:campaign.id,status:'CREATING_ORDER',paidAt:null},data:{status:'PAYMENT_REVIEW',reviewReason:'Payment order creation had an ambiguous outcome. Reconcile by campaign receipt before retrying.'}});throw Error('Checkout needs payment reconciliation. Do not start another payment for this campaign.');}
}
export async function confirmPromotion(orderId:string,paymentId:string,userId?:number){
 const initial=await prisma.marketplacePromotion.findUnique({where:{razorpayOrderId:orderId}});if(!initial||userId!==undefined&&initial.userId!==userId)throw Error('Promotion payment not found.');
 if(initial.paidAt){if(initial.razorpayPaymentId!==paymentId)throw Error('Campaign is already linked to another payment.');return initial;}
 const payment=await verifyCapturedRazorpayPayment({orderId,paymentId,amountMinor:initial.amountMinor,currency:'INR'});
 if(Number(payment.amount_refunded||0)>0)throw Error('Refunded payments cannot activate a promotion.');
 const conversionResult = await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM marketplace_promotions WHERE id=${initial.id} FOR UPDATE`;
  const current=await tx.marketplacePromotion.findUniqueOrThrow({where:{id:initial.id}});
  if(current.razorpayPaymentId&&current.razorpayPaymentId!==paymentId)throw Error('Campaign is already linked to another payment.');
  if(current.paidAt)return current;
  const eligible=['AWAITING_PAYMENT','CREATING_ORDER'].includes(current.status)&&await eligiblePromotionTarget(tx,current.userId,current.kind as PromotionKind,current.beatId||current.listingId!);
  const start=new Date(),end=new Date(start.getTime()+current.days*86400000);
  const updated=await tx.marketplacePromotion.update({where:{id:current.id},data:{razorpayPaymentId:paymentId,paidAt:start,startsAt:start,endsAt:end,status:eligible?'ACTIVE':'PAYMENT_REVIEW',reviewReason:eligible?null:'Payment captured but the item is no longer eligible. Finance must resolve or refund.'}});
  await tx.auditLog.create({data:{actorId:current.userId,action:'MARKETPLACE_PROMOTION_PAID',entity:'marketplace_promotion',entityId:current.id,metadata:{amountMinor:current.amountMinor,dailyMinor:current.dailyMinor,days:current.days,paymentId,status:updated.status}}});return updated;
 });
  await (await import('./conversion')).recordConversionPayment({service:'promotion',paymentKey:paymentId,userId:initial.userId,amountMinor:initial.amountMinor,currency:'INR'});
  return conversionResult;
}
export async function recoverPromotion(id:string,userId?:number){
 let row=await prisma.marketplacePromotion.findUnique({where:{id}});if(!row||userId!==undefined&&row.userId!==userId)throw Error('Campaign not found.');
 if(!row.razorpayOrderId&&razorpay&&['CREATING_ORDER','PAYMENT_REVIEW'].includes(row.status)){
  const orders=await razorpay.orders.all({from:Math.floor(row.createdAt.getTime()/1000)-60,to:Math.floor(row.createdAt.getTime()/1000)+86400,count:100});
  const matches=orders.items.filter(order=>order.receipt===`promo-${row!.id.slice(0,30)}`&&Number(order.amount)===row!.amountMinor&&order.currency==='INR');
  if(matches.length===1){await prisma.marketplacePromotion.updateMany({where:{id,razorpayOrderId:null,paidAt:null,status:{in:['CREATING_ORDER','PAYMENT_REVIEW']}},data:{razorpayOrderId:matches[0].id,status:'AWAITING_PAYMENT',reviewReason:null}});row=await prisma.marketplacePromotion.findUniqueOrThrow({where:{id}});}
 }
 if(!row.razorpayOrderId||!razorpay)return row;
 if(row.paidAt){
  if(row.razorpayPaymentId&&['REFUND_PENDING','PAYMENT_REVIEW'].includes(row.status)){
   const payment=await razorpay.payments.fetch(row.razorpayPaymentId),refunded=Number(payment.amount_refunded||0);
   if(Number.isSafeInteger(refunded)&&refunded>=row.refundedMinor&&refunded<=row.amountMinor&&refunded>0)return prisma.marketplacePromotion.update({where:{id},data:{refundedMinor:refunded,status:refunded===row.amountMinor?'REFUNDED':row.status}});
  }return row;
 }
 const payments=await razorpay.orders.fetchPayments(row.razorpayOrderId);const captured=payments.items.find(payment=>payment.status==='captured');return captured?confirmPromotion(row.razorpayOrderId,captured.id,row.userId):row;
}
export async function promotionWebhook(payload:unknown){
 const event=payload as {event?:string;payload?:{payment?:{entity?:{id?:string;order_id?:string}};refund?:{entity?:{id?:string;payment_id?:string;status?:string}}}};
 const payment=event.payload?.payment?.entity,refund=event.payload?.refund?.entity;
 const row=await (payment?.order_id?prisma.marketplacePromotion.findUnique({where:{razorpayOrderId:payment.order_id}}):refund?.payment_id?prisma.marketplacePromotion.findUnique({where:{razorpayPaymentId:refund.payment_id}}):Promise.resolve(null)).catch(error=>{if(error?.code==='P2021')return null;throw error;});
 if(!row)return false;
 if(['payment.captured','order.paid'].includes(event.event||'')&&payment?.id&&payment.order_id){await confirmPromotion(payment.order_id,payment.id);return true;}
 if((event.event||'').startsWith('refund.')|| (event.event||'').startsWith('payment.dispute.')){
  const provider=row.razorpayPaymentId&&razorpay?await razorpay.payments.fetch(row.razorpayPaymentId):null;
  const refunded=Number(provider?.amount_refunded||0);if(!Number.isSafeInteger(refunded)||refunded<0||refunded>row.amountMinor)throw Error('Refund requires reconciliation.');
  const final=refunded>=row.amountMinor;
  await prisma.marketplacePromotion.update({where:{id:row.id},data:{status:final?'REFUNDED':'PAYMENT_REVIEW',refundedMinor:refunded,...(final&&refund?.id?{refundId:refund.id}:{}),reviewReason:final?'Captured payment refunded.':'Refund or dispute received. Promotion is suspended pending finance review.'}});return true;
 }return true;
}
export async function cancelPromotion(id:string,userId:number){
 const row=await recoverPromotion(id,userId);if(row.paidAt)throw Error('A paid campaign cannot be cancelled here. Pause it or contact support.');
 if(row.razorpayOrderId&&razorpay){const payments=await razorpay.orders.fetchPayments(row.razorpayOrderId);if(payments.items.some(payment=>['authorized','captured'].includes(payment.status)))throw Error('A payment is in progress. Check payment before cancelling.');}
 const changed=await prisma.marketplacePromotion.updateMany({where:{id,userId,paidAt:null,status:'AWAITING_PAYMENT'},data:{status:'CANCELLED'}});if(!changed.count)throw Error('Payment setup needs reconciliation before cancellation.');return prisma.marketplacePromotion.findUniqueOrThrow({where:{id}});
}
export async function refundPromotion(id:string,actorId:number|null,note:string){
 if(note.trim().length<10)throw Error('Explain why the promotion is being refunded.');if(!razorpay)throw Error('Payment gateway unavailable.');
 const row=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM marketplace_promotions WHERE id=${id} FOR UPDATE`;const current=await tx.marketplacePromotion.findUniqueOrThrow({where:{id}});if(!current.paidAt||!current.razorpayPaymentId||['REFUNDED','REFUND_PENDING'].includes(current.status))throw Error('This refund is already complete, in progress or not eligible.');
  if(current.reviewReason?.startsWith('REFUND_REQUESTED:'))throw Error('Earlier refund outcome needs provider reconciliation before retrying.');
  const saved=await tx.marketplacePromotion.update({where:{id},data:{status:'REFUND_PENDING',reviewReason:`REFUND_REQUESTED: ${note.trim()}`}});await tx.auditLog.create({data:{actorId,action:'MARKETPLACE_PROMOTION_REFUND_REQUESTED',entity:'marketplace_promotion',entityId:id,metadata:{reason:note,amountMinor:current.amountMinor-current.refundedMinor}}});return saved;});
 try{const refund=await razorpay.payments.refund(row.razorpayPaymentId!,{amount:row.amountMinor-row.refundedMinor,notes:{marketplacePromotionId:id}});return prisma.marketplacePromotion.update({where:{id},data:{refundId:refund.id,status:refund.status==='processed'?'REFUNDED':'REFUND_PENDING',...(refund.status==='processed'?{refundedMinor:row.amountMinor}:{})}});}catch{throw Error('Refund outcome is unconfirmed. Campaign is stopped. Reconcile with the provider; do not issue a second refund.');}
}
export async function reconcilePromotions(){
 await prisma.marketplacePromotion.updateMany({where:{status:{in:['ACTIVE','PAUSED']},endsAt:{lte:new Date()}},data:{status:'EXPIRED'}});
 const rows=await prisma.marketplacePromotion.findMany({where:{OR:[{paidAt:null,status:{in:['AWAITING_PAYMENT','CREATING_ORDER','PAYMENT_REVIEW']}},{paidAt:{not:null},status:{in:['REFUND_PENDING','PAYMENT_REVIEW']}}]},orderBy:{updatedAt:'asc'},take:3});
 for(const row of rows){try{await recoverPromotion(row.id);}catch{console.error('MARKETPLACE_PAYMENT_RECOVERY_PENDING',{id:row.id});}await prisma.marketplacePromotion.update({where:{id:row.id},data:{updatedAt:new Date()}});}return {checked:rows.length};
}
export async function activePromotions(kind:PromotionKind,ids:number[]){
 const now=new Date();const rows=await prisma.marketplacePromotion.findMany({where:{kind,status:'ACTIVE',paidAt:{not:null},startsAt:{lte:now},endsAt:{gt:now},...(kind==='BEAT'?{beatId:{in:ids}}:{listingId:{in:ids}})},select:{id:true,userId:true,beatId:true,listingId:true,endsAt:true}});
 const allowed=await Promise.all(rows.map(row=>eligiblePromotionTarget(prisma,row.userId,kind,row.beatId||row.listingId!)));return rows.filter((_,index)=>allowed[index]);
}
export async function managePromotion(id:string,actorId:number|null,action:'PAUSE'|'RESUME'|'EXPIRE',ownerId?:number){
 return prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM marketplace_promotions WHERE id=${id} FOR UPDATE`;const row=await tx.marketplacePromotion.findUniqueOrThrow({where:{id}});
  if(ownerId!==undefined&&row.userId!==ownerId)throw Error('Campaign not found.');
  if(!row.paidAt||!row.endsAt||row.endsAt<=new Date()||!['ACTIVE','PAUSED'].includes(row.status))throw Error('This campaign cannot be changed.');
  if(action==='RESUME'&&!await eligiblePromotionTarget(tx,row.userId,row.kind as PromotionKind,row.beatId||row.listingId!))throw Error('This item is no longer available for promotion.');
  const status=action==='PAUSE'?'PAUSED':action==='RESUME'?'ACTIVE':'EXPIRED';
  const updated=await tx.marketplacePromotion.update({where:{id},data:{status,...(action==='EXPIRE'?{endsAt:new Date()}:{})}});
  await tx.auditLog.create({data:{actorId,action:`MARKETPLACE_PROMOTION_${action}`,entity:'marketplace_promotion',entityId:id,metadata:{previous:row.status,status,ownerAction:ownerId!==undefined}}});return updated;
 });
}
