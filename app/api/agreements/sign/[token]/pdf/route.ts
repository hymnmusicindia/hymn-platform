import { NextResponse } from 'next/server';
import { signingAccess, signatureRecord } from '@/lib/agreement-signature-server';
import { agreementFailure } from '@/lib/agreement-studio-http';
import { agreementDocumentSchema } from '@/lib/agreement-studio';
import { prisma } from '@/lib/prisma';
import { studioAgreementPdf } from '@/lib/agreement-studio-pdf';
export const runtime='nodejs';
export async function GET(_request:Request,{params}:{params:Promise<{token:string}>}){try{
  const invite=await signingAccess((await params).token);
  const [document,evidence,signatures]=await Promise.all([prisma.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:invite.requestId,number:invite.documentNumber}}}),prisma.agreementStudioEvidence.findMany({where:{requestId:invite.requestId},orderBy:{createdAt:'asc'}}),prisma.agreementStudioSignature.findMany({where:{requestId:invite.requestId,documentNumber:invite.documentNumber},orderBy:{party:'asc'}})]);
  const bytes=await studioAgreementPdf({id:invite.requestId,number:invite.documentNumber,document:agreementDocumentSchema.parse(document.document),evidence,signatures:signatures.map(signatureRecord)});
  return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="HYMN-Agreement-${invite.requestId.slice(0,8)}-v${invite.documentNumber}.pdf"`,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
}catch(error){return agreementFailure(error);}}
