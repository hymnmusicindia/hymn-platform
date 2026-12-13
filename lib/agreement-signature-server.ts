import 'server-only';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import type { AgreementStudioSignature, Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { AgreementError, secretHash } from './agreement-studio-server';
import { agreementInputSchema, agreementDocumentSchema } from './agreement-studio';
import { FIELD_RESPONSES_MARKER, recordedFieldResponses, SIGNATURE_CONSENT, SIGNATURE_CONSENT_VERSION, signatureSubmissionSchema, type AgreementSignatureRecord } from './agreement-signature';
import { getEmailClient, getEmailConfig } from './email/email-client';
import { getPublicAppUrl } from './public-app-url';
import { agreementActor } from './agreement-studio-server';
import { z } from 'zod';
import { agreementFieldsSchema, validateDocumentFields, documentSigningFields, validateFieldResponses } from './agreement-fields';
import { requestIdentity } from './rate-limit';

function canonical(value:unknown):unknown{return Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)])):value;}
export async function signatureDocumentHash(db:Prisma.TransactionClient,id:string,number:number){
  const [document,evidence]=await Promise.all([db.agreementStudioDocument.findUnique({where:{requestId_number:{requestId:id,number}}}),db.agreementStudioEvidence.findMany({where:{requestId:id},select:{id:true,checksum:true},orderBy:{id:'asc'}})]);
  if(!document)throw new AgreementError('The delivered document was not found.',404);
  return createHash('sha256').update(JSON.stringify(canonical({requestId:id,number,document:document.document,evidence}))).digest('hex');
}
export function signatureRecord(row:AgreementStudioSignature):AgreementSignatureRecord{return {fieldValues:recordedFieldResponses(row.consentText),id:row.id,party:row.party as 'A'|'B',partyName:row.partyName,partyEmail:row.partyEmail,documentNumber:row.documentNumber,documentHash:row.documentHash,name:row.name,mode:row.mode as AgreementSignatureRecord['mode'],strokes:row.strokes as AgreementSignatureRecord['strokes'],image:row.image?`data:image/png;base64,${Buffer.from(row.image).toString('base64')}`:null,signedAt:row.signedAt?.toISOString()||null,mailState:row.mailState,expiresAt:row.expiresAt.toISOString(),consentVersion:row.consentVersion};}

/** Explicit purchaser action; private signing capabilities are delivered only to the named party emails. */
export async function inviteAgreementSigners(id:string,parties:Array<'A'|'B'>,version:number){
  const account=await agreementActor();if(!account.user)throw new AgreementError('Sign up or sign in before inviting parties to sign.',401);
  const client=getEmailClient(),config=getEmailConfig();
  const invitations=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
    const row=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id}});
    if(row.version!==version||row.paymentStatus!=='PAID'||!['DELIVERED','COMPLETED'].includes(row.status))throw new AgreementError('Refresh and review the latest delivered agreement before requesting signatures.',409);
    const input=agreementInputSchema.parse(row.input),documentHash=await signatureDocumentHash(tx,id,row.deliveryVersion);
    const delivered=await tx.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:id,number:row.deliveryVersion}}});
    try{validateDocumentFields(agreementDocumentSchema.parse(delivered.document));}catch(error){throw new AgreementError(error instanceof Error?error.message:"Check the signing fields.");}
    if(!input.partyA.trim()||!input.partyB.trim()||!z.string().email().safeParse(input.partyAEmail).success||!z.string().email().safeParse(input.partyBEmail).success)throw new AgreementError('The drafting team must confirm both parties’ names and signing emails before sending invitations.',409);
    const ready:Array<{id:string;token:string;email:string;partyName:string;number:number}>=[];
    for(const party of [...new Set(parties)]){
      const existing=await tx.agreementStudioSignature.findUnique({where:{requestId_documentNumber_party:{requestId:id,documentNumber:row.deliveryVersion,party}}});
      if(existing&&(existing.signedAt||existing.mailState!=='FAILED'))continue;
      const token=randomBytes(32).toString('hex'),email=(party==='A'?input.partyAEmail:input.partyBEmail).toLowerCase(),partyName=party==='A'?input.partyA:input.partyB;
      const data={partyName,partyEmail:email,documentHash,tokenHash:secretHash(token),expiresAt:new Date(Date.now()+30*86400000),mailState:client&&config.enabled?'PENDING':'FAILED'};
      const invitation=await tx.agreementStudioSignature.upsert({where:{requestId_documentNumber_party:{requestId:id,documentNumber:row.deliveryVersion,party}},create:{requestId:id,documentNumber:row.deliveryVersion,party,...data},update:data});
      if(client&&config.enabled)ready.push({id:invitation.id,token,email,partyName,number:row.deliveryVersion});
    }
    return ready;
  });
  for(const invite of invitations){
    const url=`${getPublicAppUrl()}/agreements/sign/${invite.token}`,eventKey=`agreement-signature:${invite.id}`;
    const subject='Your private agreement signing link | HYMN';
    const text=`You have been invited to review and sign agreement ${id}, version ${invite.number}, for the named party ${invite.partyName}.\nSign up or sign in with this invited email, review the entire document and confirm your own name and intent before signing. Viewing the link does not sign anything.\nPrivate signing link: ${url}\nValid for 30 days. Do not forward this link; it allows signing for the addressed party. This is a recorded electronic signature, not a certified DSC or Aadhaar eSign.\nSupport: https://hymnmusic.fun/contact`;
    const html=`<div style="font-family:Arial;max-width:600px;margin:auto;padding:28px"><img src="https://hymnmusic.fun/assets/hymn-music-logo-white.png" width="120" alt="HYMN Music" style="background:#13151b;padding:10px;border-radius:8px"><h1>Review. Confirm. Sign.</h1><p>You have been invited to review agreement version ${invite.number}.</p><p><a href="${url}">Open your private signing page</a></p><p>Both parties need a HYMN account. Sign up or sign in with this invited email. Viewing this link does not sign anything. Review the document, enter your signatory name and confirm your intent. Keep this link private; it expires in 30 days.</p><p>Recorded electronic signature. Certified DSC/Aadhaar eSign and identity verification are not included.</p><a href="https://hymnmusic.fun/contact">Contact HYMN</a></div>`;
    const reserved=await prisma.emailLog.create({data:{toEmail:invite.email,subject,template:'agreement_signature_invite',eventKey,entityType:'agreement_signature',entityId:invite.id,provider:'smtp',status:'queued',payload:{html,text}}}).catch(()=>null);
    if(!reserved){await prisma.agreementStudioSignature.update({where:{id:invite.id},data:{mailState:'REVIEW'}});continue;}
    try{
      const sent=await client!.emails.send({from:config.from,to:invite.email,subject,html,text,...(config.replyTo?{replyTo:config.replyTo}:{})});
      if(sent.error)throw Error('Mail acceptance not confirmed.');
      await prisma.emailLog.update({where:{id:reserved.id},data:{status:'sent',providerMessageId:sent.data?.id,sentAt:new Date()}});
      await prisma.agreementStudioSignature.update({where:{id:invite.id},data:{mailState:'SENT'}});
    }catch{
      await prisma.emailLog.update({where:{id:reserved.id},data:{status:'failed',errorMessage:'Signature invitation delivery requires review. Do not replay without checking SMTP acceptance.'}});
      await prisma.agreementStudioSignature.update({where:{id:invite.id},data:{mailState:'REVIEW'}});
    }
  }
}

export async function signingAccess(token:string){
  if(!/^[a-f0-9]{64}$/.test(token))throw new AgreementError('This signing link is invalid or expired.',404);
  const row=await prisma.agreementStudioSignature.findFirst({where:{tokenHash:secretHash(token),expiresAt:{gt:new Date()}},include:{request:true}});
  if(!row||row.request.paymentStatus!=='PAID'||row.request.deliveryVersion!==row.documentNumber||!['DELIVERED','COMPLETED'].includes(row.request.status))throw new AgreementError('This signing link is expired, superseded or unavailable.',404);
  const actor=await agreementActor();
  if(!actor.user)throw new AgreementError('Create an account or sign in with the email on this signing invitation.',401);
  if(actor.user.email.toLowerCase()!==row.partyEmail.toLowerCase())throw new AgreementError('Sign in with the email address named on this invitation.',403);
  if(row.documentHash!==await signatureDocumentHash(prisma,row.requestId,row.documentNumber))throw new AgreementError('The document no longer matches this signing invitation. Contact HYMN.',409);
  return {...row,signingUserId:actor.user.id};
}
export async function signingView(token:string){
  const invite=await signingAccess(token);
  const [document,signatures]=await Promise.all([prisma.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:invite.requestId,number:invite.documentNumber}}}),prisma.agreementStudioSignature.findMany({where:{requestId:invite.requestId,documentNumber:invite.documentNumber},orderBy:{party:'asc'}})]);
  return {requestId:invite.requestId,documentNumber:invite.documentNumber,documentHash:invite.documentHash,document:agreementDocumentSchema.parse(document.document),invitation:signatureRecord(invite),signatures:signatures.map(signatureRecord)};
}
export async function recordAgreementSignature(token:string,body:unknown,request:Request){
  const input=signatureSubmissionSchema.parse(body),invite=await signingAccess(token);
  const delivered=await prisma.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:invite.requestId,number:invite.documentNumber}}});
  try{validateFieldResponses(documentSigningFields(agreementDocumentSchema.parse(delivered.document)),invite.party as 'A'|'B',input.fieldValues||{});}catch(error){throw new AgreementError(error instanceof Error?error.message:'Check your fields.');}
  if(invite.signedAt)throw new AgreementError('This signature is already recorded and cannot be replaced.',409);
  let image:Buffer|undefined;
  if(input.mode==='UPLOADED'){
    const bytes=Buffer.from(input.image!.split(',')[1],'base64');
    if(bytes.length>300000||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new AgreementError('Use a PNG signature image smaller than 300 KB.');
    try{const normalized=sharp(bytes,{limitInputPixels:1000000}).flatten({background:'#ffffff'}).resize({width:700,height:250,fit:'inside',withoutEnlargement:true});const stats=await normalized.clone().stats();if(!stats.channels.some(channel=>channel.stdev>1))throw Error('Blank');image=await normalized.png().toBuffer();}catch{throw new AgreementError('The signature image could not be read, is blank or is too large.');}
  }
  const secret=process.env.JWT_SECRET||process.env.ADMIN_JWT_SECRET;if(!secret)throw new AgreementError('Signing is temporarily unavailable.',503);
  await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${invite.requestId}::uuid FOR UPDATE`;
    const current=await tx.agreementStudioRequest.findUniqueOrThrow({where:{id:invite.requestId}});
    const signature=await tx.agreementStudioSignature.findUniqueOrThrow({where:{id:invite.id}});
    if(signature.signedAt||signature.tokenHash!==secretHash(token)||signature.expiresAt<=new Date())throw new AgreementError('This signature is already recorded or its link has expired.',409);
    if(current.paymentStatus!=='PAID'||current.deliveryVersion!==invite.documentNumber||!['DELIVERED','COMPLETED'].includes(current.status)||input.documentHash!==signature.documentHash||signature.documentHash!==await signatureDocumentHash(tx,invite.requestId,invite.documentNumber))throw new AgreementError('The agreement changed. Review the latest version before signing.',409);
    const [{signedAt}]=await tx.$queryRaw<Array<{signedAt:Date}>>`SELECT clock_timestamp() AS "signedAt"`;
    await tx.agreementStudioSignature.update({where:{id:invite.id},data:{signedUserId:invite.signingUserId,name:input.name,mode:input.mode,strokes:input.mode==='DRAWN'?input.strokes:undefined,image:image?new Uint8Array(image):undefined,signedAt,consentText:SIGNATURE_CONSENT+(input.fieldValues&&Object.keys(input.fieldValues).length?FIELD_RESPONSES_MARKER+JSON.stringify(input.fieldValues):''),consentVersion:SIGNATURE_CONSENT_VERSION,clientFingerprint:createHmac('sha256',secret).update(`${requestIdentity(request)}|${request.headers.get('user-agent')?.slice(0,400)||''}`).digest('hex')}});
    await tx.agreementStudioRequest.update({where:{id:invite.requestId},data:{version:{increment:1}}});
    await tx.auditLog.create({data:{actorType:'signatory',entity:'agreement_signature',entityId:invite.id,action:'agreement.signature_recorded',metadata:{requestId:invite.requestId,documentNumber:invite.documentNumber,party:invite.party,documentHash:signature.documentHash,signedAt:signedAt.toISOString(),consentVersion:SIGNATURE_CONSENT_VERSION}}});
  });
  return signingView(token);
}

/** Field layout is part of the signed document hash and locks as soon as invitations exist. */
export async function saveAgreementFields(id:string,raw:unknown,version:number) {
  const actor=await agreementActor();
  const fields=agreementFieldsSchema.parse(raw);
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM agreement_studio_requests WHERE id=${id}::uuid FOR UPDATE`;
    const row=await tx.agreementStudioRequest.findFirst({where:{id,OR:[...(actor.user?[{userId:actor.user.id}]:[]),...(actor.accessHash?[{userId:null,accessHash:actor.accessHash}]:[])]}});
    if(!row)throw new AgreementError('Agreement not found.',404);
    if(row.version!==version||row.paymentStatus!=='PAID'||!['DELIVERED','COMPLETED'].includes(row.status))throw new AgreementError('Refresh the latest delivered agreement before placing fields.',409);
    if(await tx.agreementStudioSignature.count({where:{requestId:id,documentNumber:row.deliveryVersion}}))throw new AgreementError('The field layout is locked because signing invitations already exist.',409);
    const delivered=await tx.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:id,number:row.deliveryVersion}}});
    const document=agreementDocumentSchema.parse({...agreementDocumentSchema.parse(delivered.document),fields});
    try{validateDocumentFields(document);}catch(error){throw new AgreementError(error instanceof Error?error.message:"Check the signing fields.");}
    await tx.agreementStudioDocument.update({where:{id:delivered.id},data:{document}});
    await tx.agreementStudioRequest.update({where:{id},data:{workingDocument:document,version:{increment:1}}});
    await tx.auditLog.create({data:{actorType:actor.user?'user':'guest',actorId:actor.user?.id,entity:'agreement_studio',entityId:id,action:'agreement.fields_saved',metadata:{documentNumber:row.deliveryVersion,fieldCount:fields.length}}});
  });
}
