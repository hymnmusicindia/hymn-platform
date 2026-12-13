import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { PDFDocument, PDFDict, PDFName, PDFArray } from 'pdf-lib';
import { prisma } from '../lib/prisma';
import { agreementInputSchema, buildStudioAgreement } from '../lib/agreement-studio';
import { studioAgreementPdf } from '../lib/agreement-studio-pdf';
import { defaultAgreementFields } from '../lib/agreement-fields';
import { getLibraryAgreements } from '../lib/user-library';

async function main(){
 assert.match(process.env.DATABASE_URL||'',/@127\.0\.0\.1:5544\d\//,'Use the isolated fixture runner only.');
 await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS agreement_studio_signatures');
 await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_documents');await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_evidence');await prisma.$executeRawUnsafe('DROP TABLE agreement_studio_requests');
 for(const statement of (await readFile('prisma/migrations/20261207150000_agreement_studio/migration.sql','utf8')).split(';').map(s=>s.trim()).filter(Boolean))await prisma.$executeRawUnsafe(statement);
 for(const statement of (await readFile('prisma/migrations/20261207180000_agreement_signatures/migration.sql','utf8')).split(';').map(s=>s.trim()).filter(Boolean))await prisma.$executeRawUnsafe(statement);
 await prisma.$executeRawUnsafe(await readFile('prisma/migrations/20261213000000_agreement_optional_clauses/migration.sql','utf8'));
 process.env.RAZORPAY_KEY_ID='fixture_key';process.env.RAZORPAY_KEY_SECRET='fixture_secret';process.env.JWT_SECRET='agreement-fixture-secret';
 const state=globalThis as any;state.agreementDb=prisma;state.agreementSession=null;state.agreementAdmin=false;state.agreementCookies=new Map();state.agreementMail=[];state.agreementTasks=[];
 const administrator=await prisma.user.create({data:{name:'Agreement Admin',email:'agreement-admin@example.test',role:'ADMIN',status:'ACTIVE',googleId:'agreement-admin'}});state.agreementAdminId=administrator.id;
 let orderCount=0;const gatewayPayments=new Map<string,any>();
 state.agreementGateway={orders:{create:async (input:any)=>({id:`order_agreement_${++orderCount}`,...input})},payments:{fetch:async(id:string)=>gatewayPayments.get(id)}};
 const dir='.tmp/agreement-integration';await mkdir(dir,{recursive:true});
 const entries={create:'app/api/agreements/route.ts',customer:'app/api/agreements/[id]/route.ts',admin:'app/api/admin/agreements/[id]/route.ts',adminList:'app/api/admin/agreements/route.ts',pdf:'app/api/agreements/[id]/pdf/route.ts',recovery:'app/agreements/access/route.ts',server:'lib/agreement-studio-server.ts',signatureInvites:'app/api/agreements/[id]/signatures/route.ts',signing:'app/api/agreements/sign/[token]/route.ts',signingPdf:'app/api/agreements/sign/[token]/pdf/route.ts'};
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
 const combined=await create({...fixture,additionalClauses:['splits','production','session'],specialTerms:{royalty:{percent:5,basis:'NET_RECEIPTS',startsAtStreams:0,accounting:'QUARTERLY',recoupmentCapINR:0}}});assert.equal(combined.status,201);const combinedId=(await combined.json()).id;const combinedRow=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:combinedId}});assert.equal(combinedRow.amountMinor,30000,'Base INR 100 plus four INR 50 options is computed by the server.');assert.equal((combinedRow.workingDocument as any).clauses.filter((c:any)=>c.title==='Composition and new master splits').length,1);
 assert.equal((await create({...fixture,additionalClauses:['splits','splits']})).status,400,'Duplicate clauses cannot be charged twice.');
 const aiInput={...fixture,source:'ai',aiTool:'Suno',aiPlan:'Commercial plan applicable to this recording',aiGeneratedAt:'2026-12-01',aiEvidenceUrl:'https://example.test/receipt.pdf',aiTermsUrl:'https://suno.com/terms',aiAcknowledged:true,additionalClauses:['splits']};
 assert.equal((await create({...aiInput,aiEvidenceUrl:''})).status,400,'AI source requires a receipt PDF or evidence hyperlink.');assert.equal((await create({...aiInput,aiAcknowledged:false})).status,400);assert.equal((await create({...aiInput,aiEvidenceUrl:'javascript:alert(1)'})).status,400);
 const aiCreated=await create(aiInput);assert.equal(aiCreated.status,201);const aiId=(await aiCreated.json()).id;const aiRow=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:aiId}});assert.equal(aiRow.amountMinor,15000);assert.match(JSON.stringify(aiRow.workingDocument),/does not guarantee copyright|does not itself prove/);assert.match(JSON.stringify(aiRow.workingDocument),/https:\/\/example.test\/receipt.pdf/);
 const longEvidenceUrl='https://example.test/receipt.pdf?reference='+('evidence'.repeat(40));const aiPdf=await PDFDocument.load(await studioAgreementPdf({id:aiId,number:1,document:buildStudioAgreement({...aiInput,aiEvidenceUrl:longEvidenceUrl} as any),evidence:[]}));assert(aiPdf.getPages().some(page=>{const annotations=page.node.Annots();if(!annotations)return false;for(let i=0;i<annotations.size();i++){const action=aiPdf.context.lookup(annotations.get(i),PDFDict).lookup(PDFName.of('A'),PDFDict);if((action?.get(PDFName.of('URI')) as any)?.decodeText?.()===longEvidenceUrl)return true;}return false;}),'AI evidence hyperlinks retain the complete destination even when a long URL wraps across PDF lines.');
 assert.equal((await create({...fixture,source:'licensed',sourceDetails:'Independent authorized loop library certificate'})).status,400,'Source evidence is mandatory.');
 const created=await create();assert.equal(created.status,201);const id=(await created.json()).id;
 const guestCookie=state.agreementCookies.get('hymn_agreement_guest');assert(guestCookie);
 const saved=await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}});assert.equal(saved.amountMinor,10000);assert.equal(saved.termsVersion,'2026-12-13');assert.notEqual(saved.accessHash,guestCookie);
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
 assert.equal(customRow.documents[0].document.footer.title,'Create your next agreement with HYMN','Mandatory promotional footer is restored without numbering it as a clause.');
 const response=await route.pdf.GET(new Request('http://fixture/pdf'),context(customId));const bundled=await PDFDocument.load(await response.arrayBuffer());assert(bundled.getPages().some(page=>{const a=page.node.Annots();if(!a)return false;for(let i=0;i<a.size();i++){const action=bundled.context.lookup(a.get(i),PDFDict).lookup(PDFName.of('A'),PDFDict);if(action?.get(PDFName.of('D')) instanceof PDFArray)return true;}return false;}),'Rights evidence is linked inside the PDF.');
 const library=(await(await route.create.GET()).json()).requests;const stored=library.find((item:any)=>item.id===customId);assert(stored);assert.equal(stored.documents.length,1);assert.equal(stored.evidence.length,1);assert.equal(stored.evidence[0].filename,'Source Licence.pdf');assert.equal(stored.evidence[0].bytes,undefined,'Library lists metadata, never private file bytes.');
 const libraryCookies=new Map(state.agreementCookies);state.agreementCookies.clear();assert.equal((await(await route.create.GET()).json()).requests.length,0,'A different guest cannot enumerate stored agreement files.');state.agreementCookies=libraryCookies;
 const concurrent=await Promise.all([act(customId,{action:'revision',version:customRow.version,note:'Please change the milestone to a sixty percent advance.'}),act(customId,{action:'revision',version:customRow.version,note:'Another simultaneous attempt to use the included revision.'})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.revisionUsed,1);
 assert.equal((await admin(customId,{action:'deliver',version:customRow.version,document:doc})).status,200);
 customRow=(await(await get(customId)).json()).request;assert.equal(customRow.deliveryVersion,2);assert.equal((await act(customId,{action:'revision',version:customRow.version,note:'Please make another change beyond the included revision.'})).status,409);
 const paymentId=`pay_${customCheckout.orderId}`;gatewayPayments.get(paymentId).amount_refunded=100;await route.server.processAgreementWebhook({event:'refund.processed',payload:{refund:{entity:{payment_id:paymentId}}}});assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:customId}})).status,'PAYMENT_REVIEW','A partial refund is shown as review, not a full refund.');await route.server.processAgreementWebhook({event:'payment.captured',payload:{payment:{entity:{id:paymentId,order_id:customCheckout.orderId}}}});assert.equal((await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id:customId}})).paymentStatus,'REVIEW','An old captured webhook cannot restore access after a payment issue.');gatewayPayments.get(paymentId).amount_refunded=50000;await route.server.processAgreementWebhook({event:'refund.processed',payload:{refund:{entity:{payment_id:paymentId}}}});assert.equal((await route.pdf.GET(new Request('http://fixture/pdf'),context(customId))).status,404,'Reversed payments cannot download documents.');
 const owner=await prisma.user.create({data:{name:'Agreement Owner',email:'guest@example.test',status:'ACTIVE',googleId:'agreement-owner'}});state.agreementSession={sub:owner.id,email:owner.email,name:owner.name,role:'customer'};assert.equal((await act(id,{action:'claim'})).status,200);state.agreementSession=null;assert.equal((await get(id)).status,404,'After account backup, a guest cookie no longer grants access.');state.agreementSession={sub:owner.id,email:owner.email,name:owner.name,role:'customer'};state.agreementCookies.clear();assert.equal((await get(id)).status,200,'The account owner can access the backup without a guest cookie.');
 const minimal=await create({plan:'custom',template:'custom',contactEmail:owner.email,adultConfirmed:true,serviceTermsAccepted:true});assert.equal(minimal.status,201,'Custom checkout does not require a template, parties, rights attestation or brief.');const minimalId=(await minimal.json()).id;
 const minimalCheckout=await(await act(minimalId,{action:'checkout'})).json();assert.equal(minimalCheckout.amount,50000);await pay(minimalId,minimalCheckout.orderId,50000);
 let minimalRow=(await(await get(minimalId)).json()).request;assert.equal(minimalRow.status,'AWAITING_BRIEF');assert.equal(minimalRow.input.rightsAttested,false,'Custom payment must not fabricate a source-rights declaration.');
 const workspace=await prisma.teamWorkspace.create({data:{name:'Agreement Callback Fixture'}});const teamRole=await prisma.teamRole.create({data:{workspaceId:workspace.id,name:'Owner',owner:true}});await prisma.teamMember.create({data:{workspaceId:workspace.id,userId:administrator.id,roleId:teamRole.id}});
 assert.equal((await act(minimalId,{action:'callback',phone:'+919876543210',preferred:'Weekdays, 3–5 PM',timezone:'Asia/Kolkata'})).status,200,'Paid custom customers can request a callback before submitting a brief.');
 assert.equal((await prisma.user.findUniqueOrThrow({where:{id:owner.id}})).mobile,'+919876543210');assert.equal((await prisma.teamClient.findUniqueOrThrow({where:{userId:owner.id}})).phone,'+919876543210','Phone is saved to the customer profile card.');
 minimalRow=(await(await get(minimalId)).json()).request;assert.equal(minimalRow.savedPhone,'+919876543210');
 assert.equal((await act(minimalId,{action:'brief',version:minimalRow.version,workTitle:'Custom artist management agreement',brief:'I need a completely bespoke artist management agreement, with a fixed term and clear commission exceptions.'})).status,200);
 minimalRow=(await(await get(minimalId)).json()).request;assert.equal(minimalRow.status,'QUEUED');assert.match(minimalRow.input.brief,/completely bespoke/);
 assert.equal((await admin(minimalId,{action:'deliver',version:minimalRow.version,document:buildStudioAgreement(agreementInputSchema.parse(minimalRow.input))})).status,400,'Unfinished drafting notes cannot be sent as a completed custom agreement.');
 if(process.argv.includes('--signatures')){
  const signContext=(token:string)=>({params:Promise.resolve({token})});
  const privateInvites=()=>state.agreementMail.filter((mail:any)=>mail.subject==='Your private agreement signing link | HYMN');
  const cloudRows=await getLibraryAgreements(owner.id);assert(cloudRows.some(row=>row.id===id),'A paid account agreement automatically appears in HYMN Cloud.');assert(cloudRows.every(row=>row.downloadUrl.startsWith(`/api/agreements/${row.id}/pdf?version=`)));assert.equal((await getLibraryAgreements(owner.id+100000)).length,0,'Another account cannot enumerate these private agreements.');
  const fieldLayout=defaultAgreementFields();fieldLayout.push({...fieldLayout[1],id:'artist-note',party:'B',type:'text',fillable:true,placement:'content'});fieldLayout[0]={...fieldLayout[0],clause:'Parties, work and effective date',x:.1,y:.12};
  // Use a real document heading so placement is bound to this exact version.
  const layoutDocument=await prisma.agreementStudioDocument.findFirstOrThrow({where:{requestId:id},orderBy:{number:'desc'}});
  fieldLayout[0].clause=(layoutDocument.document as any).clauses[0].title;
  const layoutVersion=(await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).version;
  const patchLayout=(fields:unknown,version=layoutVersion)=>route.signatureInvites.PATCH(request({fields,version}),context(id));
  const missingParty=await patchLayout(fieldLayout.filter(field=>field.party!=='B'));assert.equal(missingParty.status,400);
  const badAnchor=await patchLayout(fieldLayout.map(field=>({...field,clause:'Nonexistent clause'})));assert.equal(badAnchor.status,400);
  assert.equal((await patchLayout(fieldLayout)).status,200,'Purchaser can save independent field positions before invitations.');
  assert.equal((await patchLayout(fieldLayout)).status,409,'A stale field-layout version cannot overwrite newer work.');
  assert.deepEqual((await prisma.agreementStudioDocument.findUniqueOrThrow({where:{id:layoutDocument.id}})).document,( {...(layoutDocument.document as object),fields:fieldLayout}));
  const inviteResponse=await route.signatureInvites.POST(request({parties:['A','B'],version:(await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).version,sendConfirmed:true}),context(id));assert.equal(inviteResponse.status,200);
  const lockedVersion=(await prisma.agreementStudioRequest.findUniqueOrThrow({where:{id}})).version;assert.equal((await patchLayout(fieldLayout,lockedVersion)).status,409,'Invitations freeze field positions before either party signs.');
  const invites=privateInvites();assert.equal(invites.length,2);assert.deepEqual(invites.map((m:any)=>m.to).sort(),['artist@example.test','producer@example.test']);
  const tokenA=invites.find((m:any)=>m.to==='producer@example.test').text.match(/agreements\/sign\/([a-f0-9]{64})/)[1],tokenB=invites.find((m:any)=>m.to==='artist@example.test').text.match(/agreements\/sign\/([a-f0-9]{64})/)[1];
  const producerAccount=await prisma.user.create({data:{name:'Producer Signer',email:'producer@example.test',status:'ACTIVE',googleId:'producer-signature'}}),artistAccount=await prisma.user.create({data:{name:'Artist Signer',email:'artist@example.test',status:'ACTIVE',googleId:'artist-signature'}});
  const login=(user:typeof owner|null)=>{state.agreementSession=user?{sub:user.id,email:user.email,name:user.name,role:'customer'}:null};
  login(artistAccount);assert.equal((await patchLayout(fieldLayout,lockedVersion)).status,404,'The invited second party cannot move, add or remove owner fields.');login(owner);
  const getSign=(token:string)=>route.signing.GET(new Request('http://fixture'),signContext(token));
  const sign=(token:string,body:any)=>route.signing.POST(request(body),signContext(token));
  assert.equal((await getSign('f'.repeat(64))).status,404,'An unknown signing capability grants no access.');
  login(null);assert.equal((await getSign(tokenA)).status,401,'Signup/login is required even with a valid signing link.');login(owner);assert.equal((await getSign(tokenA)).status,403,'The wrong registered account cannot use another party’s invite.');login(producerAccount);
  const view=(await(await getSign(tokenA)).json());assert.equal(view.invitation.signedAt,null);assert.equal((await prisma.agreementStudioSignature.findMany({where:{requestId:id,signedAt:{not:null}}})).length,0,'Reading an invitation does not sign.');
  assert(!JSON.stringify(view).includes('tokenHash'));assert(!JSON.stringify(view).includes('clientFingerprint'));
  assert.equal((await sign(tokenA,{name:'Producer Example',mode:'TYPED',documentHash:view.documentHash,consent:true,signedAt:'2000-01-01'})).status,400,'Client-supplied signing times are rejected.');
  assert.equal((await sign(tokenA,{name:'Producer Example',mode:'TYPED',documentHash:'0'.repeat(64),consent:true})).status,409,'A stale or forged document hash cannot be signed.');
  assert.equal((await sign(tokenA,{name:'Producer Example',mode:'TYPED',documentHash:view.documentHash,consent:true,fieldValues:{'artist-note':'not mine'}})).status,400,'A party cannot fill another signer’s text fields.');
  const before=Date.now();const signedA=await sign(tokenA,{name:'Producer Example',mode:'TYPED',documentHash:view.documentHash,consent:true});assert.equal(signedA.status,200);
  const signedView=await signedA.json();assert.equal(signedView.invitation.party,'A');assert(new Date(signedView.invitation.signedAt).getTime()>=before-2000);assert.equal(signedView.invitation.name,'Producer Example');
  assert.equal((await sign(tokenA,{name:'Other Name',mode:'TYPED',documentHash:view.documentHash,consent:true})).status,409,'Recorded marks cannot be overwritten.');
  const frozen=await prisma.agreementStudioDocument.findUniqueOrThrow({where:{requestId_number:{requestId:id,number:1}}});const original=frozen.document as any;
  await prisma.agreementStudioDocument.update({where:{id:frozen.id},data:{document:{...original,title:'Tampered title'}}});login(artistAccount);assert.equal((await getSign(tokenB)).status,409);login(owner);assert.equal((await route.pdf.GET(new Request('http://fixture/pdf'),context(id))).status,409);await prisma.agreementStudioDocument.update({where:{id:frozen.id},data:{document:original}});
  login(artistAccount);const draw={name:'Artist Example',mode:'DRAWN',fieldValues:{'artist-note':'Credit approved by Artist'},strokes:[[{x:.1,y:.3},{x:.3,y:.7},{x:.6,y:.2}]],documentHash:view.documentHash,consent:true};
  assert.equal((await sign(tokenB,{...draw,fieldValues:{}})).status,400,'Required signer fields cannot be omitted.');
  const racing=await Promise.all([sign(tokenB,draw),sign(tokenB,draw)]);assert.deepEqual(racing.map(response=>response.status).sort(),[200,409]);
  assert.equal((await(await getSign(tokenB)).json()).invitation.fieldValues['artist-note'],'Credit approved by Artist','Field answers survive refresh in the immutable consent record.');
  const signedPdf=await route.signingPdf.GET(new Request('http://fixture/pdf'),signContext(tokenB));assert.equal(signedPdf.status,200);const signedDocument=await PDFDocument.load(await signedPdf.arrayBuffer());assert.match(signedDocument.getSubject()||'',/2\/2 electronic signing records/);
  login(owner);const customSign=await create({...fixture,plan:'custom',brief:'Please include a specific milestone fee and prepare this document for signing.'});assert.equal(customSign.status,201);const customSignId=(await customSign.json()).id;
  const signCheckout=await(await act(customSignId,{action:'checkout'})).json();await pay(customSignId,signCheckout.orderId,50000);let signRow=(await(await get(customSignId)).json()).request;
  assert.equal((await admin(customSignId,{action:'deliver',version:signRow.version,document:buildStudioAgreement(agreementInputSchema.parse(signRow.input))})).status,200);
  signRow=(await(await get(customSignId)).json()).request;await route.signatureInvites.POST(request({parties:['A'],version:signRow.version,sendConfirmed:true}),context(customSignId));
  const uploadToken=privateInvites().at(-1).text.match(/agreements\/sign\/([a-f0-9]{64})/)[1];login(producerAccount);const uploadView=await(await getSign(uploadToken)).json();
  const sharp=(await import('sharp')).default;const pixels=Buffer.alloc(300*80*3,255);for(let x=15;x<280;x++)for(let t=0;t<3;t++){const y=Math.min(79,Math.round(35+20*Math.sin(x/25))+t);const index=(y*300+x)*3;pixels[index]=15;pixels[index+1]=20;pixels[index+2]=30;}
  const ink=await sharp(pixels,{raw:{width:300,height:80,channels:3}}).png().toBuffer();
  assert.equal((await sign(uploadToken,{name:'Producer Example',mode:'UPLOADED',image:'data:image/png;base64,'+ink.toString('base64'),documentHash:uploadView.documentHash,consent:true})).status,200);
  login(owner);signRow=(await(await get(customSignId)).json()).request;assert.equal((await act(customSignId,{action:'revision',version:signRow.version,note:'Try changing a document after its first signature was recorded.'})).status,409,'A signature locks the version against revisions.');
  login(producerAccount);const uploadPdf=await route.signingPdf.GET(new Request('http://fixture/pdf'),signContext(uploadToken));assert.equal(uploadPdf.status,200);assert((await PDFDocument.load(await uploadPdf.arrayBuffer())).getPageCount()>1);
  await prisma.agreementStudioSignature.updateMany({where:{requestId:customSignId},data:{expiresAt:new Date(Date.now()-1000)}});assert.equal((await getSign(uploadToken)).status,404,'Expired invitations cannot read or sign.');
  console.log('PASS typed/drawn/uploaded signature placement, separate party email links, server time, immutable consent records, signature replay/concurrency, PDF marks, hash binding, stale/expired access and revision locks.');
 }
 console.log('PASS agreement migration, guest isolation/recovery, exact captured prices, idempotency, private admin drafts, mandatory HYMN clauses, PDF links/evidence, callbacks, concurrent single revision, version history and refund access. No live payments or email.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
