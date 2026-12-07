import { NextResponse } from 'next/server';
import { signingView, recordAgreementSignature } from '@/lib/agreement-signature-server';
import { agreementFailure, agreementMutationGuard } from '@/lib/agreement-studio-http';
type Context={params:Promise<{token:string}>};
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
export async function GET(_request:Request,{params}:Context){try{return NextResponse.json(await signingView((await params).token),{headers});}catch(error){return agreementFailure(error);}}
export async function POST(request:Request,{params}:Context){try{
  await agreementMutationGuard(request);
  const reader=request.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
  if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>450000){await reader.cancel();return NextResponse.json({error:'The signature is too large. Use a smaller image or draw your signature.'},{status:413,headers});}chunks.push(value);}
  return NextResponse.json(await recordAgreementSignature((await params).token,JSON.parse(Buffer.concat(chunks).toString('utf8')),request),{headers});
}catch(error){return agreementFailure(error);}}
