import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/access';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit } from '@/lib/rate-limit';
import { createVideoDistributionOrder } from '@/lib/video-distribution-checkout';
import { customerBrandText } from '@/lib/customer-message';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store'};
export async function POST(request:Request,context:{params:Promise<{id:string}>}){
  if(!isSameAppOrigin(request))return NextResponse.json({error:'Same-origin request required.'},{status:403,headers});
  const auth=await requireUser();if('error'in auth)return auth.error;
  if(auth.user.status!=='active')return NextResponse.json({error:'Your account must be active.'},{status:403,headers});
  const rate=await consumeRateLimit({scope:'video-distribution-checkout',identity:String(auth.user.id),limit:8,windowSeconds:900});
  if(!rate.allowed)return NextResponse.json({error:'Too many checkout attempts. Please wait and try again.'},{status:429,headers});
  const id=Number((await context.params).id);
  if(!Number.isSafeInteger(id)||id<1||id>2147483647)return NextResponse.json({error:'Release not found.'},{status:404,headers});
  try{return NextResponse.json(await createVideoDistributionOrder(id,auth.user.id,await request.json()),{headers});}
  catch(error){const message=error instanceof z.ZodError?error.issues.map(issue=>issue.message).join('; '):error instanceof Error&&!error.name.startsWith('Prisma')?customerBrandText(error.message):'Video checkout could not be created. No payment was taken.';return NextResponse.json({error:message},{status:400,headers});}
}
