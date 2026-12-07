import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { PDFDocument, PDFDict, PDFName, PDFArray } from 'pdf-lib';
import { prisma } from '../lib/prisma';
import { agreementInputSchema, buildStudioAgreement } from '../lib/agreement-studio';

async function main(){
 assert.match(process.env.DATABASE_URL||'',/@127\.0\.0\.1:5544\d\//,'Use the isolated fixture runner only.');
 await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_documents');await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_evidence');await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_requests');
 for(const statement of (await readFile('prisma/migrations/20261207150000_agreement_studio/migration.sql','utf8')).split(';').map(s=>s.trim()).filter(Boolean))await prisma.$executeRawUnsafe(statement);
 process.env.RAZORPAY_KEY_ID='fixture_key';process.env.RAZORPAY_KEY_SECRET='fixture_secret';process.env.JWT_SECRET='agreement-fixture-secret';
 const state=globalThis as any;state.agreementDb=prisma;state.agreementSession=null;state.agreementAdmin=false;state.agreementCookies=new Map();state.agreementMail=[];state.agreementTasks=[];
 const administrator=await prisma.user.create({data:{name:'Agreement Admin',email:'agreement-admin@example.test',role:'ADMIN',status:'ACTIVE',googleId:'agreement-admin'}});state.agreementAdminId=administrator.id;
 let orderCount=0;const gatewayPayments=new Map<string,any>();
 state.agreementGateway={orders:{create:async (input:any)=>({id:`order_agreement_${++orderCount}`,...input})},payments:{fetch:async(id:string)=>gatewayPayments.get(id)}};
 const dir='.tmp/agreement-integration';await mkdir(dir,{recursive:true});
 const entries={create:'app/api/agreements/route.ts',customer:'app/api/agreements/[id]/route.ts',admin:'app/api/admin/agreements/[id]/route.ts',adminList:'app/api/admin/agreements/route.ts',pdf:'app/api/agreements/[id]/pdf/route.ts',recovery:'app/agreements/access/route.ts',server:'lib/agreement-studio-server.ts'};
 const mocks:Record<string,string>={
  'server-only':'',
  '@/lib/prisma':'export const prisma=globalThis.agreementDb;',
  '@/lib/session':'export const getSession=async()=>globalThis.agreementSession;',
  '@/lib/access':`import{NextResponse}from'next/server';export const requireAdminPermission=async()=>globalThis.agreementAdmin?{sub:globalThis.agreementAdminId}:{error:NextResponse.json({error:'Forbidden'},{status:403})};`,
  'next/headers':`export const cookies=async()=>({get:k=>globalThis.agreementCookies.has(k)?{value:globalThis.agreementCookies.get(k)}:undefined,set:(k,v)=>globalThis.agreementCookies.set(k,v)});`,
  '@/lib/rate-limit':`export const consumeRateLimit=async()=>({allowed:true});export const requestIdentity=()=> 'fixture';`,
  '@/lib/task-queue':`export const createAdminTaskOnce=async v=>{globalThis.agreementTasks.push(v)};export const resolveAdminTask=async()=>{};`,
  'razorpay':`export default class Razorpay{constructor(){return globalThis.agreementGateway;}}`,
 };
 const emailMock=`export const getEmailConfig=()=>({enabled:true,from:'HYMN <fixture@example.test>'});export const getEmailClient=()=>({emails:{send:async input=>{globalThis.agreementMail.push(input);return {data:{id:'fixture-mail'},error:null}}}});`;
 for(const [name,entry]of Object.entries(entries)){
  await build({entryPoints:[entry],outfile:`${dir}/${name}.cjs`,bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'fixture-boundaries',setup(b){b.onResolve({filter:/^(server-only|razorpay|next\/headers|@\/lib\/(prisma|session|access|rate-limit|task-queue))$/},a=>({path:a.path,namespace:'fixture'}));b.onResolve({filter:/email-client$/},()=>({path:'email-client',namespace:'fixture'}));b.onResolve({filter:/^\.\/(session|prisma|task-queue|rate-limit)$/},a=>({path:'@/lib/'+a.path.slice(2),namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({resolveDir:process.cwd(),contents:a.path==='email-client'?emailMock:mocks[a.path]}));}}]});
 }
 const route=Object.fromEntries(await Promise.all(Object.keys(entries).map(async name=>[name,await import(`../${dir}/${name}.cjs`)])));
 const fixture={template:'beat',plan:'standard',contactEmail:'guest@example.test',partyA:'Producer Example',partyB:'Artist Example',partyAEmail:'producer@example.test',partyBEmail:'artist@example.test',partyAAddress:'Producer Address, Delhi',partyBAddress:'Artist Address, Mumbai',workTitle:'Agreement Fixture',date:'2026-12-07',licence:'non-exclusive',feeINR:500,territory:'Worldwide',termMonths:36,credit:'Produced by Example',deliverables:'WAV and stems within seven days',jurisdiction:'Delhi',compositionShareA:50,masterShareA:50,source:'original',sourceDetails:'',authorizationNeeded:false,authorizationAttested:false,rightsAttested:true,adultConfirmed:true,serviceTermsAccepted:true,brief:''};
 const context=(id:string)=>({params:Promise.resolve({id})});
 const request=(body:any)=>new Request('http://fixture/api/agreements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const create=async(input:any=fixture,evidence?:Buffer)=>{const form=new FormData();form.set('input',JSON.stringify(input));if(evidence)form.set('evidence',new File([new Uint8Array(evidence)],'Source Licence.pdf',{type:'application/pdf'}));return route.create.POST(new Request('http://fixture/api/agreements',{method:'POST',body:form}));};
 const act=(id:string,body:any)=>route.customer.POST(request(body),context(id));
 const get=(id:string)=>route.customer.GET(new Request('http://fixture'),context(id));
 const admin=(id:string,body:any)=>route.admin.POST(request(body),context(id));
 const invalid=await create({...fixture,amountMinor:1});assert.equal(invalid.status,400,'Customers cannot set the price.');
 assert.equal((await create({...fixture,source:'licensed',sourceDetails:'Independent authorized loop library certificate'})).status,400,'Source evidence is mandatory.');
 const created=await create();assert.equal(created.status,201);const id=(await created.json()).id;
 const guestCookie=state.agreementCookies.get('hymn_agreement_guest');assert(guestCookie);
 const saved=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}});assert.equal(saved.amountMinor,10000);assert.equal(saved.termsVersion,'2026-12-07');assert.notEqual(saved.accessHash,guestCookie);
 state.agreementCookies.clear();assert.equal((await get(id)).status,404,'Another guest cannot read the brief.');state.agreementCookies.set('hymn_agreement_guest',guestCookie);
 assert.equal((await act(id,{action:'callback',phone:'+919876543210',preferred:'Tomorrow afternoon',timezone:'Asia/Kolkata'})).status,409,'Unpaid requests cannot ask for a callback.');
 const checkout=await (await act(id,{action:'checkout'})).json();assert.equal(checkout.amount,10000);
 const again=await (await act(id,{action:'checkout'})).json();assert.equal(again.orderId,checkout.orderId);assert.equal(orderCount,1,'Retrying checkout reuses the order.');
 const pay=async(id:string,orderId:string,amount:number)=>{const paymentId=`pay_${orderId}`;gatewayPayments.set(paymentId,{id:paymentId,order_id:orderId,amount,currency:'INR',status:'captured',amount_refunded:0});return act(id,{action:'verify',razorpay_order_id:orderId,razorpay_payment_id:paymentId,razorpay_signature:createHmac('sha256','fixture_secret').update(`${orderId}|${paymentId}`).digest('hex')});};
 assert.equal((await pay(id,checkout.orderId,1)).status,500,'Provider amount mismatch cannot unlock the document.');assert.equal((await get(id)).status,200);assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).paymentStatus,'UNPAID');
 assert.equal((await pay(id,checkout.orderId,10000)).status,200);
 assert.equal((await pay(id,checkout.orderId,10000)).status,200);assert.equal(await prisma.agreementStudioDocument.count({where:{requestId:id}}),1,'Duplicate confirmation does not issue another version.');
 const mail=state.agreementMail[0];assert.equal(state.agreementMail.length,1);assert(mail.text.includes('/agreements/access?key='));
 const key=mail.text.match(/key=([a-f0-9]{64})/)[1];
 const before=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}});
 assert.equal((await route.recovery.GET(new Request(`http://fixture/agreements/access?key=${key}`))).status,200);assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).recoveryHash,before.recoveryHash,'Mail scanners do not consume recovery links.');
 state.agreementCookies.clear();const recoveryForm=new FormData();recoveryForm.set('key',key);assert.equal((await route.recovery.POST(new Request('http://fixture/agreements/access',{method:'POST',body:recoveryForm}))).status,303);assert.equal((await get(id)).status,200);assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).recoveryHash,null);
 await prisma.agreementStudioRequest.update({where:{id},data:{mailState:'PENDING'}});await route.server.sendAgreementNotice(id);assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).recoveryHash,null,'Email reconciliation does not reactivate a consumed recovery link.');assert.equal(state.agreementMail.length,1);
 const downloaded=await route.pdf.GET(new Request('http://fixture/pdf'),context(id));assert.equal(downloaded.status,200);const pdf=await PDFDocument.load(await downloaded.arrayBuffer());assert(pdf.getPageCount()>1);
 let external=0;for(const page of pdf.getPages()){const annotations=page.node.Annots();if(annotations)for(let i=0;i<annotations.size();i++){const annotation=pdf.context.lookup(annotations.get(i),PDFDict);const action=annotation.lookup(PDFName.of('A'),PDFDict);if(action?.get(PDFName.of('S'))?.toString()==='/URI')external++;}}assert(external>=3,'PDF has clickable HYMN, contact and email links.');
 const certificate=await PDFDocument.create();certificate.addPage().drawText('Authorized source fixture');const evidence=Buffer.from(await certificate.save());
 const custom=await create({...fixture,plan:'custom',source:'licensed',sourceDetails:'Independent library licence permits commercial use; source remains non-exclusive.',brief:'Draft a detailed producer and artist agreement with a milestone payment clause.'},evidence);assert.equal(custom.status,201);const customId=(await custom.json()).id;
 const customCheckout=await(await act(customId,{action:'checkout'})).json();assert.equal(customCheckout.amount,50000);await pay(customId,customCheckout.orderId,50000);
 let customRow=(await(await get(customId)).json()).request;assert.equal(customRow.status,'QUEUED');assert.equal(customRow.documents.length,0);
 assert.equal((await route.admin.GET(new Request('http://fixture'),context(customId))).status,403);
 state.agreementAdmin=true;
 assert.equal((await act(customId,{action:'callback',phone:'+919876543210',preferred:'Weekdays 3–5 PM',timezone:'Asia/Kolkata'})).status,200);
 assert.equal((await act(customId,{action:'callback',phone:'+919876543210',preferred:'Again tomorrow',timezone:'Asia/Kolkata'})).status,409);
 customRow=(await(await get(customId)).json()).request;
 const doc=buildStudioAgreement(agreementInputSchema.parse(customRow.input));doc.clauses=doc.clauses.filter(c=>!c.title.startsWith('HYMN')&&!c.title.startsWith('Create your next'));doc.clauses.push({title:'Milestone fee',body:'Fifty percent is due on delivery of the first approved mix; the remainder is due on final handover.'});
 assert.equal((await admin(customId,{action:'save',version:customRow.version,document:doc})).status,200);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.workingDocument,undefined,'Unsent admin drafts stay private.');assert.equal(customRow.documents.length,0);
 assert.equal((await admin(customId,{action:'deliver',version:customRow.version-1,document:doc})).status,409,'Stale drafts cannot overwrite current work.');
 const delivered=await admin(customId,{action:'deliver',version:customRow.version,document:doc});assert.equal(delivered.status,200);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.documents.length,1);assert(customRow.documents[0].document.clauses.some((c:any)=>c.title==='HYMN’s role and service boundaries'),'Mandatory facilitator clause is restored.');
 assert(customRow.documents[0].document.clauses.some((c:any)=>c.title==='Create your next agreement with HYMN'),'Mandatory promotion and contact clause is restored.');
 const response=await route.pdf.GET(new Request('http://fixture/pdf'),context(customId));const bundled=await PDFDocument.load(await response.arrayBuffer());assert(bundled.getPages().some(page=>{const a=page.node.Annots();if(!a)return false;for(let i=0;i<a.size();i++){const action=bundled.context.lookup(a.get(i),PDFDict).lookup(PDFName.of('A'),PDFDict);if(action?.get(PDFName.of('D')) instanceof PDFArray)return true;}return false;}),'Rights evidence is linked inside the PDF.');
 const concurrent=await Promise.all([act(customId,{action:'revision',version:customRow.version,note:'Please change the milestone to a sixty percent advance.'}),act(customId,{action:'revision',version:customRow.version,note:'Another simultaneous attempt to use the included revision.'})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.revisionUsed,1);
 assert.equal((await admin(customId,{action:'deliver',version:customRow.version,document:doc})).status,200);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.deliveryVersion,2);assert.equal((await act(customId,{action:'revision',version:customRow.version,note:'Please make another change beyond the included revision.'})).status,409);
 const paymentId=`pay_${customCheckout.orderId}`;gatewayPayments.get(paymentId).amount_refunded=100;await route.server.processAgreementWebhook({event:'refund.processed',payload:{refund:{entity:{payment_id:paymentId}}}});assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:customId}})).status,'PAYMENT_REVIEW','A partial refund is shown as review, not a full refund.');await route.server.processAgreementWebhook({event:'payment.captured',payload:{payment:{entity:{id:paymentId,order_id:customCheckout.orderId}}}});assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:customId}})).paymentStatus,'REVIEW','An old captured webhook cannot restore access after a payment issue.');gatewayPayments.get(paymentId).amount_refunded=50000;await route.server.processAgreementWebhook({event:'refund.processed',payload:{refund:{entity:{payment_id:paymentId}}}});assert.equal((await route.pdf.GET(new Request('http://fixture/pdf'),context(customId))).status,404,'Reversed payments cannot download documents.');
 const owner=await prisma.user.create({data:{name:'Agreement Owner',email:'guest@example.test',status:'ACTIVE',googleId:'agreement-owner'}});state.agreementSession={sub:owner.id,email:owner.email,name:owner.name,role:'customer'};assert.equal((await act(id,{action:'claim'})).status,200);state.agreementSession=null;assert.equal((await get(id)).status,404,'After account backup, a guest cookie no longer grants access.');state.agreementSession={sub:owner.id,email:owner.email,name:owner.name,role:'customer'};state.agreementCookies.clear();assert.equal((await get(id)).status,200,'The account owner can access the backup without a guest cookie.');
 console.log('PASS agreement migration, guest isolation/recovery, exact captured prices, idempotency, private admin drafts, mandatory HYMN clauses, PDF links/evidence, callbacks, concurrent single revision, version history and refund access. No live payments or email.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
