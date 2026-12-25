/* Runs real submission logic against an isolated in-memory Prisma boundary. */
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const{build}=require('esbuild');
async function main(){
 const root=path.resolve(__dirname,'..'),out=path.join(root,'.tmp','ar-pricing');fs.mkdirSync(out,{recursive:true});
 await build({stdin:{resolveDir:root,loader:'ts',contents:`export{submitConsultation}from'./lib/consultation-portal';export{arConsultationQuote,AR_PRICING_VERSION}from'./lib/ar-consultation-pricing';`},outfile:path.join(out,'server.cjs'),platform:'node',format:'cjs',bundle:true,external:['@prisma/client','zod'],plugins:[{name:'isolated-boundaries',setup(b){
  b.onResolve({filter:/^(server-only)$|(?:\/|^)prisma$|(?:\/|^)team\/(?:call-assignment|consultation-work|appointments|daily-call-policy)$/},a=>({path:a.path,namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'js',contents:a.path==='server-only'?'':a.path.endsWith('prisma')?`
   const records=new Map(),activities=[];globalThis.arFixture={records,activities};const user={id:9,name:'Artist',email:'artist@example.test',status:'ACTIVE',mobile:null};
   const tx={$queryRaw:async()=>[],user:{findUnique:async()=>user,update:async()=>user},teamWorkspace:{findFirst:async()=>({id:'workspace'})},teamMember:{findFirst:async()=>({id:'owner'}),findMany:async()=>[]},teamClient:{findUnique:async()=>null,findFirst:async()=>null,create:async({data})=>({id:'client',...data})},consultationRequest:{findUnique:async({where})=>records.get(where.userId_idempotencyKey.idempotencyKey)||null,create:async({data})=>{const row={id:'request-'+records.size,...data,assignedMember:null};records.set(data.idempotencyKey,row);return row;}},consultationActivity:{create:async({data})=>{activities.push(data);return data;},findFirst:async({where})=>activities.find(a=>a.consultationId===where.consultationId&&a.kind===where.kind)||null}};export const prisma={...tx,$transaction:async run=>run(tx)};`
   :a.path.endsWith('call-assignment')?'export const allocateCustomerCall=async()=>null;export const loadCallAllocation=async()=>({members:[],events:[],tasks:[],workload:new Map(),until:new Date()});'
   :a.path.endsWith('consultation-work')?'export const syncConsultationTask=async()=>{};'
   :a.path.endsWith('appointments')?'export const queueAppointment=async()=>{};'
   :'export const callDayLimit=()=>10;'}));
 }}]});
 const {submitConsultation,arConsultationQuote,AR_PRICING_VERSION}=require(path.join(out,'server.cjs'));
 const draft={idempotencyKey:'f2c02303-8c28-4ab4-98f8-0347568c0941',fullName:'Studio Artist',dialCode:'91',phone:'9876543210',interests:['ARTIST_DEVELOPMENT'],otherRequirement:'Track feedback and action plan.',callbackAt:null,source:'hymn-studio',campaign:'',referralUrl:'',landingPageUrl:'/consultation',referrer:'',firstTouchSource:'website',latestTouchSource:'website',utm:{source:'',medium:'',campaign:'',content:'',term:''},funnelEvents:['CONSULTATION_PAGE_VIEWED'],consent:true,marketingConsent:false};
 assert.equal(arConsultationQuote(['DISTRIBUTION']),null);assert.equal(arConsultationQuote(['ARTIST_DEVELOPMENT']).amountMinor,60000);
 await assert.rejects(()=>submitConsultation(9,draft),/600/,'A&R requests require explicit current-price acceptance');
 await assert.rejects(()=>submitConsultation(9,{...draft,arFeeConsent:true,arPricingVersion:'old-price'}));
 const accepted={...draft,arFeeConsent:true,arPricingVersion:AR_PRICING_VERSION};
 await assert.rejects(()=>submitConsultation(9,{...accepted,amountMinor:1}),'Clients cannot supply their own price');
 const first=await submitConsultation(9,accepted);assert.equal(first.pricing.amountMinor,60000);assert.equal(first.pricing.hourlyRateMinor,60000);assert.equal(first.pricing.sessionMinutes,60);assert.equal(first.pricing.paymentStatus,'NOT_COLLECTED');
 const stored=globalThis.arFixture.records.get(draft.idempotencyKey);assert.match(stored.otherRequirement,/600\/hour/);assert.match(stored.otherRequirement,/Payment has not been collected/);
 const duplicate=await submitConsultation(9,accepted);assert.equal(duplicate.duplicate,true);assert.equal(duplicate.id,first.id);assert.equal(duplicate.pricing.amountMinor,60000);assert.equal(globalThis.arFixture.activities.filter(a=>a.kind==='AR_FEE_QUOTE').length,1,'Retries must not replace or duplicate the accepted quote');
 const free=await submitConsultation(9,{...draft,idempotencyKey:'f2c02303-8c28-4ab4-98f8-0347568c0942',interests:['DISTRIBUTION']});assert.equal(free.pricing,null);assert.equal(globalThis.arFixture.activities.filter(a=>a.kind==='AR_FEE_QUOTE').length,1);
 console.log('PASS ₹600/hour server pricing, fee acceptance/version checks, rejected client prices, saved quote, idempotency, not-paid state, and free guidance.');
}main().catch(e=>{console.error(e);process.exitCode=1});
