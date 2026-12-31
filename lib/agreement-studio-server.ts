import 'server-only';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { signatureRecord } from './agreement-signature-server';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { getSession } from './session';
import { getPublicAppUrl } from './public-app-url';
import { razorpay, verifyCapturedRazorpayPayment } from './razorpay';
import { agreementDocumentSchema, agreementInputSchema, buildStudioAgreement, type AgreementDocument } from './agreement-studio';
import { createAdminTaskOnce } from './task-queue';
import { getEmailClient, getEmailConfig } from './email/email-client';

export const guestCookie='hymn_agreement_guest';
export const secretHash=(value:string)=>createHash('sha256').update(value).digest('hex');
export class AgreementError extends Error {constructor(message:string,readonly status=400){super(message);}}
export async function agreementActor(createGuest=false){
  const jar=await cookies();let secret=jar.get(guestCookie)?.value;
  if(!secret||!/^[a-f0-9]{64}$/.test(secret)){secret=undefined;if(createGuest){secret=randomBytes(32).toString('hex');jar.set(guestCookie,secret,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:180*86400});}}
  const session=await getSession();
  const user=session?await prisma.user.findFirst({where:{id:session.sub,status:'ACTIVE'},select:{id:true,email:true,name:true,mobile:true}}):null;
  if(session&&!user)throw new AgreementError('Your account is not active.',403);
  return {user,accessHash:secret?secretHash(secret):null};
}
export type AgreementActor=Awaited<ReturnType<typeof agreementActor>>;
export const actorWhere=(actor:AgreementActor):Prisma.AgreementStudioRequestWhereInput=>({OR:[...(actor.user?[{userId:actor.user.id}]:[]),...(actor.accessHash?[{userId:null,accessHash:actor.accessHash}]:[])]});
export async function ownedAgreement(id:string,actor:AgreementActor){
  const row=await prisma.agreementStudioRequest.findFirst({where:{id,...actorWhere(actor)}});
  if(!row)throw new AgreementError('Agreement not found in this account or guest browser.',404);
  return row;
}
export function protectedDocument(value:unknown,input:unknown):AgreementDocument {
  const parsed=agreementDocumentSchema.parse(value);const standard=buildStudioAgreement(agreementInputSchema.parse(input));
  const protectedTitles=['HYMN’s role and service boundaries','Create your next agreement with HYMN'];
  return agreementDocumentSchema.parse({...parsed,footer:standard.footer,clauses:[...parsed.clauses.filter(c=>!protectedTitles.includes(c.title)),...standard.clauses.filter(c=>protectedTitles.includes(c.title))]});
}
export async function agreementView(id:string,actor:AgreementActor,admin=false){
  const row=admin?await prisma.agreementStudioRequest.findUnique({where:{id}}):await ownedAgreement(id,actor);
  if(!row)throw new AgreementError('Agreement not found.',404);
  const [evidence,documents,signatures]=await Promise.all([
    prisma.agreementStudioEvidence.findMany({where:{requestId:id},select:{id:true,filename:true,checksum:true}}),
    prisma.agreementStudioDocument.findMany({where:{requestId:id},orderBy:{number:'desc'},select:{number:true,document:true,createdAt:true}}),
    prisma.agreementStudioSignature.findMany({where:{requestId:id,documentNumber:row.deliveryVersion},orderBy:{party:'asc'}}),
  ]);
  const safe={...row,accessHash:undefined,recoveryHash:undefined,recoveryExpiresAt:undefined};
  return {...safe,savedPhone:actor.user?.id===row.userId?actor.user.mobile||(row.callback as {phone?:string}|null)?.phone||null:(row.callback as {phone?:string}|null)?.phone||null,signatures:row.paymentStatus==='PAID'?signatures.map(signatureRecord):[],workingDocument:admin||row.plan==='standard'&&row.paymentStatus==='UNPAID'?row.workingDocument:undefined,evidence,documents:row.paymentStatus==='PAID'?documents:[],downloadUrl:row.paymentStatus==='PAID'&&documents.length?`/api/agreements/${id}/pdf`:null};
}
export async function paidAgreementTask(id:string){
  const row=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}});
  if(row.plan!=='custom'||row.paymentStatus!=='PAID'||row.status==='AWAITING_BRIEF')return;
  await createAdminTaskOnce({eventKey:`agreement:${id}:draft`,type:'Custom agreement',priority:'normal',title:`Draft agreement: ${(row.input as {workTitle?:string}).workTitle||id}`,body:'Paid custom brief. Draft in the portal, deliver to the customer, and include one revision.',href:`/admin/agreements?id=${id}`,entityType:'agreement_studio',entityId:id});
}
/** Provider fetch plus row lock makes browser and signed-webhook confirmation idempotent. */
export async function confirmAgreementPayment(orderId:string,paymentId:string){
  const row=await prisma.agreementStudioRequest.findUnique({where:{providerOrderId:orderId}});
  if(!row)throw new AgreementError('Payment order not found.',404);
  await verifyCapturedRazorpayPayment({orderId,paymentId,amountMinor:row.amountMinor,currency:'INR'});
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${row.id}::uuid FOR UPDATE`;
    const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id:row.id}});
    if(!['UNPAID','PAID'].includes(current.paymentStatus))throw new AgreementError('This payment requires review and cannot unlock documents.',409);
    if(current.paymentStatus==='PAID'){if(current.providerPaymentId!==paymentId)throw new AgreementError('A different payment is already recorded.',409);return;}
    const input=agreementInputSchema.parse(current.input);
    const doc=current.workingDocument?agreementDocumentSchema.parse(current.workingDocument):protectedDocument(buildStudioAgreement(input),input);
    const awaitingBrief=current.plan==='custom'&&input.template==='custom'&&input.brief.length<30;
    if(current.plan==='standard')await tx.agreementStudioDocument.create({data:{requestId:row.id,number:1,document:doc}});
    await tx.agreementStudioRequest.update({where:{id:row.id},data:{paymentStatus:'PAID',providerPaymentId:paymentId,status:current.plan==='standard'?'DELIVERED':awaitingBrief?'AWAITING_BRIEF':'QUEUED',deliveryVersion:current.plan==='standard'?1:0,workingDocument:doc,mailState:'PENDING',version:{increment:1}}});
    await tx.auditLog.create({data:{actorType:'system',entity:'agreement_studio',entityId:row.id,action:'agreement.payment_confirmed',metadata:{orderId,paymentId,amountMinor:row.amountMinor}}});
  });
  await paidAgreementTask(row.id).catch(error=>console.error('Agreement queue task deferred',{id:row.id,error:error instanceof Error?error.name:'unknown'}));
  if(row.userId)await (await import('./conversion')).recordConversionPayment({service:'agreements',paymentKey:paymentId,userId:row.userId,amountMinor:row.amountMinor,currency:'INR'});
  await sendAgreementNotice(row.id).catch(()=>undefined);
  return row.id;
}
export async function sendAgreementNotice(id:string){
  const row=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}});
  if(row.paymentStatus!=='PAID'||row.mailState==='SENT')return;
  const signingKey=process.env.JWT_SECRET||process.env.ADMIN_JWT_SECRET;
  if(!signingKey)throw new Error('Agreement recovery signing key is not configured.');
  // Retries use the same version-bound link, including after a crash following SMTP acceptance.
  const key=createHmac('sha256',signingKey).update(`agreement-access:${id}:${row.deliveryVersion}`).digest('hex');
  const url=`${getPublicAppUrl()}/agreements/access?key=${key}`;
  const delivered=row.deliveryVersion>0;
  const subject=delivered?'Your HYMN agreement is ready':row.status==='AWAITING_BRIEF'?'Your custom agreement workroom is ready':'Your custom agreement brief is with HYMN';
  const body=delivered?'Your document is ready to review and download. Your custom plan includes one revision, if applicable.':row.status==='AWAITING_BRIEF'?'Your INR 500 payment is verified. Tell us in your own words what agreement you need, and request an optional callback in your private workroom.':'Payment is verified. Review your brief, request an optional callback, and track your draft in your workroom.';
  const eventKey=`agreement:${id}:notice:${row.deliveryVersion}`;
  const config=getEmailConfig(),client=getEmailClient();
  if(!config.enabled||!client){await prisma.agreementStudioRequest.updateMany({where:{id,deliveryVersion:row.deliveryVersion},data:{mailState:'FAILED'}});return;}
  const payload={html:`<div style="font-family:Arial;max-width:600px;margin:auto;padding:28px"><img src="https://hymnmusic.fun/assets/hymn-music-logo-white.png" alt="HYMN Music" width="120" height="41" style="background:#13151b;padding:10px;box-sizing:content-box;border-radius:8px"><h1>Agreement Studio</h1><p>${body}</p><p><a href="${url}">Open your private agreement workroom</a></p><p>This private link expires in 30 days and is used once to restore access. Do not forward it. Documents remain unsigned until the parties arrange valid execution.</p><p><a href="https://hymnmusic.fun/contact">Contact HYMN</a></p></div>`,text:`${body}\nPrivate workroom: ${url}\nOne-use link; expires in 30 days. Do not forward.\nContact: https://hymnmusic.fun/contact`};
  const reservation=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
    const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id}});
    if(current.deliveryVersion!==row.deliveryVersion||current.paymentStatus!=='PAID')return null;
    const previous=await tx.emailLog.findUnique({where:{eventKey}});
    if(previous){await tx.agreementStudioRequest.update({where:{id},data:{mailState:previous.status==='sent'?'SENT':'REVIEW'}});return null;}
    const log=await tx.emailLog.create({data:{toEmail:row.contactEmail,subject,template:'agreement_studio_notice',eventKey,entityType:'agreement_studio',entityId:id,provider:'smtp',status:'queued',payload}});
    await tx.agreementStudioRequest.update({where:{id},data:{mailState:'SENDING',recoveryHash:secretHash(key),recoveryExpiresAt:new Date(Date.now()+30*86400000)}});return log;
  });
  if(!reservation)return;
  try{
    const result=await client.emails.send({from:config.from,to:row.contactEmail,subject,...payload,...(config.replyTo?{replyTo:config.replyTo}:{})});
    if(result.error)throw Error('SMTP acceptance was not confirmed.');
    await prisma.emailLog.update({where:{id:reservation.id},data:{status:'sent',providerMessageId:result.data?.id,sentAt:new Date()}});
    await prisma.agreementStudioRequest.updateMany({where:{id,deliveryVersion:row.deliveryVersion},data:{mailState:'SENT'}});
  }catch{
    await prisma.emailLog.update({where:{id:reservation.id},data:{status:'failed',errorMessage:'Agreement mail outcome requires review before retry.'}});
    await prisma.agreementStudioRequest.updateMany({where:{id,deliveryVersion:row.deliveryVersion},data:{mailState:'REVIEW'}});
  }
}
export async function processAgreementWebhook(payload:unknown){
  const b=payload as {event?:string;payload?:{payment?:{entity?:{id?:string;order_id?:string}};refund?:{entity?:{payment_id?:string}};dispute?:{entity?:{payment_id?:string}}}};
  const payment=b?.payload?.payment?.entity;const paymentId=payment?.id||b?.payload?.refund?.entity?.payment_id||b?.payload?.dispute?.entity?.payment_id;
  if(!payment?.order_id&&!paymentId)return false;
  const row=await prisma.agreementStudioRequest.findFirst({where:{OR:[...(payment?.order_id?[{providerOrderId:payment.order_id}]:[]),...(paymentId?[{providerPaymentId:paymentId}]:[])]}}).catch((e:{code?:string})=>{if(e.code==='P2021')return null;throw e;});
  if(!row)return false;
  if(['UNPAID','PAID'].includes(row.paymentStatus)&&['payment.captured','order.paid'].includes(b.event||'')&&payment?.order_id&&payment.id)await confirmAgreementPayment(payment.order_id,payment.id);
  if((b.event?.startsWith('refund.')||b.event?.startsWith('payment.dispute.'))&&razorpay&&row.providerPaymentId){
    const paymentState=await razorpay.payments.fetch(row.providerPaymentId);
    if(Number(paymentState.amount_refunded)>0||b.event.startsWith('payment.dispute.'))await prisma.agreementStudioRequest.update({where:{id:row.id},data:{paymentStatus:Number(paymentState.amount_refunded)>=row.amountMinor?'REFUNDED':'REVIEW',status:Number(paymentState.amount_refunded)>=row.amountMinor?'REFUNDED':'PAYMENT_REVIEW',version:{increment:1}}});
  }
  return true;
}
