import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/access';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit } from '@/lib/rate-limit';
import { prisma } from '@/lib/prisma';
import { verifyCapturedRazorpayPayment,verifyRazorpaySignature } from '@/lib/razorpay';
import { confirmDistributionPayment } from '@/lib/payment-webhooks';
import { fulfillVideoDistributionOrder } from '@/lib/video-distribution-checkout';
import { VIDEO_DISTRIBUTION_PLAN,VIDEO_DISTRIBUTION_PRICE_INR } from '@/lib/distribution-services-contract';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store'};
const payment=z.object({orderId:z.string().min(1).max(100),paymentId:z.string().min(1).max(100),signature:z.string().regex(/^[a-f0-9]{64}$/i)}).strict();
export async function POST(request:Request,context:{params:Promise<{id:string}>}){
  if(!isSameAppOrigin(request))return NextResponse.json({error:'Same-origin request required.'},{status:403,headers});
  const auth=await requireUser();if('error'in auth)return auth.error;
  const rate=await consumeRateLimit({scope:'video-distribution-payment-verify',identity:String(auth.user.id),limit:12,windowSeconds:900});
  if(!rate.allowed)return NextResponse.json({error:'Too many payment verification attempts.'},{status:429,headers});
  const releaseId=Number((await context.params).id),parsed=payment.safeParse(await request.json().catch(()=>null));
  if(!Number.isSafeInteger(releaseId)||releaseId<1||releaseId>2147483647)return NextResponse.json({error:'Release not found.'},{status:404,headers});
  if(!parsed.success)return NextResponse.json({error:'Payment verification details are invalid.'},{status:400,headers});
  try{
    const order=await prisma.distributionOrder.findUnique({where:{razorpayOrderId:parsed.data.orderId}});
    if(!order||order.userId!==auth.user.id||order.plan!==VIDEO_DISTRIBUTION_PLAN||order.amount!==VIDEO_DISTRIBUTION_PRICE_INR||order.currency!=='INR')throw Error('Video payment order not found.');
    if(Number((order.quoteSnapshot as Record<string,unknown>|null)?.releaseId)!==releaseId)throw Error('Video payment is for a different release.');
    if(!verifyRazorpaySignature(parsed.data.orderId,parsed.data.paymentId,parsed.data.signature))throw Error('Invalid payment signature.');
    await verifyCapturedRazorpayPayment({orderId:parsed.data.orderId,paymentId:parsed.data.paymentId,amountMinor:order.amount*100,currency:'INR'});
    await confirmDistributionPayment({razorpayOrderId:parsed.data.orderId,paymentId:parsed.data.paymentId,userId:auth.user.id,amountMinor:order.amount*100,currency:'INR',source:'browser'});
    const requestId=await fulfillVideoDistributionOrder(parsed.data.orderId);
    return NextResponse.json({success:true,requestId},{headers});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Payment confirmation is pending. Do not pay again.'},{status:400,headers});}
}
