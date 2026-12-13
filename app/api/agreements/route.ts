import { NextResponse } from 'next/server';
import { validateDocumentFields } from '@/lib/agreement-fields';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { prisma } from '@/lib/prisma';
import { AGREEMENT_VERSION, agreementInputSchema, agreementPrice, buildStudioAgreement } from '@/lib/agreement-studio';
import { studioAgreementPdf } from '@/lib/agreement-studio-pdf';
import { agreementActor, actorWhere, secretHash, AgreementError } from '@/lib/agreement-studio-server';
import { agreementFailure, agreementMutationGuard, limitedAgreementForm } from '@/lib/agreement-studio-http';
export const runtime='nodejs';
export async function GET(){try{const actor=await agreementActor();const requests=await prisma.agreementStudioRequest.findMany({where:actorWhere(actor),orderBy:{updatedAt:'desc'},select:{id:true,plan:true,template:true,status:true,paymentStatus:true,createdAt:true,updatedAt:true,deliveryVersion:true,input:true,amountMinor:true,evidence:{select:{id:true,filename:true},orderBy:{createdAt:'asc'}},documents:{select:{number:true,createdAt:true},orderBy:{number:'desc'}}}});return NextResponse.json({requests},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return agreementFailure(error);}}
export async function POST(request:Request){try{
  await agreementMutationGuard(request);const actor=await agreementActor(true);
  const form=await limitedAgreementForm(request);const input=agreementInputSchema.parse(JSON.parse(String(form.get('input')||'{}')));
  if(actor.user&&input.contactEmail!==actor.user.email.toLowerCase())return NextResponse.json({error:'Use your signed-in account email for delivery and backup, or sign out to continue as a guest.'},{status:400});
  const files=form.getAll('evidence').filter((f):f is File=>f instanceof File&&f.size>0);
  if(files.length>3||files.some(f=>f.type!=='application/pdf'||f.size>2*1024*1024))return NextResponse.json({error:'Attach up to three PDF documents, up to 2 MB each.'},{status:400});
  if(input.plan==='standard'&&input.source==='licensed'&&!files.length)return NextResponse.json({error:'Licensed source material requires a licence or authorization PDF from its authorized source.'},{status:400});
  if(input.plan==='standard'&&input.source==='ai'&&!input.aiEvidenceUrl&&!files.length)return NextResponse.json({error:'Attach an AI tool receipt or licence PDF, or add its HTTPS evidence link.'},{status:400});
  const evidence=[];
  for(const file of files){const bytes=Buffer.from(await file.arrayBuffer());if(bytes.subarray(0,5).toString()!=='%PDF-')return NextResponse.json({error:'Choose a genuine PDF document.'},{status:400});let pdf;try{pdf=await PDFDocument.load(bytes);}catch{return NextResponse.json({error:'The PDF could not be opened. Use an unencrypted, valid PDF.'},{status:400});}if(pdf.getPageCount()<1||pdf.getPageCount()>30)return NextResponse.json({error:'Each evidence PDF must have 1–30 pages.'},{status:400});evidence.push({filename:file.name.replace(/[\r\n<>"/\\]/g,'_').slice(0,120),checksum:secretHash(bytes.toString('base64')),bytes});}
  try{validateDocumentFields(buildStudioAgreement(input));}catch(error){throw new AgreementError(error instanceof Error?error.message:"Check the signing fields.");}
  // Verify that the selected document and evidence can be rendered before taking payment.
  try{if(input.plan==='standard')await studioAgreementPdf({id:randomUUID(),number:1,document:buildStudioAgreement(input),evidence:evidence.map((e,index)=>({...e,id:String(index)}))});}catch{return NextResponse.json({error:'This document could not be rendered. Check the text and evidence PDFs, or contact HYMN before paying.'},{status:400});}
  const row=await prisma.agreementStudioRequest.create({data:{termsVersion:AGREEMENT_VERSION,userId:actor.user?.id,accessHash:actor.accessHash!,contactEmail:input.contactEmail,plan:input.plan,template:input.template,amountMinor:agreementPrice(input.plan,input),input,workingDocument:buildStudioAgreement(input),evidence:{create:evidence}}});
  return NextResponse.json({id:row.id},{status:201});
}catch(error){return agreementFailure(error);}}
