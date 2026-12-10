import 'server-only';
import { randomUUID } from 'node:crypto';
import { prisma } from './prisma';
import { razorpay } from './razorpay';
import { buildService,createDistributionService,serviceFingerprint } from './distribution-services';
import { object,serviceRequest,VIDEO_DISTRIBUTION_PLAN,VIDEO_DISTRIBUTION_PRICE_INR } from './distribution-services-contract';

export async function createVideoDistributionOrder(releaseId:number,userId:number,raw:unknown){
  const input=serviceRequest.parse(raw);
  if(input.action!=='ingest_video'||input.paymentOrderId)throw Error('A new video distribution request is required.');
  const built=await buildService(releaseId,userId,input),fingerprint=serviceFingerprint(input,built);
  if(!razorpay||!process.env.RAZORPAY_KEY_ID)throw Error('Video checkout is temporarily unavailable.');
  const previous=await prisma.distributionOrder.findFirst({where:{userId,plan:VIDEO_DISTRIBUTION_PLAN,quoteSnapshot:{path:['fingerprint'],equals:fingerprint}},orderBy:{id:'desc'}});
  if(previous){
    if(previous.fulfilledAt){const saved=await prisma.releaseChangeRequest.findFirst({where:{requestType:'distribution_service',requestedByUserId:userId,requestedChanges:{path:['videoPaymentOrderId'],equals:previous.id}}});if(saved)return {requiresPayment:false,requestId:saved.id};throw Error('This video payment was already used. Refresh your request history.');}
    if(!['created','paid'].includes(previous.paymentStatus))throw Error('The earlier video checkout is no longer active. Start a fresh request.');
    if(previous.paymentStatus==='paid')return {requiresPayment:false,requestId:await fulfillVideoDistributionOrder(previous.razorpayOrderId)};
    return {requiresPayment:true,orderId:previous.razorpayOrderId,amount:VIDEO_DISTRIBUTION_PRICE_INR*100,currency:'INR',key:process.env.RAZORPAY_KEY_ID,price:VIDEO_DISTRIBUTION_PRICE_INR};
  }
  const order=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`video-checkout:${userId}:${fingerprint}`}, 8117))`;
    const existing=await tx.distributionOrder.findFirst({where:{userId,plan:VIDEO_DISTRIBUTION_PLAN,quoteSnapshot:{path:['fingerprint'],equals:fingerprint}},orderBy:{id:'desc'}});
    if(existing)return existing;
    const provider=await razorpay!.orders.create({amount:VIDEO_DISTRIBUTION_PRICE_INR*100,currency:'INR',receipt:`video-${randomUUID().slice(0,26)}`,notes:{purpose:VIDEO_DISTRIBUTION_PLAN,userId:String(userId),releaseId:String(releaseId)}});
    return tx.distributionOrder.create({data:{userId,plan:VIDEO_DISTRIBUTION_PLAN,amount:VIDEO_DISTRIBUTION_PRICE_INR,currency:'INR',razorpayOrderId:provider.id,quoteSnapshot:JSON.parse(JSON.stringify({releaseId,operation:input,fingerprint,price:VIDEO_DISTRIBUTION_PRICE_INR,currency:'INR'}))}});
  },{maxWait:5000,timeout:20000});
  if(order.fulfilledAt){const saved=await prisma.releaseChangeRequest.findFirst({where:{requestType:'distribution_service',requestedByUserId:userId,requestedChanges:{path:['videoPaymentOrderId'],equals:order.id}}});if(saved)return {requiresPayment:false,requestId:saved.id};}
  if(order.paymentStatus==='paid')return {requiresPayment:false,requestId:await fulfillVideoDistributionOrder(order.razorpayOrderId)};
  return {requiresPayment:true,orderId:order.razorpayOrderId,amount:VIDEO_DISTRIBUTION_PRICE_INR*100,currency:'INR',key:process.env.RAZORPAY_KEY_ID,price:VIDEO_DISTRIBUTION_PRICE_INR};
}

export async function fulfillVideoDistributionOrder(orderId:string){
  const order=await prisma.distributionOrder.findUniqueOrThrow({where:{razorpayOrderId:orderId}}),snapshot=object(order.quoteSnapshot);
  if(order.plan!==VIDEO_DISTRIBUTION_PLAN||order.paymentStatus!=='paid'||order.amount!==VIDEO_DISTRIBUTION_PRICE_INR||order.currency!=='INR'||!order.razorpayPaymentId||Number(snapshot.price)!==VIDEO_DISTRIBUTION_PRICE_INR||snapshot.currency!=='INR')throw Error('Video distribution payment has not been verified.');
  if(order.fulfilledAt){
    const existing=await prisma.releaseChangeRequest.findFirst({where:{requestType:'distribution_service',requestedByUserId:order.userId,requestedChanges:{path:['videoPaymentOrderId'],equals:order.id}}});
    if(existing)return existing.id;
  }
  const operation=serviceRequest.parse(snapshot.operation);
  const request=await createDistributionService(Number(snapshot.releaseId),order.userId,{...operation,paymentOrderId:order.razorpayOrderId});
  return request.id;
}
