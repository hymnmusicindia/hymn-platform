import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AgreementError } from './agreement-studio-server';
import { consumeRateLimit, requestIdentity } from './rate-limit';
import { getPublicAppUrl } from './public-app-url';
export function agreementFailure(error:unknown){
  if(error instanceof SyntaxError)return NextResponse.json({error:'The request could not be read. Check the submitted fields.'},{status:400});
  if(error instanceof AgreementError)return NextResponse.json({error:error.message},{status:error.status});
  if(error instanceof ZodError)return NextResponse.json({error:error.issues[0]?.message||'Check the required fields.'},{status:400});
  console.error('Agreement studio operation failed',{type:error instanceof Error?error.name:'unknown'});
  return NextResponse.json({error:'We could not complete this request. Your saved work is preserved; refresh and try again.'},{status:500});
}
export async function agreementMutationGuard(request:Request){
  if(Number(request.headers.get('content-length')||0)>7*1024*1024)throw new AgreementError('This request is too large. Attach up to three PDFs of 2 MB each.',413);
  const origin=request.headers.get('origin');
  if(origin&&origin!==getPublicAppUrl(request.url)&&origin!==new URL(request.url).origin)throw new AgreementError('Request origin is not allowed.',403);
  const rate=await consumeRateLimit({scope:'agreement-studio-write',identity:requestIdentity(request),limit:40,windowSeconds:3600});
  if(!rate.allowed)throw new AgreementError('Too many requests. Please try again later.',429);
}
export async function limitedAgreementForm(request:Request){
  if(!request.body)throw new AgreementError('Request body is required.');
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  while(true){const result=await reader.read();if(result.done)break;total+=result.value.byteLength;if(total>7*1024*1024){await reader.cancel();throw new AgreementError('The uploaded request exceeds 7 MB.',413);}chunks.push(result.value);}
  return new Response(Buffer.concat(chunks),{headers:{'Content-Type':request.headers.get('content-type')||''}}).formData();
}
