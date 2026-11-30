import { NextResponse } from 'next/server';
import { requireUser,requireAdminPermission } from './access';
import { getPublicAppUrl } from './public-app-url';
import { consumeRateLimit } from './rate-limit';
import { ReviewDraftError,reviewDraft } from './playlist-review-drafts';
import { ZodError } from 'zod';
import { readJsonBody, RequestBodyError } from './request-body';
export async function playlistDraftHttp(request:Request,id:string,admin=false){
 const headers={'Cache-Control':'private, no-store'};
 const auth=admin?await requireAdminPermission('services.manage'):await requireUser();if('error' in auth){auth.error.headers.set('Cache-Control','private, no-store');return auth.error;}
 const actor='user' in auth?auth.user.id:'sub' in auth?Number(auth.sub):0;
 if(!actor)return NextResponse.json({error:'Sign in with a named account to save private drafts.'},{status:403,headers});
 if(!/^[1-9]\d*$/.test(id)||(!Number.isSafeInteger(Number(id))||Number(id)>2147483647))return NextResponse.json({error:'Invalid review.'},{status:400,headers});
 try{
  let input:unknown;
  if(request.method==='PUT'){
   if(request.headers.get('origin')!==new URL(getPublicAppUrl()).origin)return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
   if(!request.headers.get('content-type')?.includes('application/json'))return NextResponse.json({error:'Use JSON.'},{status:415,headers});
   const rate=await consumeRateLimit({scope:'playlist-review-draft',identity:String(actor),limit:120,windowSeconds:3600});if(!rate.allowed)return NextResponse.json({error:'Draft saving limit reached. Keep your notes and try again later.'},{status:429,headers});
   input=await readJsonBody(request,16000);
  }
  return NextResponse.json({draft:await reviewDraft(actor,Number(id),admin,input)},{headers});
 }catch(error){return NextResponse.json({error:error instanceof ReviewDraftError||error instanceof RequestBodyError?error.message:error instanceof ZodError?'Check the draft fields.':'The draft could not be loaded or saved. Your entered notes have been kept.'},{status:error instanceof ReviewDraftError||error instanceof RequestBodyError?error.status:error instanceof SyntaxError||error instanceof ZodError?400:503,headers});}
}
