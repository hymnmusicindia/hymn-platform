import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { razorpay, verifyRazorpaySignature } from '@/lib/razorpay';
import { agreementActor, ownedAgreement, agreementView, AgreementError, confirmAgreementPayment, sendAgreementNotice } from '@/lib/agreement-studio-server';
import { agreementFailure, agreementMutationGuard } from '@/lib/agreement-studio-http';
import { saveAgreementCallbackContact } from '@/lib/agreement-callback';
import { agreementInputSchema, buildStudioAgreement } from '@/lib/agreement-studio';
import { paidAgreementTask } from '@/lib/agreement-studio-server';
import { createAdminTaskOnce } from '@/lib/task-queue';
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,{params}:Context){try{const id=z.string().uuid().parse((await params).id);return NextResponse.json({request:await agreementView(id,await agreementActor())},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return agreementFailure(error);}}
export async function POST(request:Request,{params}:Context){try{
  await agreementMutationGuard(request);const id=z.string().uuid().parse((await params).id),actor=await agreementActor();const row=await ownedAgreement(id,actor);const body=await request.json();
  if(body.action==='checkout'){
    if(row.paymentStatus==='PAID')return NextResponse.json({paid:true});
    if(!razorpay)throw new AgreementError('Payments are temporarily unavailable. Your brief is saved; please return later.',503);
    const order=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
      const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id}});
      if(!['UNPAID','PAID'].includes(current.paymentStatus))throw new AgreementError('This payment requires review. Contact HYMN before attempting another payment.',409);
      if(current.providerOrderId)return {id:current.providerOrderId};
      const order=await razorpay!.orders.create({amount:current.amountMinor,currency:'INR',receipt:`agr_${id.slice(0,30)}`,notes:{product:'agreement_studio',agreement_id:id}});
      await tx.agreementStudioRequest.update({where:{id},data:{providerOrderId:order.id,status:'AWAITING_PAYMENT',version:{increment:1}}});return order;
    },{timeout:30000});
    return NextResponse.json({email:row.contactEmail,plan:row.plan,orderId:order.id,amount:row.amountMinor,currency:'INR',key:process.env.RAZORPAY_KEY_ID||process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID});
  }
  if(body.action==='verify'){
    const proof=z.object({razorpay_order_id:z.string().min(1).max(200),razorpay_payment_id:z.string().min(1).max(200),razorpay_signature:z.string().min(1).max(256)}).parse(body);
    if(proof.razorpay_order_id!==row.providerOrderId||!verifyRazorpaySignature(proof.razorpay_order_id,proof.razorpay_payment_id,proof.razorpay_signature))throw new AgreementError('Payment verification failed. Refresh to check status before paying again.');
    await confirmAgreementPayment(proof.razorpay_order_id,proof.razorpay_payment_id);
  }else if(body.action==='claim'){
    if(!actor.user||actor.user.email.toLowerCase()!==row.contactEmail.toLowerCase())throw new AgreementError('Sign in with the email used for this agreement to back it up.',403);
    await prisma.agreementStudioRequest.updateMany({where:{id,userId:null,accessHash:actor.accessHash!},data:{userId:actor.user.id}});
  }else if(body.action==='brief'){
    const brief=z.string().trim().min(30).max(6000).parse(body.brief),workTitle=z.string().trim().min(3).max(160).parse(body.workTitle);
    const version=z.number().int().positive().parse(body.version);
    const updatedInput=agreementInputSchema.parse({...row.input as object,brief,workTitle});
    const changed=await prisma.agreementStudioRequest.updateMany({where:{id,plan:'custom',paymentStatus:'PAID',status:'AWAITING_BRIEF',version},data:{input:updatedInput,workingDocument:buildStudioAgreement(updatedInput),status:'QUEUED',version:{increment:1}}});
    if(!changed.count)throw new AgreementError('The brief has already been submitted or this request changed. Refresh to check its status.',409);
    await paidAgreementTask(id);
  }else if(body.action==='revision'){
    body.version=z.number().int().positive().parse(body.version);
    const note=z.string().trim().min(10).max(5000).parse(body.note);
    const changed=await prisma.agreementStudioRequest.updateMany({where:{id,plan:'custom',paymentStatus:'PAID',status:{in:['DELIVERED','COMPLETED']},signatures:{none:{signedAt:{not:null}}},revisionUsed:0,version:body.version},data:{revisionUsed:1,revisionNote:note,status:'REVISION_REQUESTED',version:{increment:1}}});
    if(!changed.count)throw new AgreementError('The included revision is unavailable or the document changed. Refresh to check its status.',409);
    await createAdminTaskOnce({eventKey:`agreement:${id}:revision`,type:'Agreement revision',priority:'normal',title:`Revise agreement ${id.slice(0,8)}`,body:note,href:`/admin/agreements?id=${id}`,entityType:'agreement_studio',entityId:id});
  }else if(body.action==='callback'){
    const details=z.object({phone:z.string().trim().regex(/^\+?[0-9 ()-]{8,25}$/),preferred:z.string().trim().min(5).max(250),timezone:z.string().trim().min(2).max(80)}).parse(body);
    await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
      const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id}});
      if(current.plan!=='custom'||current.paymentStatus!=='PAID'||current.callbackStatus)throw new AgreementError('A callback is already requested, or this is not a paid custom agreement.',409);
      const clientCardId=await saveAgreementCallbackContact(tx,current,actor,details.phone);
      await tx.agreementStudioRequest.update({where:{id},data:{callback:{...details,clientCardId,saveForFutureCalls:true},callbackStatus:'REQUESTED',version:{increment:1}}});
    },{timeout:20000});
    await createAdminTaskOnce({eventKey:`agreement:${id}:callback`,type:'Agreement callback',priority:'normal',title:`Callback for agreement ${id.slice(0,8)}`,body:`${details.phone}; ${details.preferred} (${details.timezone}). A preference, not a confirmed appointment.`,href:`/admin/agreements?id=${id}`,entityType:'agreement_studio',entityId:id});
  }else if(body.action==='accept'){
    body.version=z.number().int().positive().parse(body.version);
    const changed=await prisma.agreementStudioRequest.updateMany({where:{id,paymentStatus:'PAID',status:'DELIVERED',version:body.version},data:{status:'COMPLETED',version:{increment:1}}});
    if(!changed.count)throw new AgreementError('Refresh to review the latest delivered document.',409);
  }else if(body.action==='email'){
    if(row.paymentStatus!=='PAID')throw new AgreementError('Payment is not confirmed.',409);await sendAgreementNotice(id);
  }else if(body.action!=='verify')throw new AgreementError('Unknown action.');
  return NextResponse.json({request:await agreementView(id,actor)});
}catch(error){return agreementFailure(error);}}
