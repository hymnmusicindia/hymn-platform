const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
let saved = 0;
const mocks = {
 'zod': require('zod'), 'next/server': {NextResponse:Response},
 '@/lib/prisma': {prisma:{growthLead:{create:async()=>{saved++;return {id:1}}}}},
 '@/lib/session': {getSession:async()=>null},
 '@/lib/growth': {growthEnabled:()=>false,recordGrowthEvent:async()=>{}},
 '@/lib/rate-limit': {consumeRateLimit:async()=>({allowed:true}),requestIdentity:()=> 'fixture'},
};
function load(file, additional={}) { const box={exports:{},process,URL,Response,Request,require:name=>{const all={...mocks,...additional};assert.ok(name in all,name);return all[name]}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,box);return box.exports; }
(async()=>{
 const original={...process.env};
 try {
  process.env.NODE_ENV='production';process.env.NEXT_PUBLIC_APP_URL='https://hymnmusic.fun';
  const publicUrl=load('lib/public-app-url.ts');
  const origin=load('lib/request-origin.ts',{'./public-app-url':publicUrl});
  const {receiveGrowthLead}=load('lib/growth-leads.ts',{'@/lib/request-origin':origin});
  const request=origin=>new Request('http://127.0.0.1:3000/api/contact',{method:'POST',headers:origin?{origin}:{},body:JSON.stringify({name:'Test artist',email:'fixture@example.com',message:'Please help with my release.'})});
  assert.equal((await receiveGrowthLead(request('https://hymnmusic.fun'),'contact')).status,201);
  for(const bad of ['https://evil.example','https://hymnmusic.fun.evil.example','null',undefined])assert.equal((await receiveGrowthLead(request(bad),'contact')).status,403);
  assert.equal(saved,1);
  console.log('PASS contact origin: public HTTPS behind internal proxy saves; cross-site and missing origins never save.');
 } finally {process.env=original;}
})().catch(error=>{console.error(error);process.exitCode=1});
