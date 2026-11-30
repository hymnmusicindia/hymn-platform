const assert = require('node:assert/strict');
const { build } = require('esbuild');
const Module = require('node:module');
async function load(file, mocks) {
  const result = await build({ entryPoints: [file], bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [{ name: 'fixtures', setup(b) { b.onResolve({filter: /^@\//}, a => ({path:a.path,namespace:'fixture'})); b.onLoad({filter:/.*/,namespace:'fixture'}, a => ({contents:mocks[a.path] || (()=>{throw Error(a.path)})(),loader:'js'})); }}] });
  const mod = new Module(file, module); mod.paths = module.paths; mod._compile(result.outputFiles[0].text, file); return mod.exports;
}
async function main() {
 const studio = await load('app/api/studio/orders/[id]/stream/route.ts', {
  '@/lib/studio-access':'exports.requireStudioUser=async()=>global.fixture.auth()',
  '@/lib/studio-services':'exports.assertStudioParticipant=async()=>global.fixture.order()',
  '@/lib/prisma':'exports.prisma={studioMessage:{findMany:async(q)=>global.fixture.messages(q)},studioFile:{findFirst:async()=>null}}'
 });
 const team = await load('app/api/team/chat-stream/route.ts', {
  '@/lib/team/access':'exports.teamActor=async()=>global.fixture.actor()',
  '@/lib/team/service':'exports.teamRead=async()=>global.fixture.read()',
  '@/lib/team/chat':'exports.chatRead=async()=>global.fixture.read()',
  '@/lib/team/chat-events':'exports.onChatChange=(id,fn)=>{global.fixture.change=fn;return()=>{global.fixture.change=null}}',
  '@/lib/team/policy':'exports.TeamError=class TeamError extends Error {}'
 });
 const originalSet=global.setTimeout,originalClear=global.clearTimeout;
 let clock=0,id=0,timers=new Map();
 global.setTimeout=(fn,ms)=>{const key=++id;timers.set(key,{fn,at:clock+ms});return key};global.clearTimeout=key=>timers.delete(key);
 const tick=async()=>{const [key,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];timers.delete(key);clock=t.at;await t.fn();};
 const decode=b=>new TextDecoder().decode(b.value);
 try {
  let revoked=false,reads=0,rows=[1,2]; const queries=[];
  global.fixture={auth:async()=>{reads++;if(revoked)throw Error('revoked');return{user:{id:7,status:'active'}}},order:async()=>({id:9,updatedAt:new Date(0)}),messages:async q=>{queries.push(q);let found=rows.filter(id=>id>(q.where.id?.gt??0));if(q.orderBy.id==='desc')found.reverse();return found.slice(0,q.take).map(id=>({id,createdAt:new Date(0),body:'text'}));}};
  const abort=new AbortController();let response=await studio.GET(new Request('http://localhost/stream',{signal:abort.signal}),{params:Promise.resolve({id:'private'})});let reader=response.body.getReader();assert.match(decode(await reader.read()),/"id":1.*"id":2/);
  await tick();assert.match(decode(await reader.read()),/heartbeat/);assert.equal(queries[1].where.id.gt,2);assert.equal(clock,3000);
  await tick();await reader.read();assert.equal(clock,9000);
  rows.push(3);await tick();assert.match(decode(await reader.read()),/"id":3/);assert.equal(clock,21000);
  await tick();await reader.read();assert.equal(clock,24000);assert.equal(queries.at(-1).where.id.gt,3);
  revoked=true;await tick();assert.match(decode(await reader.read()),/unavailable/);assert.equal((await reader.read()).done,true);assert.equal(timers.size,0);
  clock=0;reads=0;revoked=false;response=await studio.GET(new Request('http://localhost/stream'),{params:Promise.resolve({id:'private'})});reader=response.body.getReader();await reader.read();while(timers.size){await tick();await reader.read();}assert.equal(clock,50000);assert.equal(reads,5,'idle stream: initial plus four authorized reads, instead of 31');
  clock=0;let teamReads=0;global.fixture={actor:async()=>{if(revoked)throw Error('revoked');return{workspaceId:'own'}},read:async()=>{teamReads++;return{items:[]}}};
  response=await team.GET(new Request('http://localhost/stream?channel=own'));reader=response.body.getReader();await reader.read();await tick();await reader.read();assert.equal(clock,5000);await tick();await reader.read();assert.equal(clock,15000);
  global.fixture.change('own');await tick();await reader.read();assert.equal(clock,15100,'local events bypass idle delay');
  revoked=true;await tick();assert.match(decode(await reader.read()),/unavailable/);assert.equal(timers.size,0);assert.equal(global.fixture.change,null);
  revoked=false;response=await team.GET(new Request('http://localhost/stream?channel=own'));await response.body.cancel();assert.equal(timers.size,0);
  console.log('PASS Studio incremental ordering/cursor, adaptive idle/read count, fresh revocation, deadlines; Team event wake-up/revocation; cancellation cleanup. No database accessed.');
 } finally {global.setTimeout=originalSet;global.clearTimeout=originalClear;delete global.fixture;}
}
main().catch(e=>{console.error(e);process.exitCode=1});
