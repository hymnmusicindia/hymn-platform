const assert=require('node:assert/strict'),Module=require('node:module'),{build}=require('esbuild');
const {NextRequest}=require('next/server');
(async()=>{
 global.replayFixture={target:{key:'fixture',duration:30,revision:'a'.repeat(24)},writes:0,allowed:true};
 const mocks={
  '@/lib/beat-replays':`export const replayTarget=async()=>global.replayFixture.target;export const readReplayBins=async()=>[0,1,3,8];export const writeReplayBins=async()=>{global.replayFixture.writes++;return [0,2,4,9]}`,
  '@/lib/beat-engagement':`export const beatVisitor=cookie=>({fresh:cookie!=='signed',key:'hashed',cookie:'signed'})`,
  '@/lib/request-origin':`export const isSameAppOrigin=r=>r.headers.get('origin')==='https://hymn.test'`,
  '@/lib/rate-limit':`export const consumeRateLimit=async()=>({allowed:global.replayFixture.allowed});export const requestIdentity=()=> 'fixture'`
 };
 const result=await build({entryPoints:['app/api/beats/[id]/replays/route.ts'],bundle:true,platform:'node',format:'cjs',write:false,packages:'external',plugins:[{name:'fixtures',setup(b){b.onResolve({filter:/^@\/lib\//},args=>mocks[args.path]?{path:args.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:mocks[args.path],loader:'ts'}));}}]});
 const mod=new Module(__filename,module);mod.paths=module.paths;mod._compile(result.outputFiles[0].text,__filename);const {GET,POST}=mod.exports;
 const context={params:Promise.resolve({id:'7'})},batch={session:'12345678-1234-1234-1234-123456789012',seq:1,bins:[10],revision:'a'.repeat(24)};
 const request=(body=batch,extra={},source='preview')=>new NextRequest(`https://hymn.test/api/beats/7/replays?source=${source}`,{method:'POST',headers:{origin:'https://hymn.test',cookie:'hymn-beat-visitor=signed','content-type':'application/json',...extra},body:typeof body==='string'?body:JSON.stringify(body)});
 assert.equal((await POST(request(batch,{origin:'https://elsewhere.test'}),context)).status,403);
 assert.equal((await POST(request('{'),context)).status,400);
 assert.equal((await POST(request(' '.repeat(12001)),context)).status,413);
 assert.equal((await POST(request({...batch,bins:[null]}),context)).status,400);
 assert.equal((await POST(request(batch,{},'unsupported'),context)).status,404);
 assert.equal((await POST(request({...batch,revision:'old'}),context)).status,409);
 assert.equal((await POST(request(batch,{cookie:''}),context)).status,409);
 assert.equal(global.replayFixture.writes,0);
 global.replayFixture.allowed=false;assert.equal((await POST(request(),context)).status,429);global.replayFixture.allowed=true;
 const saved=await POST(request(),context);assert.equal(saved.status,200);assert.deepEqual((await saved.json()).bins,[0,2,4,9]);
 const response=await GET(new NextRequest('https://hymn.test/api/beats/7/replays?source=preview'),context);assert.equal(response.status,200);assert.ok(response.headers.get('set-cookie').includes('HttpOnly'));assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual(Object.keys(await response.json()).sort(),['bins','revision']);
 global.replayFixture.target=null;assert.equal((await GET(new NextRequest('https://hymn.test/api/beats/7/replays?source=preview'),context)).status,404);
 console.log('PASS replay API: origin, byte budget, malformed data, media revision, visitor cookie, cooldown, private response and unavailable media. No database accessed.');delete global.replayFixture;
})().catch(error=>{console.error(error);process.exitCode=1});
