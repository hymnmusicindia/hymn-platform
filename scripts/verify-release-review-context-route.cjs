const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),{build}=require('esbuild');
(async()=>{
 const out=path.resolve('.cache/review-context-route');await fs.mkdir(out,{recursive:true});
 const mocks={
 '@/lib/access':`export const getAdminAccessForPage=async()=>globalThis.fixture.access;`,
 '@/lib/prisma':`export const prisma={distributionSubmissionAttempt:{findMany:async q=>{globalThis.fixture.queries.push(q);return globalThis.fixture.attempts}},releaseStatusTransition:{findMany:async q=>{globalThis.fixture.queries.push(q);return globalThis.fixture.timeline}}};`,
 '@/lib/distribution-db':`export const getDetailedReleaseById=async id=>globalThis.fixture.release;`,
 '@/lib/db':`export const listArtistProfilesByUser=async()=>[];`,
 '@/lib/release-artist-verification':`export const releaseArtistProfiles=async()=>[];`,
 '@/lib/direnote':`export const buildDireNotePayload=()=>{if(globalThis.fixture.broken)throw Error('Unavailable');return globalThis.fixture.current};export const redactDireNoteDiagnostic=v=>v;`
 };
 await build({entryPoints:['app/api/admin/releases/[id]/review-context/route.ts'],bundle:true,platform:'node',format:'cjs',external:['next/server'],outfile:path.join(out,'route.cjs'),plugins:[{name:'fixtures',setup(b){b.onResolve({filter:/^server-only$/},()=>({path:'server-only',namespace:'mock'}));b.onLoad({filter:/^server-only$/,namespace:'mock'},()=>({contents:'',loader:'js'}));b.onResolve({filter:/^@\/lib\//},a=>mocks[a.path]?{path:a.path,namespace:'mock'}:null);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'ts'}));}}]});
 const {GET}=require(path.join(out,'route.cjs'));global.fixture={access:null,queries:[],release:{id:7,userId:2,recordVersion:4,metadata:{correctionReview:{receivedAt:'2026-12-25T12:00:00Z',status:'pending'}}},attempts:[{id:9,startedAt:new Date('2026-12-26'),payloadRedacted:{albumname:'Newest'},corrections:null},{id:8,startedAt:new Date('2026-12-20'),payloadRedacted:{pin:'redacted',albumname:'Before'},corrections:null}],timeline:[],current:{pin:'secret',albumname:'After'}};
 const request=async(q='',id='7')=>GET(new Request('https://fixture.invalid/api/admin/releases/'+id+'/review-context'+q),{params:Promise.resolve({id})});
 assert.equal((await request()).status,403);assert.equal(fixture.queries.length,0);
 fixture.access={permissions:['finance.read']};assert.equal((await request()).status,403);fixture.access={permissions:['releases.review']};
 assert.equal((await request('', 'bad')).status,400);assert.equal((await request('?page=-1')).status,400);assert.equal((await request('?baseline=99')).status,404);
 let response=await request(),body=await response.json();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(body.baseline.id,8);assert.deepEqual(body.changes.map(c=>[c.before,c.after]),[['Before','After']]);assert.ok(!JSON.stringify(body).includes('secret'));assert.ok(!('payloadRedacted'in body.attempts[0]));
 body=await (await request('?baseline=9')).json();assert.equal(body.baseline.id,9);assert.equal(body.changes[0].before,'Newest');fixture.timeline=Array.from({length:51},(_,i)=>({id:i,reason:'Recorded note'}));body=await(await request('?page=2')).json();assert.equal(body.timeline.length,50);assert.equal(body.nextPage,3);assert.ok(fixture.queries.some(q=>q.skip===100&&q.take===51));
 fixture.broken=true;body=await(await request()).json();assert.ok(body.comparisonError);assert.equal(body.attempts.length,2);fixture.broken=false;fixture.attempts=[];body=await(await request()).json();assert.equal(body.baseline,null);assert.deepEqual(body.changes,[]);fixture.release=null;assert.equal((await request()).status,404);
 console.log('PASS read-only review endpoint: permission isolation, validation, release-scoped baselines, correction-time baseline, no secrets/raw payload, history pagination, unavailable comparison and missing snapshots.');
})().catch(e=>{console.error(e);process.exitCode=1});
