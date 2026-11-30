const assert=require('node:assert/strict'),{build}=require('esbuild'),Module=require('node:module'),{PrismaClient}=require('@prisma/client'),{randomUUID}=require('node:crypto');
const url='postgresql://fixture:fixture@127.0.0.1:55481/customer_fixture?options=-c%20timezone%3DUTC';
const db=new PrismaClient({datasources:{db:{url}}});
const prefix=`cost-fixture:${randomUUID()}:`;let dbCalls=0,auditFailure=false,finalizationFailure=false;
const remap=values=>values.map(v=>typeof v==='string'&&/^cron-(runtime|cadence):/.test(v)?prefix+v:v);
const tagged=(method,strings,values)=>{const parts=strings.map(s=>s.replaceAll("entity='cron_job'",`entity='${prefix}'`).replaceAll("LIKE 'cron-runtime:%'",`LIKE '${prefix}cron-runtime:%'`));parts.raw=parts;return db[method](parts,...remap(values)).then(rows=>Array.isArray(rows)?rows.map(row=>row.leaseKey?.startsWith(prefix)?{...row,leaseKey:row.leaseKey.slice(prefix.length)}:row):rows);};
global.__cronCostDb={teamAppointmentMessage:db.teamAppointmentMessage,teamClientWelcome:db.teamClientWelcome,emailLog:db.emailLog,adminTask:db.adminTask,
 $queryRaw:async(strings,...values)=>{dbCalls++;return tagged('$queryRaw',strings,values)},
 $executeRaw:async(strings,...values)=>{dbCalls++;if(finalizationFailure)throw Error('fixture finalization failure');return tagged('$executeRaw',strings,values)},
 auditLog:{create:async({data})=>{dbCalls++;if(auditFailure)throw Error('fixture audit failure');return db.auditLog.create({data:{...data,entity:prefix}})}}
};
async function bundled(file,additional={}){
 const r=await build({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false,packages:'external',plugins:[{name:'isolated-fixture',setup(b){b.onResolve({filter:/^(server-only|@\/lib\/prisma)$/},a=>({path:a.path,namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='server-only'?'':`exports.prisma=global.__cronCostDb;`,loader:'js'}));for(const [key,contents]of Object.entries(additional)){b.onResolve({filter:new RegExp('^'+key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')},()=>({path:key,namespace:'extra'}));b.onLoad({filter:/.*/,namespace:'extra'},()=>({contents,loader:'js'}));}}}]});
 return ()=>{const m=new Module(file,module);m.paths=module.paths;m._compile(r.outputFiles[0].text,file);return m.exports;};
}
const req=(manual=false)=>new Request('https://fixture.invalid/api/cron/team-appointments',{headers:{authorization:'Bearer local-cost-fixture',...(manual?{'x-hymn-cron-mode':'manual'}:{})}});
async function main(){
 process.env.CRON_SECRET='local-cost-fixture';delete process.env.TEAM_AUTOMATION_ENABLED;
 const factory=await bundled('lib/cron/runtime.ts');let runs=0;
 const work=async()=>{runs++;return Response.json({success:true})};const run=factory().cronHandler('team-appointments',work);
 const before=dbCalls;assert.equal((await run(new Request('https://fixture.invalid'))).status,401);assert.equal(dbCalls,before);
 process.env.TEAM_AUTOMATION_ENABLED='false';assert.equal((await (await run(req())).json()).skipped,'disabled');assert.equal(dbCalls,before);delete process.env.TEAM_AUTOMATION_ENABLED;
 assert.equal((await run(req())).status,200);assert.equal(runs,1);
 const afterFirst=dbCalls;const repeat=await (await run(req())).json();assert.equal(repeat.skipped,'not_due');assert.equal(dbCalls,afterFirst,'local repeats must not wake the database');assert.equal(afterFirst-before,4,'completed runs reuse the original four database calls, without extra cadence writes or reads');
 const other=factory().cronHandler('team-appointments',work);assert.equal((await (await other(req())).json()).skipped,'not_due_or_running');assert.equal(runs,1,'sequential fallback must not run the job twice');
 assert.equal((await other(req(true))).status,200);assert.equal(runs,2,'explicit manual recovery bypasses cadence');
 await db.cronLease.update({where:{leaseKey:prefix+'cron-runtime:team-appointments'},data:{leasedUntil:new Date(0)}});
 let release;const blocked=()=>new Promise(resolve=>{runs++;release=()=>resolve(Response.json({success:true}))});const a=factory().cronHandler('team-appointments',blocked),b=factory().cronHandler('team-appointments',work);const pending=a(req());while(!release)await new Promise(r=>setImmediate(r));const held=await b(req(true));assert.equal((await held.json()).skipped,'already_running');release();await pending;assert.equal(runs,3,'manual recovery must still obey active leases');
 await db.cronLease.update({where:{leaseKey:prefix+'cron-runtime:team-appointments'},data:{leasedUntil:new Date(0)}});
 const beforeRace=runs;await Promise.all(Array.from({length:8},()=>factory().cronHandler('team-appointments',work)(req())));assert.equal(runs,beforeRace+1,'atomic lease finalization prevents concurrent fallback/completion races');
 const photo=factory().cronHandler('spotify-artist-photos',async()=>Response.json({success:true},{headers:{'X-HYMN-Cron-Continue-After':'60'}}));await photo(req());const [marker]=await db.$queryRaw`SELECT EXTRACT(EPOCH FROM (leased_until-LOCALTIMESTAMP)) AS remaining FROM cron_leases WHERE lease_key=${prefix+'cron-runtime:spotify-artist-photos'}`;assert(Number(marker.remaining)>55);assert(Number(marker.remaining)<61,'daily continuation must not wait a full day');
 const failure=factory().cronHandler('support-mail',async()=>Response.json({failed:1}));const failed=await failure(req());assert.equal(failed.status,503);assert.equal(failed.headers.get('x-hymn-cron-outcome'),'domain-failure');assert.equal((await (await factory().cronHandler('support-mail',work)(req())).json()).skipped,'not_due_or_running');
 auditFailure=true;const noAudit=factory().cronHandler('team-briefings',work);const beforeAudit=runs;assert.equal((await noAudit(req())).status,503);assert.equal(runs,beforeAudit,'never start side effects without durable audit');auditFailure=false;
 assert.equal((await factory().cronHandler('team-briefings',work)(req())).status,200,'audit failure does not leave a false completed-run cooldown');
 finalizationFailure=true;const error=console.error;let warning=0;console.error=()=>warning++;try{assert.equal((await factory().cronHandler('team-push',work)(req())).status,200);}finally{console.error=error;finalizationFailure=false;}assert.equal(warning,1,'lease-finalization failure must preserve the business response and leave its safety lease');
 const leases=await db.$queryRaw`SELECT lease_key,run_id,leased_until>LOCALTIMESTAMP AS future FROM cron_leases WHERE lease_key LIKE ${prefix+'cron-runtime:%'}`;
 assert(leases.filter(row=>!row.lease_key.endsWith('team-push')).every(row=>row.run_id.startsWith('completed:')&&row.future),'completed cooldowns must remain distinct from running leases');
 assert(leases.find(row=>row.lease_key.endsWith('team-push')).future,'failed finalization must retain its original safety lease');
 const scoped=factory().cronHandler('distribution-automation',work);await scoped(req());const beforeScoped=runs;await scoped(new Request('https://fixture.invalid/api/cron/distribution-automation?releaseId=1',{headers:{authorization:'Bearer local-cost-fixture'}}));assert.equal(runs,beforeScoped+1,'explicit scoped release recovery bypasses only cooldown');
 const backoff=factory().cronHandler('team-outreach',async()=>Response.json({success:true},{headers:{'X-HYMN-Cron-Continue-After':'60','Retry-After':'1800'}}));await backoff(req());
 const [cooldown]=await db.$queryRaw`SELECT EXTRACT(EPOCH FROM (leased_until-LOCALTIMESTAMP)) AS remaining FROM cron_leases WHERE lease_key=${prefix+'cron-runtime:team-outreach'}`;assert(Number(cooldown.remaining)>1795,'durable cooldown must retain Retry-After across workers');
 await db.auditLog.updateMany({where:{entity:prefix,entityId:'team-outreach'},data:{createdAt:new Date(Date.now()-45*60000)}});
 const health=(await bundled('lib/cron/health.ts'))();const healthBody=await (await health.cronHealthResponse()).json();assert.equal(healthBody.jobs.find(j=>j.id==='team-appointments').status,'healthy');assert.equal(healthBody.jobs.find(j=>j.id==='team-push').status,'running');assert.equal(healthBody.jobs.find(j=>j.id==='support-mail').status,'attention');assert.equal(healthBody.jobs.find(j=>j.id==='team-outreach').status,'healthy','expected provider backoff must not become a stale-job alert');assert(healthBody.jobs.find(j=>j.id==='team-outreach').nextEligibleAt);
 console.log('PASS real PostgreSQL: credential/disabled guards, database-free local skip, cross-worker due guard, manual recovery, concurrent exclusion, completion race, continuation, domain failure, audit failure, finalization failure, scoped recovery, provider cooldown and actual health states.');
 // Execute actual report queue functions against this disposable DB, never SMTP.
 global.__cronCostDb=db;
 const nightly=(await bundled('lib/team/nightly-plan.ts'))();const members=await db.teamMember.findMany({where:{status:'ACTIVE',user:{status:'ACTIVE'}},select:{userId:true,preferences:true}});
 const expected=new Set(members.filter(m=>!m.preferences||m.preferences.nightlyPlan!==false).map(m=>m.userId));
 assert(expected.size>0,'fixture must contain eligible members');const now=new Date('2099-12-01T21:00:00+05:30');const queued=await nightly.queueNightlyPlans(now,db);assert.equal(queued.queued,expected.size);assert.equal((await nightly.queueNightlyPlans(now,db)).queued,0);
 const snapshots=await db.emailLog.findMany({where:{template:'team_next_day_plan',entityId:'2099-12-02'}});assert.equal(snapshots.length,expected.size);assert.deepEqual(new Set(snapshots.map(r=>r.userId)),expected);assert(snapshots.every(r=>r.status==='pending'));
 console.log('PASS actual nightly queue: per-account uniqueness, eligible recipients, repeat no-op and pending-only batched inserts; no emails sent.');
 global.__cronCostDb=new Proxy({}, {get(){throw Error('Unexpected database read before a weekly report is due');}});
 const performance=(await bundled('lib/team/performance-outbox.ts'))();
 assert.deepEqual(await performance.queuePerformanceReports(new Date('2026-10-26T08:59:59+05:30')),{queued:0});
 console.log('PASS weekly report not-yet-due path performs no database reads.');
}
main().finally(async()=>{await db.cronLease.deleteMany({where:{leaseKey:{startsWith:prefix}}});await db.auditLog.deleteMany({where:{entity:prefix}});await db.emailLog.deleteMany({where:{template:'team_next_day_plan',entityId:'2099-12-02'}});await db.$disconnect();delete global.__cronCostDb;}).catch(e=>{console.error(e);process.exitCode=1});
