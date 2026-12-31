import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { razorpay, verifyCapturedRazorpayPayment } from './razorpay';
import { arConsultationQuote, AR_PRICING_VERSION } from './ar-consultation-pricing';
import { consultationProfile, ConsultationPortalError, submitConsultation, submitSchema } from './consultation-portal';
import { contactNumberToE164 } from './contact-phone-countries';
import { sendTransactionalEmail } from './email/send-transactional-email';
import { emailLayout, emailText } from './email/email-templates';
import { getPublicAppUrl } from './public-app-url';

export async function createArPayment(userId:number, raw:unknown) {
  const draft=submitSchema.parse(raw);
  const quote=arConsultationQuote(draft.interests,draft.arHours);
  if(!quote) throw new ConsultationPortalError('Choose an A&R session first.');
  const account=await consultationProfile(userId);
  contactNumberToE164(draft.dialCode,draft.phone);
  if(draft.callbackAt && (new Date(draft.callbackAt).getTime()<=Date.now() || new Date(draft.callbackAt).getTime()>Date.now()+14*86400000)) throw new ConsultationPortalError('Choose a callback within the next fourteen days.');
  const workspace=await prisma.teamWorkspace.findFirst({orderBy:{createdAt:'asc'},select:{id:true}});
  if(!workspace || !await prisma.teamMember.findFirst({where:{workspaceId:workspace.id,status:'ACTIVE',role:{owner:true}},select:{id:true}})) throw new ConsultationPortalError('HYMN cannot accept consultation bookings right now. Please try again later.',503);
  if(!razorpay) throw new ConsultationPortalError('Secure payment is temporarily unavailable. Please try again later.',503);
  const row=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const previous=await tx.arConsultationPayment.findUnique({where:{userId_requestKey:{userId,requestKey:draft.idempotencyKey}}});
    if(!previous && await tx.consultationRequest.findUnique({where:{userId_idempotencyKey:{userId,idempotencyKey:draft.idempotencyKey}},select:{id:true}})) throw new ConsultationPortalError('This request was already submitted. Start a new consultation before paying.',409);
    if(previous) {
      if(previous.hours!==quote.hours) throw new ConsultationPortalError(`Your existing checkout is for ${previous.hours} hour(s). Select that duration to continue without creating another payment.`,409);
      if(previous.razorpayOrderId) return previous;
    }
    const saved=previous||await tx.arConsultationPayment.create({data:{userId,requestKey:draft.idempotencyKey,hours:quote.hours,amountMinor:quote.amountMinor,pricingVersion:AR_PRICING_VERSION,draft:draft as Prisma.InputJsonValue}});
    const order=await razorpay!.orders.create({amount:saved.amountMinor,currency:saved.currency,receipt:saved.id,notes:{product:'ar_consultation',bookingId:saved.id}});
    return tx.arConsultationPayment.update({where:{id:saved.id},data:{razorpayOrderId:order.id}});
  },{timeout:30000,maxWait:10000});
  return {orderId:row.razorpayOrderId!,key:process.env.RAZORPAY_KEY_ID!,amount:row.amountMinor,currency:row.currency,quote,customer:{name:account.name,email:account.email}};
}

export async function completeArPayment(orderId:string,paymentId:string,userId?:number) {
  const order=await prisma.arConsultationPayment.findUnique({where:{razorpayOrderId:orderId}});
  if(!order || (userId!==undefined&&order.userId!==userId)) throw new ConsultationPortalError('Payment order not found.',404);
  await verifyCapturedRazorpayPayment({orderId,paymentId,amountMinor:order.amountMinor,currency:order.currency});
  await prisma.arConsultationPayment.update({where:{id:order.id},data:{razorpayPaymentId:paymentId,paidAt:order.paidAt||new Date()}});
  await (await import('./conversion')).recordConversionPayment({service:'consultation',paymentKey:paymentId,userId:order.userId,amountMinor:order.amountMinor,currency:order.currency});
  const draft=submitSchema.parse(order.draft);
  if(draft.callbackAt && new Date(draft.callbackAt).getTime()<=Date.now()) draft.callbackAt=null;
  const result=await submitConsultation(order.userId,draft,order.id);
  try {
    const details={title:'Your HYMN A&R payment is confirmed',greeting:`Hi ${result.fullName},`,body:`We received INR ${order.amountMinor/100} for ${order.hours} hour(s) of A&R consultation. HYMN will contact you to arrange your paid session. Your booking reference is ${result.id}.`,ctaLabel:'Visit HYMN',ctaUrl:getPublicAppUrl()};
    await sendTransactionalEmail({to:result.email,subject:details.title,template:'consultation_payment',html:emailLayout(details),text:emailText(details),eventKey:`consultation:${result.id}:paid`,userId:order.userId,entityType:'consultation_request',entityId:result.id});
  } catch { console.error('AR_PAYMENT_CONFIRMATION_EMAIL_PENDING',{id:order.id}); }
  return result;
}

export async function recoverArPayment(userId:number,requestKey:string) {
  const order=await prisma.arConsultationPayment.findUnique({where:{userId_requestKey:{userId,requestKey}}});
  if(!order?.razorpayOrderId) return null;
  if(order.razorpayPaymentId) return completeArPayment(order.razorpayOrderId,order.razorpayPaymentId,userId);
  if(!razorpay) throw new ConsultationPortalError('Payment verification is temporarily unavailable.',503);
  const payments=await razorpay.orders.fetchPayments(order.razorpayOrderId);
  const captured=payments.items.find(payment=>payment.status==='captured');
  return captured?completeArPayment(order.razorpayOrderId,captured.id,userId):null;
}

export async function processArPaymentWebhook(payload:unknown) {
  const event=payload as {event?:string;payload?:{payment?:{entity?:{order_id?:string;id?:string}}}};
  if(!['payment.captured','order.paid'].includes(event.event||'')) return false;
  const payment=event.payload?.payment?.entity;
  if(!payment?.order_id||!payment.id) return false;
  const order=await prisma.arConsultationPayment.findUnique({where:{razorpayOrderId:payment.order_id},select:{id:true}});
  if(!order) return false;
  await completeArPayment(payment.order_id,payment.id);
  return true;
}

export async function reconcileArPayments() {
  const pending=await prisma.arConsultationPayment.findMany({where:{consultationId:null,razorpayOrderId:{not:null}},orderBy:{updatedAt:'asc'},take:5});
  const deadline=Date.now()+10000;
  for(const order of pending) {
    if(Date.now()>=deadline) break;
    try { await recoverArPayment(order.userId,order.requestKey); }
    catch {
      console.error('AR_PAYMENT_RECOVERY_PENDING',{id:order.id});
      const current=await prisma.arConsultationPayment.findUnique({where:{id:order.id}});
      if(current?.paidAt) await (await import('./task-queue')).createAdminTaskOnce({eventKey:`ar-payment:${order.id}:booking`,type:'A&R payment recovery',priority:'high',title:'Paid A&R session needs booking recovery',body:`Payment ${order.razorpayOrderId} was captured for INR ${order.amountMinor/100}. Recover the consultation request; do not charge the customer again.`,href:'/team?module=consultations',entityType:'ar_consultation_payment',entityId:order.id});
    }
    await prisma.arConsultationPayment.update({where:{id:order.id},data:{updatedAt:new Date()}});
  }
}
