const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{build}=require('esbuild');
async function main(){
 const out=path.resolve('.cache/hostinger-cron-runtime.cjs');fs.mkdirSync(path.dirname(out),{recursive:true});
 await build({entryPoints:['lib/cron/runtime.ts'],outfile:out,bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'stores',setup(b){
  b.onLoad({filter:/lib[\\/]hostinger-operations\.ts$/},()=>({loader:'js',contents:'export function operationsConfigured(){return global.hosted;}'}));
  b.onLoad({filter:/lib[\\/]cron[\\/]hostinger-store\.ts$/},()=>({loader:'js',contents:`export async function hostedCronNeedsBridge(){return global.bridge;}export async function acquireHostedCron(){global.claims++;return global.hostClaim;}export async function recordHostedCron(){global.records++;}export async function releaseHostedCron(){global.releases++;}`}));
  b.onLoad({filter:/lib[\\/]prisma\.ts$/},()=>({loader:'js',contents:`export const prisma={$queryRaw:async(...args)=>{global.pgReads++;return global.pgClaim?[{run_id:args[2]}]:[];},$executeRaw:async()=>{global.pgReleases++;},auditLog:{create:async()=>{global.pgAudit++;}}};`}));
 }}]});
 const {cronHandler}=require(out);process.env.CRON_SECRET='fixture-secret';let runs=0;
 const request=()=>new Request('https://hymn.fixture/api/cron/support-automation',{headers:{authorization:'Bearer fixture-secret','x-hymn-cron-mode':'manual'}});
 function reset(){Object.assign(global,{hosted:true,bridge:false,hostClaim:true,pgClaim:true,claims:0,records:0,releases:0,pgReads:0,pgReleases:0,pgAudit:0});runs=0;}
 const handler=cronHandler('support-automation',async()=>{runs++;return Response.json({processed:0});});
 reset();assert.equal((await handler(new Request('https://hymn.fixture'))).status,401);assert.equal(global.claims,0);
 reset();assert.equal((await handler(request())).status,200);assert.equal(runs,1);assert.equal(global.pgReads+global.pgAudit+global.pgReleases,0,'Completed cutover must not touch Neon for scheduler bookkeeping.');assert.equal(global.records,2);assert.equal(global.releases,1);
 reset();global.hostClaim=false;await handler(request());assert.equal(runs,0);assert.equal(global.pgReads,0);
 reset();global.bridge=true;global.pgClaim=false;await handler(request());assert.equal(runs,0);assert.equal(global.claims,0,'During cutover an old worker lease must block new work.');
 reset();global.bridge=true;global.hostClaim=false;await handler(request());assert.equal(runs,0);assert.equal(global.pgReleases,1,'An unsuccessful second-store claim must release its first-store lease.');
 reset();global.bridge=true;await handler(request());assert.equal(runs,1);assert.equal(global.pgReleases,1);assert.equal(global.releases,1);
 reset();const broken=cronHandler('support-automation',async()=>{throw Error('fixture');});assert.equal((await broken(request())).status,503);assert.equal(global.releases,1);
 reset();global.hosted=false;await handler(request());assert.equal(runs,1);assert.equal(global.pgReads,1);assert.equal(global.pgAudit,2);assert.equal(global.pgReleases,1);
 console.log('PASS scheduler storage cutover: authorization, Hostinger-only zero Neon, dual-store exclusion, failed second claim releases first lease, failure cleanup and PostgreSQL compatibility.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
