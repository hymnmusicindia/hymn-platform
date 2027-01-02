const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {build}=require('esbuild');
async function main(){
 const root=path.resolve(__dirname,'..'),out=path.join(root,'.cache','conversion-api');fs.mkdirSync(out,{recursive:true});
 await build({entryPoints:[path.join(root,'app/api/conversion/events/route.ts')],outfile:path.join(out,'route.cjs'),bundle:true,platform:'node',format:'cjs',packages:'external',tsconfig:path.join(root,'tsconfig.json'),plugins:[{name:'fixture',setup(b){
  b.onResolve({filter:/^server-only$/},()=>({path:'server-only',namespace:'fixture-marker'}));b.onLoad({filter:/.*/,namespace:'fixture-marker'},()=>({loader:'js',contents:''}));
  b.onLoad({filter:/lib[\\/]session\.ts$/},()=>({loader:'js',contents:'export async function getSession(){if(global.fixtureSessionMustNotRead)throw Error("Unexpected Neon session lookup");return global.fixtureSession||null;}'}));
  b.onLoad({filter:/lib[\\/]hostinger-operations\.ts$/},()=>({loader:'js',contents:'export function operationsConfigured(){return Boolean(global.fixtureHosted);}'}));
  b.onLoad({filter:/lib[\\/]conversion-hostinger\.ts$/},()=>({loader:'js',contents:'export async function writeOperationsConversion(data){if(global.fixtureOffline)throw Error("offline");global.fixtureEvents.push(data);}'}));
  b.onLoad({filter:/lib[\\/]rate-limit\.ts$/},()=>({loader:'js',contents:'export function requestIdentity(){return "fixture";}export async function consumeRateLimit(){return {allowed:!global.fixtureDeny};}'}));
  b.onLoad({filter:/lib[\\/]prisma\.ts$/},()=>({loader:'js',contents:'export const prisma={growthEvent:{createMany:async(data)=>{if(global.fixtureOffline)throw Error("offline");global.fixtureEvents.push(...data.data);}}};'}));
 }}]});
 const {POST}=require(path.join(out,'route.cjs'));process.env.NEXT_PUBLIC_APP_URL='https://hymnmusic.fun';global.fixtureEvents=[];
 const valid={id:crypto.randomUUID(),session:crypto.randomUUID(),service:'beats',stage:'service_viewed',device:'mobile'};
 const request=(body=valid,headers={})=>new Request('http://127.0.0.1:3000/api/conversion/events',{method:'POST',headers:{origin:'https://hymnmusic.fun',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
 assert.equal((await POST(request())).status,204,'Configured public origin must work behind a reverse proxy.');assert.equal(global.fixtureEvents.length,1);assert.equal(global.fixtureEvents[0].source,'client');
 assert.equal((await POST(request(valid,{origin:'https://evil.invalid'}))).status,403);
 assert.equal((await POST(request({...valid,stage:'payment_confirmed'}))).status,400);
 assert.equal((await POST(request({...valid,userId:99}))).status,400);
 assert.equal((await POST(request({...valid,amountMinor:1}))).status,400);
 assert.equal((await POST(request('not json'))).status,400);
 assert.equal((await POST(request('x'.repeat(1025)))).status,413,'Streamed payloads must be bounded without Content-Length.');
 assert.equal((await POST(request(valid,{'content-length':'500000000'}))).status,413);
 assert.equal((await POST(request(valid,{dnt:'1'}))).status,204);assert.equal((await POST(request(valid,{'sec-gpc':'1'}))).status,204);
 global.fixtureSession={sub:1,role:'admin'};assert.equal((await POST(request())).status,204);assert.equal(global.fixtureEvents.length,1,'Staff/privacy/invalid requests must not record activity.');
 global.fixtureSession={sub:2,role:'customer'};assert.equal((await POST(request())).status,204);assert.equal(global.fixtureEvents.at(-1).userId,2);
 global.fixtureDeny=true;assert.equal((await POST(request())).status,429);global.fixtureDeny=false;global.fixtureOffline=true;assert.equal((await POST(request())).status,503);
 global.fixtureOffline=false;global.fixtureHosted=true;global.fixtureSessionMustNotRead=true;process.env.JWT_SECRET='fixture-measurement-secret-not-for-production';
 const jwt=require('jsonwebtoken'),token=jwt.sign({sub:73,role:'customer',email:'fixture@example.invalid',name:'Fixture'},process.env.JWT_SECRET,{expiresIn:'1h'});
 assert.equal((await POST(request(valid,{cookie:`hymn_session=${token}`}))).status,204);assert.equal(global.fixtureEvents.at(-1).userId,73,'Hostinger attribution verifies the signed cookie without querying Neon.');
 const count=global.fixtureEvents.length,staff=jwt.sign({sub:74,role:'admin'},process.env.JWT_SECRET,{expiresIn:'1h'});assert.equal((await POST(request(valid,{cookie:`hymn_session=${staff}`}))).status,204);assert.equal(global.fixtureEvents.length,count);
 assert.equal((await POST(request(valid,{cookie:'hymn_session=invalid'}))).status,204);assert.equal(global.fixtureEvents.at(-1).userId,undefined,'Invalid measurement credentials must stay anonymous.');
 global.fixtureOffline=true;assert.equal((await POST(request())).status,503,'A configured Hostinger outage must not silently write to Neon.');
 console.log('PASS conversion API: reverse-proxy origin, forged-payment/identity rejection, bounded streaming body, invalid JSON, DNT/GPC, staff exclusion, session identity, rate limits and unavailable storage.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
