import { NextResponse } from 'next/server';
import { conversionEventSchema } from '@/lib/conversion-schema';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit, requestIdentity } from '@/lib/rate-limit';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { operationsConfigured } from '@/lib/hostinger-operations';
import { writeOperationsConversion } from '@/lib/conversion-hostinger';
import { measurementIdentity } from '@/lib/conversion-session';

export async function POST(request:Request){
  if(!isSameAppOrigin(request))return new NextResponse(null,{status:403});
  if(request.headers.get('dnt')==='1'||request.headers.get('sec-gpc')==='1')return new NextResponse(null,{status:204});
  if(Number(request.headers.get('content-length')||0)>1024)return new NextResponse(null,{status:413});
  const reader=request.body?.getReader();if(!reader)return new NextResponse(null,{status:400});
  const decoder=new TextDecoder();let raw='',bytes=0;
  try{while(true){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>1024){await reader.cancel();return new NextResponse(null,{status:413});}raw+=decoder.decode(chunk.value,{stream:true});}raw+=decoder.decode();}
  catch{return new NextResponse(null,{status:400});}
  const parsed=conversionEventSchema.safeParse(await Promise.resolve().then(()=>JSON.parse(raw)).catch(()=>null));
  if(!parsed.success)return new NextResponse(null,{status:400});
  try{
    const limit=await consumeRateLimit({scope:'conversion-events',identity:requestIdentity(request),limit:90,windowSeconds:60});
    if(!limit.allowed)return new NextResponse(null,{status:429});
    const hosted=operationsConfigured();
    const identity=hosted?measurementIdentity(request):null;
    if(identity?.staff)return new NextResponse(null,{status:204});
    const user=hosted?null:await getSession();
    if(user&&user.role!=='customer')return new NextResponse(null,{status:204});
    const {id,session,service,stage,device,reason}=parsed.data;
    if(hosted) await writeOperationsConversion({key:`conversion:${session}:${id}`,event:`conversion_${stage}`,source:'client',userId:identity?.userId,session,service,device});
    else await prisma.growthEvent.createMany({data:[{key:`conversion:${session}:${id}`,event:`conversion_${stage}`,source:'client',userId:user?.sub,properties:{session,service,device,...(reason?{reason}:{})}}],skipDuplicates:true});
    return new NextResponse(null,{status:204});
  }catch{return new NextResponse(null,{status:503});}
}
