import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { build } from 'esbuild';
import { createHmac } from 'node:crypto';
import { receiveRazorpayEvent, processRazorpayEvent } from '../lib/payment-webhooks';
import { verifyRazorpayWebhookSignature } from '../lib/razorpay';
import { request as playwrightRequest } from '@playwright/test';
import { prisma } from '../lib/prisma';
import { startCheckoutMock, captureBrowserFixtureOrder } from './verify-submission-checkout';
import { buildCheckoutQuote } from '../lib/checkout';
import { createStudioOrder, approveStudioDelivery } from '../lib/studio-services';
import { verifyBundleDistributionCheckout } from './verify-bundle-distribution-checkout';
import { fundedBeatCartQuote } from '../lib/commerce-offers';

async function main(){
 assert.match(process.env.DATABASE_URL||'',/^postgresql:\/\/fixture:fixture@127\.0\.0\.1:55439\//);
 const storage=new AsyncLocalStorage();(globalThis as any).bundleSession=storage;
 mkdirSync('.cache/bundle-commerce-http',{recursive:true});
 const routes={create:'app/api/distribution/payment/create-order/route.ts',submit:'app/api/distribution/payment/verify-submit/route.ts',save:'app/api/distribution/save-draft/route.ts',review:'app/api/distribution/review-confirm/route.ts',status:'app/api/distribution/payment/status/route.ts',drafts:'app/api/distribution/drafts/route.ts',patch:'app/api/distribution/drafts/[id]/route.ts',beat:'app/api/beat-purchases/[id]/start-release/route.ts',checkoutCreate:'app/api/checkout/create-order/route.ts',checkoutVerify:'app/api/checkout/verify-payment/route.ts'};
 await build({stdin:{contents:Object.entries(routes).map(([name,file])=>`export * as ${name} from './${file}';`).join('\n'),loader:'ts',resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',packages:'external',outfile:'.cache/bundle-commerce-http/routes.cjs',plugins:[{name:'request-context-only',setup(b){
  b.onResolve({filter:/^@\/lib\/session$/},a=>({path:a.path,namespace:'fixture'}));
  b.onResolve({filter:/^next\/server$/},a=>({path:a.path,namespace:'fixture'}));
  b.onResolve({filter:/^next\/cache$/},a=>({path:a.path,namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='next/server'?`export * from ${JSON.stringify(path.resolve('node_modules/next/server.js').replaceAll('\\','/'))};export const after=()=>{};`:a.path==='next/cache'?`export const revalidatePath=()=>{};export const revalidateTag=()=>{};export const unstable_cache=fn=>fn;`:`export * from ${JSON.stringify(path.resolve('lib/session.ts').replaceAll('\\','/'))};export async function getSession(){return globalThis.bundleSession.getStore()||null;}`,loader:'ts',resolveDir:process.cwd()}));
 }}]});
 const handlers=await import('../.cache/bundle-commerce-http/routes.cjs');
 const server=createServer(async(req,res)=>{
  try{
   const cookie=(req.headers.cookie||'').match(/hymn_session=([^;]+)/)?.[1];let session=null;try{if(cookie)session=jwt.verify(cookie,process.env.JWT_SECRET!);}catch{}
   const url=new URL(req.url||'/','http://127.0.0.1:55441');
   const map:Record<string,string>={'/api/distribution/payment/create-order':'create','/api/distribution/payment/verify-submit':'submit','/api/distribution/save-draft':'save','/api/distribution/review-confirm':'review','/api/distribution/payment/status':'status','/api/distribution/drafts':'drafts','/api/checkout/create-order':'checkoutCreate','/api/checkout/verify-payment':'checkoutVerify'};
   const draft=url.pathname.match(/^\/api\/distribution\/drafts\/(\d+)$/),beat=url.pathname.match(/^\/api\/beat-purchases\/(\d+)\/start-release$/);
   const name=map[url.pathname]||(draft?'patch':beat?'beat':null);if(!name){res.writeHead(404).end('Unknown fixture route');return;}
   const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
   const body=Buffer.concat(chunks);const request=new Request(url,{method:req.method,headers:req.headers as HeadersInit,...(body.length?{body}:{} )});
   const response:Response=await storage.run(session,()=>handlers[name][req.method!](request,{params:Promise.resolve({id:draft?.[1]||beat?.[1]})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){console.error(error);res.writeHead(500).end(JSON.stringify({error:String(error)}));}
 });
 const mock=await startCheckoutMock();await new Promise<void>(resolve=>server.listen(55441,'127.0.0.1',resolve));
 try{
  await verifyBundleDistributionCheckout();
  const producer=await prisma.user.create({data:{googleId:'bulk-producer',email:'bulk-producer@example.test',name:'Bulk Producer',role:'PRODUCER'}});
  const buyer=await prisma.user.create({data:{googleId:'bulk-buyer',email:'bulk-buyer@example.test',name:'Bulk Buyer',referralCredits:500}});
  const beats=await Promise.all(Array.from({length:10},(_,i)=>prisma.beat.create({data:{userId:producer.id,title:`Bulk ${i}`,bpm:90,genre:'Pop',mood:'Calm',keySignature:'C',priceCents:12000,mp3PriceCents:12000,generalPriceCents:24000,exclusivePriceCents:100000,enabled:true,status:'PUBLISHED',sampleDeclaration:'NO_UNCONTROLLED_SAMPLES'}})));
  const licensed=await prisma.beatPurchase.create({data:{userId:buyer.id,beatId:beats[0].id,licenseType:'mp3',licenseUrl:'/licenses/fixture-owned',licenseTermsSnapshot:{version:'fixture'},hasAccess:true}});
  const ownClient=await playwrightRequest.newContext({baseURL:'http://127.0.0.1:55441',extraHTTPHeaders:{Cookie:`hymn_session=${jwt.sign({sub:buyer.id,email:buyer.email,name:buyer.name,role:'customer'},process.env.JWT_SECRET!)}`}});
  try{
    const starts=await Promise.all([1,2].map(()=>ownClient.post(`/api/beat-purchases/${licensed.id}/start-release`,{data:{package:'BEAT_SINGLE_120_V1',returnTo:'bundles'}})));
    const first=await starts[0].json(),second=await starts[1].json();assert.ok([200,201].includes(starts[0].status()),JSON.stringify(first));assert.equal(first.releaseId,second.releaseId);assert.match(first.href,/^\/bundles\?resume=/);
    assert.equal(((await prisma.release.findUniqueOrThrow({where:{id:first.releaseId}})).metadata as any)?.beatSinglePackage,'BEAT_SINGLE_120_V1');
    const autosave=await ownClient.patch(`/api/distribution/drafts/${first.releaseId}`,{data:{metadata:{beatSinglePackage:null,beatPurchaseId:999}}});assert.equal(autosave.status(),200,await autosave.text());
    const saved=await prisma.release.findUniqueOrThrow({where:{id:first.releaseId}});assert.equal((saved.metadata as any).beatSinglePackage,'BEAT_SINGLE_120_V1');assert.equal((saved.metadata as any).beatPurchaseId,licensed.id);
    assert.equal((await ownClient.post(`/api/beat-purchases/${licensed.id}/start-release`,{data:{package:'INVALID'}})).status(),400);
    assert.equal((await ownClient.post('/api/beat-purchases/not-an-id/start-release',{data:{}})).status(),404); // Fixture router rejects unknown records before a handler runs.
  }finally{await ownClient.dispose();}
  for(const count of [2,3,4,5,9,10]){
   const items=beats.slice(0,count).map(beat=>({type:'beat' as const,beatId:beat.id,licenseType:'mp3' as const}));
   const quote=await buildCheckoutQuote(buyer.id,{items,useReferralCredits:false});
   assert.equal(quote.finalAmount,fundedBeatCartQuote(items.map(()=>12000)).payableMinor/100);
   if(count>=3){const coded=await buildCheckoutQuote(buyer.id,{items,useReferralCredits:false,couponCode:'HYMN3'});assert.equal(coded.finalAmount,quote.finalAmount);assert.equal(coded.couponCode,null);}
  }
  await assert.rejects(buildCheckoutQuote(producer.id,{items:beats.slice(0,3).map(beat=>({type:'beat',beatId:beat.id,licenseType:'mp3'})),useReferralCredits:false}),/own beats/);
  await assert.rejects(buildCheckoutQuote(buyer.id,{items:[{type:'beat',beatId:beats[0].id,licenseType:'mp3'}],couponCode:'HYMN3',useReferralCredits:false}),/at least 3/);
  await assert.rejects(buildCheckoutQuote(buyer.id,{items:[{type:'beat',beatId:beats[0].id,licenseType:'mp3'},{type:'beat',beatId:beats[0].id,licenseType:'wav'}],useReferralCredits:false}),/one licence/);
  const quote=await buildCheckoutQuote(buyer.id,{items:beats.slice(0,3).map(beat=>({type:'beat',beatId:beat.id,licenseType:'mp3'})),useReferralCredits:true});
  assert.equal(quote.finalAmount,310);assert.equal(quote.referralCreditsApplied,32);
  const checkoutClient=await playwrightRequest.newContext({baseURL:'http://127.0.0.1:55441',extraHTTPHeaders:{Cookie:`hymn_session=${jwt.sign({sub:buyer.id,email:buyer.email,name:buyer.name,role:'customer'},process.env.JWT_SECRET!)}`}});
  let paidOrderId=0;
  try{
    const started=await checkoutClient.post('/api/checkout/create-order',{data:{items:beats.slice(0,3).map(beat=>({type:'beat',beatId:beat.id,licenseType:'mp3'})),useReferralCredits:true,buyerDetails:{legalName:'Bulk Buyer',artistName:'Bulk Artist',phone:'+919876543210',acceptedTerms:true}}});
    const invoice=await started.json();assert.equal(started.status(),200,JSON.stringify(invoice));assert.equal(invoice.amount,31000);assert.equal(invoice.quote.referralCreditsApplied,32);
    const payment=captureBrowserFixtureOrder(invoice.orderId);
    const verified=await checkoutClient.post('/api/checkout/verify-payment',{data:payment});const confirmation=await verified.json();assert.equal(verified.status(),200,JSON.stringify(confirmation));paidOrderId=confirmation.order.id;
    const replay=await checkoutClient.post('/api/checkout/verify-payment',{data:payment});assert.equal(replay.status(),200,await replay.text());
  }finally{await checkoutClient.dispose();}
  const sales=await prisma.beatSale.findMany({where:{orderId:paidOrderId}});assert.equal(sales.length,3);
  for(const sale of sales){assert.equal(Number(sale.producerEarningAmount),84);assert.ok(Number(sale.hymnCommissionAmount)>0);}
  assert.equal(sales.reduce((sum,sale)=>sum+Math.round(Number(sale.hymnCommissionAmount)*100),0),5800);
  assert.equal(await prisma.walletTransaction.count({where:{referenceType:'beat_sale',userId:producer.id}}),3);
  assert.equal(Number((await prisma.user.findUniqueOrThrow({where:{id:buyer.id}})).referralCredits),468);
  assert.equal(await prisma.creditLedgerEntry.count({where:{userId:buyer.id,type:'CREDIT_REDEMPTION'}}),1);
  const engineerUser=await prisma.user.create({data:{googleId:'bulk-engineer',email:'bulk-engineer@example.test',name:'Bulk Engineer'}});
  const party=await prisma.contributorParty.create({data:{publicId:'HYM_BULK_ENGINEER',professionalName:'Bulk Engineer',displayName:'Bulk Engineer',claimedByUserId:engineerUser.id,createdByUserId:engineerUser.id,identityState:'CLAIMED'}});
  const engineer=await prisma.engineerProfile.create({data:{contributorPartyId:party.id,slug:'bulk-engineer',professionalName:'Bulk Engineer',availability:'AVAILABLE',sellerState:'ACTIVE',maxActiveOrders:30}});
  const listing=await prisma.studioServiceListing.create({data:{engineerProfileId:engineer.id,title:'Bulk Mix',description:'Mix all tracks',standardPrice:1000,beatCustomerPrice:800,includedRevisions:2,additionalRevisionPrice:200,turnaroundDays:2,sourceRequirements:{required:['Stems']},deliverables:['WAV']}});
  for(const count of [1,2,3,5,10,20]){
   const key=`bulk-studio-${count}`,input={customerId:buyer.id,listingPublicId:listing.publicId,projectTitle:`${count} songs`,trackCount:count,idempotencyKey:key,termsAccepted:true};
   const order=await createStudioOrder(input);const replay=await createStudioOrder(input);assert.equal(order.id,replay.id);
   assert.equal(order.includedRevisions,count*2);assert.equal(order.turnaroundDays,count*2);
   await assert.rejects(createStudioOrder({...input,trackCount:count===20?19:count+1}),/different project scope/);
   if(count===3){assert.equal(Number(order.finalPrice),2910);await prisma.studioServiceOrder.update({where:{id:order.id},data:{status:'DELIVERED',paymentStatus:'HELD',currentDeliveryVersion:1}});await prisma.studioPayment.create({data:{orderId:order.id,purpose:'INITIAL_ORDER',amount:order.finalPrice,status:'CAPTURED',razorpayOrderId:'order_bulk_studio',razorpayPaymentId:'pay_bulk_studio',idempotencyKey:'bulk-studio-payment'}});await prisma.studioDelivery.create({data:{orderId:order.id,version:1}});await approveStudioDelivery({orderPublicId:order.publicId,customerId:buyer.id,idempotencyKey:'bulk-client-approve'});await approveStudioDelivery({orderPublicId:order.publicId,customerId:engineerUser.id,idempotencyKey:'bulk-engineer-approve'});await approveStudioDelivery({orderPublicId:order.publicId,customerId:engineerUser.id,idempotencyKey:'bulk-engineer-replay'});const earning=await prisma.studioEarning.findUniqueOrThrow({where:{orderId:order.id}});assert.equal(Number(earning.netAmount),2400);assert.equal(Number(earning.commissionAmount),510);assert.equal(await prisma.walletTransaction.count({where:{referenceType:'studio_order',referenceId:String(order.id)}}),1);}
  }
  const beatCustomer=await createStudioOrder({customerId:buyer.id,listingPublicId:listing.publicId,projectTitle:'Existing beat offer',trackCount:1,beatPurchaseId:licensed.id,expectedAmountMinor:80000,idempotencyKey:'beat-customer-offer',termsAccepted:true});assert.equal(Number(beatCustomer.finalPrice),800);
  await assert.rejects(createStudioOrder({customerId:buyer.id,listingPublicId:listing.publicId,projectTitle:'Stale price',trackCount:3,expectedAmountMinor:1,idempotencyKey:'stale-price',termsAccepted:true}),/price changed/);
  await assert.rejects(createStudioOrder({customerId:buyer.id,listingPublicId:listing.publicId,projectTitle:'Do not stack',trackCount:3,beatPurchaseId:licensed.id,idempotencyKey:'no-stacking',termsAccepted:true}),/does not stack/);
  await assert.rejects(createStudioOrder({customerId:buyer.id,listingPublicId:listing.publicId,projectTitle:'Bad',trackCount:21,idempotencyKey:'invalid-count',termsAccepted:true}),/1 and 20/);
  const paid=await prisma.checkoutOrder.findUniqueOrThrow({where:{id:paidOrderId}});
  for(const part of [1,2]){
    const payload={id:`evt-bulk-refund-${part}`,event:'refund.processed',payload:{refund:{entity:{id:`rfnd-bulk-${part}`,order_id:paid.razorpayOrderId,payment_id:paid.razorpayPaymentId!,amount:15500,currency:'INR',status:'processed'}}}};
    const raw=Buffer.from(JSON.stringify(payload)),signature=createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex');assert.ok(verifyRazorpayWebhookSignature(raw,signature));
    const event=await receiveRazorpayEvent(raw,payload);await processRazorpayEvent(event.id);await processRazorpayEvent(event.id);
    const state=await prisma.checkoutOrder.findUniqueOrThrow({where:{id:paidOrderId}});assert.equal(state.paymentStatus,part===1?'partial_refund_review':'refunded');
    assert.equal(Number((await prisma.user.findUniqueOrThrow({where:{id:buyer.id}})).referralCredits),part===1?468:500);
  }
  assert.equal(await prisma.creditLedgerEntry.count({where:{userId:buyer.id,type:'BULK_CHECKOUT_CREDIT_REFUND'}}),1);
  assert.equal(await prisma.beatPurchase.count({where:{paymentId:paid.razorpayPaymentId,hasAccess:true}}),0);
  assert.equal(Number((await prisma.artistPayoutBalance.findUniqueOrThrow({where:{userId:producer.id}})).availableBalance),0);
  console.log('PASS real database: bulk tiers/coupons, duplicate licences, credit-capped cash-funded bulk checkout, payout preservation, idempotent fulfilment, Studio scope retries and exact single settlement, signed partial/full refund replay, access revocation and one-time credit restoration.');
 }finally{await mock.stop();await new Promise<void>(resolve=>server.close(()=>resolve()));await prisma.$disconnect();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
