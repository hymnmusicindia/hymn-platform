import { NextRequest,NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { beatVisitor } from '@/lib/beat-engagement';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit,requestIdentity } from '@/lib/rate-limit';
const schema=z.object({surface:z.enum(['BEAT','ENGINEER_GIG']),kind:z.enum(['visit','impression','click']),campaignId:z.string().uuid().optional()});
export async function POST(request:NextRequest){if(!isSameAppOrigin(request))return NextResponse.json({error:'Invalid origin.'},{status:403});
 const limit=await consumeRateLimit({scope:'marketplace-events',identity:requestIdentity(request),limit:90,windowSeconds:60});if(!limit.allowed)return NextResponse.json({error:'Please retry later.'},{status:429});
 try{const body=schema.parse(await request.json());const visitor=beatVisitor(request.cookies.get('hymn-beat-visitor')?.value);const day=new Date().toISOString().slice(0,10);
 if(body.kind!=='visit'){
  const campaign=body.campaignId?await prisma.marketplacePromotion.findFirst({where:{id:body.campaignId,kind:body.surface,status:'ACTIVE',paidAt:{not:null},endsAt:{gt:new Date()}}}):null;if(!campaign)return NextResponse.json({recorded:false});
 }
 const event=body.kind==='visit'?'marketplace_visit':`promotion_${body.kind}`;
 await prisma.growthEvent.createMany({data:[{key:`${event}:${body.campaignId||body.surface}:${visitor.key}:${day}`,event,visitorId:visitor.key,source:'marketplace',campaign:body.campaignId,properties:{surface:body.surface}}],skipDuplicates:true});
 const response=NextResponse.json({recorded:true});if(visitor.fresh)response.cookies.set('hymn-beat-visitor',visitor.cookie,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:31536000});return response;
 }catch{return NextResponse.json({recorded:false},{status:400});}}
