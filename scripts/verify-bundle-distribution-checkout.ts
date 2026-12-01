import assert from 'node:assert/strict';
import { request } from '@playwright/test';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { acceptCurrentPolicies, CURRENT_POLICY_REVISION } from '../lib/policy-agreement';
import { releaseReviewSnapshotHash } from '../lib/release-review-snapshot';
import { captureBrowserFixtureOrder, patchCheckoutFixturePayment } from './verify-submission-checkout';

export async function verifyBundleDistributionCheckout(){
 let sequence=0;
 const producer=await prisma.user.create({data:{googleId:'package-producer',email:'package-producer@example.test',name:'Package Producer',role:'PRODUCER'}});
 async function fixture(credits=0,pack=true,addon=false,gift=false,subscription=false){
  const id=++sequence,user=await prisma.user.create({data:{googleId:`bundle-release-${id}`,email:`bundle-release-${id}@example.test`,name:'Checkout Artist',referralCredits:credits,status:'ACTIVE',onboardingDone:true}});
  await acceptCurrentPolicies(user.id,CURRENT_POLICY_REVISION);
  const artist=await prisma.artistCard.create({data:{userId:user.id,artistName:'Checkout Artist',instagramUrl:'https://instagram.com/checkout_artist'}});
  const release=await prisma.release.create({data:{userId:user.id,artistProfileId:artist.id,title:'Package Fixture',artistName:artist.artistName,genre:'Pop',releaseDate:new Date('2099-01-10'),releaseType:'single',status:'DRAFT',paymentStatus:'pending'}});
  const asset=async(name:string,mime:string)=>{const row=await prisma.storedAsset.create({data:{ownerUserId:user.id,releaseId:release.id,assetType:mime==='image/jpeg'?'private_unreleased_artwork':'private_unreleased_audio',storageProvider:'local',objectKey:`bundle-fixture/${release.id}/${name}`,originalFilename:name,safeFilename:name,mimeType:mime,byteSize:100,checksum:'fixture',accessClassification:'private',uploadStatus:'ready'}});return `/api/assets/${row.id}/download?filename=${name}`;};
  const artwork=await asset('cover.jpg','image/jpeg'),audio=await asset('master.wav','audio/wav');
  const platforms=addon?['Spotify','Instagram / Facebook']:['Spotify'];
  const metadata:any={releaseTitle:release.title,artistName:artist.artistName,releaseType:'single',contentType:'Original',primaryGenre:'Pop',secondaryGenre:'Pop',genre:'Pop',language:'Hindi',releaseDate:'2099-01-10',labelName:'Fixture Label',recordLabelName:'Fixture Label',platforms,territory:'Worldwide',copyrightOwner:'Fixture Artist',publishingRights:'Fixture Artist',releaseTiming:'quick_release',paymentModel:'one_time',plan:'one_time',distributionPlan:'one_time',artworkFileKey:'artwork',uploadedArtworkUrl:artwork,legal:{ownershipConfirmation:true,noInfringement:true,collaboratorsCredited:true,platformGuidelines:true,hymnNotLiable:true,termsAccepted:true,falseMetadataAcknowledged:true,fraudWarningAccepted:true},tracks:[{trackTitle:release.title,trackNumber:1,primaryArtist:artist.artistName,artistProfileIds:[artist.id],songwriters:'Fixture Artist',composers:'Fixture Artist',producers:'Fixture Artist',version:'Instrumental',language:'Hindi',isCover:false,coverLicenseConfirmed:false,audioFileKey:'audio-0',uploadedAudioUrl:audio,duration:'180',explicitContent:false,dolbyAtmos:false}]};
  let purchaseId:number|null=null;
  if(pack){const beat=await prisma.beat.create({data:{userId:producer.id,title:`Beat ${id}`,bpm:90,genre:'Pop',mood:'Calm',keySignature:'C',priceCents:12000,status:'PUBLISHED',enabled:true}});const purchase=await prisma.beatPurchase.create({data:{userId:user.id,beatId:beat.id,releaseId:release.id,licenseType:'mp3',licenseUrl:'/licenses/fixture',licenseTermsSnapshot:{version:'fixture'},hasAccess:true}});purchaseId=purchase.id;metadata.beatSinglePackage='BEAT_SINGLE_120_V1';metadata.beatPurchaseId=purchase.id;}
  if(gift)metadata.promotionCode='FIRST_RELEASE_FREE';
  if(subscription)await prisma.subscription.create({data:{userId:user.id,plan:'yearly',status:'active',expiryDate:new Date('2099-12-31'),currentPeriodStart:new Date('2026-01-01'),currentPeriodEnd:new Date('2099-12-31'),releaseLimit:18}});
  await prisma.release.update({where:{id:release.id},data:{artworkUrl:artwork,metadata}});
  await prisma.track.create({data:{releaseId:release.id,title:release.title,trackNumber:1,primaryArtist:artist.artistName,audioUrl:audio,metadata:metadata.tracks[0]}});
  await prisma.release.update({where:{id:release.id},data:{reviewConfirmedAt:new Date(),reviewConfirmedBy:user.id,reviewMetadataHash:await releaseReviewSnapshotHash(release.id,user.id)}});
  const client=await request.newContext({baseURL:'http://127.0.0.1:55441',extraHTTPHeaders:{Cookie:`hymn_session=${jwt.sign({sub:user.id,email:user.email,name:user.name,role:'customer'},process.env.JWT_SECRET!)}`}});
  const create=async(extra={})=>{const response=await client.post('/api/distribution/payment/create-order',{data:{draftReleaseId:release.id,plan:'one_time',paymentModel:'one_time',trackCount:1,releaseType:'single',platforms,useHymnCredits:credits>0,...extra}});return {status:response.status(),body:await response.json()};};
  const submit=async(order:any,payment:any,extra={})=>{const response=await client.post('/api/distribution/payment/verify-submit',{multipart:{payload:JSON.stringify({...payment,draftReleaseId:release.id,metadata:{...metadata,plan:order.plan??'one_time',paymentModel:order.plan&&order.plan!=='one_time'?'subscription':'one_time'},...extra})}});return {status:response.status(),body:await response.json()};};
  return {user,release,purchaseId,client,create,submit};
 }
 const ok=(result:{status:number;body:any},status:number)=>assert.equal(result.status,status,JSON.stringify(result.body));
 for(const [credits,pack,addon] of [[0,false,false],[0,true,false],[50,true,false],[120,true,false],[0,true,true]] as const){
  const f=await fixture(credits,pack,addon);try{
   const order=await f.create();ok(order,200);const expected=(pack?120:99)+(addon?50:0);assert.equal(order.body.quote.subtotal,expected);assert.equal(order.body.amount,(expected-credits)*100);
   let payment:any;
   if(order.body.requiresPayment){payment=captureBrowserFixtureOrder(order.body.orderId);patchCheckoutFixturePayment(order.body.orderId,{status:'authorized'});ok(await f.submit(order.body,payment),400);patchCheckoutFixturePayment(order.body.orderId,{status:'captured',amount:order.body.amount+1});ok(await f.submit(order.body,payment),400);patchCheckoutFixturePayment(order.body.orderId,{amount:order.body.amount,currency:'USD'});ok(await f.submit(order.body,payment),400);patchCheckoutFixturePayment(order.body.orderId,{currency:'INR'});const bad={...payment,razorpay_signature:'bad'};ok(await f.submit(order.body,bad),400);if(pack&&credits===0&&!addon){const recovered=await f.create();ok(recovered,200);assert.equal(recovered.body.orderId,order.body.orderId);}}
   else payment={razorpay_order_id:order.body.orderId,razorpay_payment_id:order.body.paymentId,razorpay_signature:'credits:paid'};
   const submitted=await f.submit(order.body,payment);if(submitted.status!==201){const persisted=await prisma.distributionOrder.findUnique({where:{razorpayOrderId:order.body.orderId}});console.log('Package fixture diagnosis',{credits,pack,addon,quote:persisted?.quoteSnapshot,currentHash:await releaseReviewSnapshotHash(f.release.id,f.user.id),submitted});}ok(submitted,201);ok(await f.submit(order.body,payment),200);
   assert.equal((await prisma.release.findUniqueOrThrow({where:{id:f.release.id}})).status,'UNDER_REVIEW');assert.equal(await prisma.distributionOrder.count({where:{releaseId:f.release.id,paymentStatus:'paid'}}),1);
  }finally{await f.client.dispose();}
 }
 const revoked=await fixture();try{await prisma.beatPurchase.update({where:{id:revoked.purchaseId!},data:{hasAccess:false}});ok(await revoked.create(),409);}finally{await revoked.client.dispose();}
 const changed=await fixture();try{ok(await changed.create({trackCount:2}),409);const order=await changed.create();ok(order,200);const payment=captureBrowserFixtureOrder(order.body.orderId);await prisma.beatPurchase.update({where:{id:changed.purchaseId!},data:{hasAccess:false}});ok(await changed.submit(order.body,payment),409);assert.equal((await prisma.release.findUniqueOrThrow({where:{id:changed.release.id}})).status,'DRAFT');}finally{await changed.client.dispose();}
 const covered=await fixture(0,true,false,false,true);try{const order=await covered.create();ok(order,200);assert.equal(order.body.amount,0);assert.equal(order.body.subscriptionCovered,true);ok(await covered.submit(order.body,{razorpay_order_id:order.body.orderId,razorpay_payment_id:'subscription_fixture_package',razorpay_signature:'subscription:active'}),201);}finally{await covered.client.dispose();}
 await prisma.promotion.upsert({where:{code:'FIRST_RELEASE_FREE'},create:{code:'FIRST_RELEASE_FREE',name:'Fixture gift',product:'distribution',discountType:'fixed',discountValue:99,active:true},update:{active:true}});
 const gift=await fixture(0,true,false,true);try{const order=await gift.create({promotionCode:'FIRST_RELEASE_FREE'});ok(order,200);assert.equal(order.body.amount,0);ok(await gift.submit(order.body,{razorpay_order_id:order.body.orderId,razorpay_payment_id:'free_fixture_package',razorpay_signature:'free:first-release'}),201);}finally{await gift.client.dispose();}
 console.log('PASS real HTTP + database + payment SDK: legacy ₹99 and beat-linked ₹120, optional add-on ₹170, capture/signature checks, recovered order, partial/full credits, submission/replay, revoked licence, changed count, subscription coverage and first-release compatibility.');
}
