import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit } from '@/lib/rate-limit';
import { cancelPromotion, createPromotion, promotionRate, promotionTargets, managePromotion, recoverPromotion } from '@/lib/marketplace-promotions';
import { verifyRazorpaySignature } from '@/lib/razorpay';
import { confirmPromotion } from '@/lib/marketplace-promotions';
const checkout=z.object({action:z.literal('checkout'),kind:z.enum(['BEAT','ENGINEER_GIG']),targetId:z.number().int().positive(),days:z.union([z.literal(1),z.literal(3),z.literal(7),z.literal(14),z.literal(30)]),requestKey:z.string().uuid(),expectedDailyMinor:z.number().int().min(4000).max(8000),termsAccepted:z.literal(true)});
const mutation=z.discriminatedUnion('action',[checkout,z.object({action:z.literal('verify'),orderId:z.string().min(1).max(100),paymentId:z.string().min(1).max(100),signature:z.string().min(1).max(256)}),z.object({action:z.literal('cancel'),id:z.string().uuid()}),z.object({action:z.literal('recover'),id:z.string().uuid()}),z.object({action:z.literal('PAUSE'),id:z.string().uuid()}),z.object({action:z.literal('RESUME'),id:z.string().uuid()})]);
export async function GET(){const auth=await requireUser();if('error'in auth)return auth.error;
 try{const [rate,targets,campaigns]=await Promise.all([promotionRate(),promotionTargets(auth.user.id),prisma.marketplacePromotion.findMany({where:{userId:auth.user.id},orderBy:{createdAt:'desc'},take:100,include:{beat:{select:{title:true}},listing:{select:{title:true}}}})]);
 const metrics=await prisma.growthEvent.groupBy({by:['campaign','event'],where:{source:'marketplace',campaign:{in:campaigns.map(row=>row.id)},event:{in:['promotion_impression','promotion_click']}},_count:true});
 return NextResponse.json({rate,targets,campaigns:campaigns.map(row=>({...row,impressions:metrics.find(m=>m.campaign===row.id&&m.event==='promotion_impression')?._count||0,clicks:metrics.find(m=>m.campaign===row.id&&m.event==='promotion_click')?._count||0})),key:process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID||process.env.RAZORPAY_KEY_ID},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Promotions are temporarily unavailable. Please retry.'},{status:503});}}
export async function POST(request:Request){if(!isSameAppOrigin(request))return NextResponse.json({error:'Invalid origin.'},{status:403});const auth=await requireUser();if('error'in auth)return auth.error;
 const rate=await consumeRateLimit({scope:'marketplace-promotion',identity:String(auth.user.id),limit:30,windowSeconds:900});if(!rate.allowed)return NextResponse.json({error:'Please retry shortly.'},{status:429});
 try{const body=mutation.parse(await request.json());let campaign;
 if(body.action==='checkout')campaign=await createPromotion(auth.user.id,body);
 else if(body.action==='verify'){if(!verifyRazorpaySignature(body.orderId,body.paymentId,body.signature))throw Error('Payment signature is invalid.');campaign=await confirmPromotion(body.orderId,body.paymentId,auth.user.id);}
 else if(body.action==='cancel')campaign=await cancelPromotion(body.id,auth.user.id);
 else if(body.action==='recover')campaign=await recoverPromotion(body.id,auth.user.id);
 else campaign=await managePromotion(body.id,auth.user.id,body.action,auth.user.id);
 return NextResponse.json({campaign});}catch(error){return NextResponse.json({error:error instanceof z.ZodError?'Check the campaign details and accept the promotion terms.':error instanceof Error?error.message:'Promotion could not be updated.'},{status:400});}}
