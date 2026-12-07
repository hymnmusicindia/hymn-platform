import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminPermission } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { agreementView, AgreementError, protectedDocument, sendAgreementNotice } from '@/lib/agreement-studio-server';
import { agreementFailure, agreementMutationGuard } from '@/lib/agreement-studio-http';
import type { AgreementDocument } from '@/lib/agreement-studio';
import { studioAgreementPdf } from '@/lib/agreement-studio-pdf';
import { resolveAdminTask } from '@/lib/task-queue';
const nobody={user:null,accessHash:null};
type Context={params:Promise<{id:string}>};
export async function GET(_request:Request,{params}:Context){const admin=await requireAdminPermission('services.manage');if('error'in admin)return admin.error;try{return NextResponse.json({request:await agreementView(z.string().uuid().parse((await params).id),nobody,true)},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return agreementFailure(error);}}
export async function POST(request:Request,{params}:Context){const admin=await requireAdminPermission('services.manage');if('error'in admin)return admin.error;try{
  await agreementMutationGuard(request);const id=z.string().uuid().parse((await params).id),body=await request.json();
  const row=await prisma.agreementStudioRequest.findUnique({where:{id}});if(!row||row.paymentStatus!=='PAID')throw new AgreementError('Paid agreement not found.',404);
  if(body.action==='email'){await sendAgreementNotice(id);return NextResponse.json({request:await agreementView(id,nobody,true)});}
  const version=z.number().int().positive().parse(body.version);
  let document:AgreementDocument|undefined;let finalInput=row.input;
  if(['save','deliver'].includes(body.action)&&body.parties){const fields=z.object({partyA:z.string().trim().max(160),partyB:z.string().trim().max(160),partyAEmail:z.string().trim().max(254),partyBEmail:z.string().trim().max(254)}).strict().parse(body.parties);finalInput={...row.input as object,...fields};}
  if(['save','deliver'].includes(body.action)){
    if(row.plan!=='custom'||!['QUEUED','DRAFTING','REVISION_REQUESTED'].includes(row.status))throw new AgreementError('Only an active paid custom brief or requested revision can be drafted.',409);
    document=protectedDocument(body.document,finalInput);
    if(body.action==='deliver'){
      if((finalInput as {template?:string}).template==='custom'){const parties=z.object({partyA:z.string().trim().min(2),partyB:z.string().trim().min(2),partyAEmail:z.string().email(),partyBEmail:z.string().email()}).safeParse(finalInput);if(!parties.success)throw new AgreementError('Confirm both parties’ names and signing emails before delivering a custom agreement.');if(document.clauses.some(clause=>/\[Drafting note:/i.test(clause.body)))throw new AgreementError('Complete each custom drafting note before delivery.');}
      const evidence=await prisma.agreementStudioEvidence.findMany({where:{requestId:id},orderBy:{createdAt:'asc'}});
      await studioAgreementPdf({id,number:row.deliveryVersion+1,document,evidence});
    }
  }else if(body.action!=='callback_done')throw new AgreementError('Unknown action.');
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
    const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id}});
    if(current.version!==version||current.paymentStatus!=='PAID')throw new AgreementError('This request changed. Refresh before saving or delivering.',409);
    if(body.action==='callback_done'){
      if(current.callbackStatus!=='REQUESTED')throw new AgreementError('No callback is waiting.',409);
      await tx.agreementStudioRequest.update({where:{id},data:{callbackStatus:'CONTACTED',version:{increment:1}}});
    }else{
      if(document&&body.action==='deliver')await tx.agreementStudioDocument.create({data:{requestId:id,number:current.deliveryVersion+1,document}});
      await tx.agreementStudioRequest.update({where:{id},data:{input:finalInput as Prisma.InputJsonValue,workingDocument:document,status:body.action==='deliver'?'DELIVERED':current.status==='REVISION_REQUESTED'?'REVISION_REQUESTED':'DRAFTING',deliveryVersion:body.action==='deliver'?{increment:1}:undefined,mailState:body.action==='deliver'?'PENDING':undefined,version:{increment:1}}});
    }
    await tx.auditLog.create({data:{actorType:'admin',actorId:'sub'in admin?Number(admin.sub):null,entity:'agreement_studio',entityId:id,action:`agreement.${body.action}`,metadata:{version}}});
  });
  if(body.action==='deliver'){await Promise.allSettled([sendAgreementNotice(id),resolveAdminTask(`agreement:${id}:draft`,'Draft delivered.'),resolveAdminTask(`agreement:${id}:revision`,'Revision delivered.')]);}
  if(body.action==='callback_done')await resolveAdminTask(`agreement:${id}:callback`,'Customer contacted.').catch(()=>undefined);
  return NextResponse.json({request:await agreementView(id,nobody,true)});
}catch(error){return agreementFailure(error);}}
