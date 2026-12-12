import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdminPermission } from '@/lib/access';
import { agreementActor, ownedAgreement, AgreementError } from '@/lib/agreement-studio-server';
import { agreementFailure } from '@/lib/agreement-studio-http';
import { agreementDocumentSchema } from '@/lib/agreement-studio';
import { signatureRecord, signatureDocumentHash } from '@/lib/agreement-signature-server';
import { studioAgreementPdf } from '@/lib/agreement-studio-pdf';
export const runtime='nodejs';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{
  const id=z.string().uuid().parse((await params).id),url=new URL(request.url);let row;
  if(url.searchParams.get('admin')==='1'){const admin=await requireAdminPermission('services.manage');if('error'in admin)return admin.error;row=await prisma.agreementStudioRequest.findUnique({where:{id}});}else row=await ownedAgreement(id,await agreementActor());
  if(!row)throw new AgreementError('This document is not available.',404);
  const evidenceId=url.searchParams.get('evidence');
  if(evidenceId){const item=await prisma.agreementStudioEvidence.findFirst({where:{id:z.string().uuid().parse(evidenceId),requestId:id}});if(!item)throw new AgreementError('Evidence not found.',404);return new NextResponse(new Uint8Array(item.bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${item.filename.replace(/[^\x20-\x7e]|["\\]/g,'_')}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
  if(row.paymentStatus!=='PAID')throw new AgreementError('This document is not available.',404);
  const number=url.searchParams.has('version')?z.coerce.number().int().positive().parse(url.searchParams.get('version')):row.deliveryVersion;
  const document=await prisma.agreementStudioDocument.findUnique({where:{requestId_number:{requestId:id,number}}});
  if(!document)throw new AgreementError('No delivered document is available yet.',404);
  const evidence=await prisma.agreementStudioEvidence.findMany({where:{requestId:id},orderBy:{createdAt:'asc'}});
  const signatures=await prisma.agreementStudioSignature.findMany({where:{requestId:id,documentNumber:number},orderBy:{party:'asc'}});
  const hash=await signatureDocumentHash(prisma,id,number);if(signatures.some(signature=>signature.signedAt&&signature.documentHash!==hash))throw new AgreementError('The signed document no longer matches its signing record. Contact HYMN.',409);
  const bytes=await studioAgreementPdf({id,number,document:agreementDocumentSchema.parse(document.document),evidence,signatures:signatures.map(signatureRecord)});
  return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="HYMN-Agreement-${id.slice(0,8)}-v${number}.pdf"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
}catch(error){return agreementFailure(error);}}
