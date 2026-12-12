const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
let session={sub:9},existing={id:25,userId:9,status:'changes_requested',paymentStatus:'paid',metadata:{},tracks:[]},saved;
const mocks={
 'next/server':{NextResponse:{json:(body,init)=>new Response(JSON.stringify(body),init)}},
 '@/lib/session':{getSession:async()=>session},
 '@/lib/distribution-db':{getDetailedReleaseByUserId:async(userId,id)=>existing?.userId===userId&&existing.id===id?existing:null,saveDraftDistributionRelease:async input=>{saved=input;return {...existing,id:25};}},
 '@/lib/first-release-promotion':{FIRST_RELEASE_PROMOTION_CODE:'FIRST_RELEASE_FREE',getFirstReleaseEligibility:async()=>({eligible:false})},
 '@/lib/release-asset-resolution':{resolvePrivateReleaseArtworkUrl:async()=>''},
 '@/lib/content-id-eligibility':{getContentIdEligibility:()=>({eligible:true})},
 '@/lib/growth':{recordGrowthEvent:async()=>{}},
 '@/lib/prisma':{prisma:{contentIdAccess:{findUnique:async()=>({status:'approved',channelUrl:'https://youtube.com/@fixture'})},promotionRedemption:{findFirst:async()=>null}}},
 '@/lib/release-track-save':{releaseSaveFailure:()=>null},
 '@/lib/first-release-flow':{firstReleaseAttribution:()=>({})},
 '@/lib/release-attachment-validation':{validateReleaseDocument:async()=>''},
 '@/lib/content-id-access':{normalizeContentIdAccessStatus:x=>x,shouldAutoSelectContentId:()=>true},
 '@/lib/correction-social-policy':{assertCorrectionSocialSelection:(_,metadata)=>{if(metadata.youtubeContentIdEnabled||metadata.platforms?.includes('TikTok'))throw Error('Remove disputed social destinations.');}}
};
const sandbox={exports:{},require:name=>{assert(name in mocks,`Unexpected dependency ${name}`);return mocks[name]},console,process:{env:{NODE_ENV:'test'}},URL,NextResponse:undefined};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/distribution/save-draft/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,sandbox);
const post=payload=>{const form=new FormData();form.set('payload',JSON.stringify(payload));return sandbox.exports.POST(new Request('https://hymn.fixture/api/distribution/save-draft',{method:'POST',body:form}));};
(async()=>{
const payload={draftReleaseId:25,saveMode:'correction',metadata:{releaseTitle:'Working title',platforms:['YouTube Music'],tracks:[]}};
assert.equal((await post(payload)).status,201);assert.equal(saved.saveMode,'correction');assert.equal(saved.userId,9);assert.equal(saved.metadata.youtubeContentIdEnabled,false,'Approved Content ID access must not re-enable fingerprinting on a correction draft');
saved=null;assert.equal((await post({...payload,saveMode:undefined})).status,409);assert.equal(saved,null);
existing={...existing,status:'live'};assert.equal((await post(payload)).status,409);assert.equal(saved,null);
existing={...existing,status:'changes_requested',paymentStatus:'pending'};assert.equal((await post(payload)).status,409);
existing={...existing,paymentStatus:'paid',userId:10};assert.equal((await post(payload)).status,404);
session=null;assert.equal((await post(payload)).status,401);
session={sub:9};existing={...existing,userId:9,status:'draft'};assert.equal((await post({...payload,saveMode:undefined})).status,201);assert.equal(saved.saveMode,undefined);assert.equal(saved.metadata.youtubeContentIdEnabled,true,'Normal draft behavior remains intact');
console.log('PASS draft HTTP: explicit correction mode reaches persistence, keeps fingerprinting disabled, rejects ordinary/foreign/live/unpaid/unauthenticated correction writes, and preserves normal draft behavior.');
})().catch(error=>{console.error(error);process.exitCode=1});
