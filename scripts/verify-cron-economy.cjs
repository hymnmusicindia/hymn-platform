const assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),{build}=require('esbuild');
async function load(file,mocks={}){const r=await build({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'worker-fixtures',setup(b){for(const [key,source]of Object.entries(mocks)){b.onResolve({filter:new RegExp('^'+key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')},()=>({path:key,namespace:'fixture'}));}b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js'}));}}]});const m=new Module(file,module);m.paths=module.paths;m._compile(r.outputFiles[0].text,file);return m.exports;}
async function main(){
 const jobs=JSON.parse(fs.readFileSync('lib/cron/jobs.json'));assert(jobs.every(j=>j.seconds>=900),'No routine database job may prevent five-minute idle suspension on its own');
 const maintenance=['growth-sync','draft-reminders','engineer-reminders'];for(const id of maintenance)assert.equal(jobs.find(j=>j.id===id).seconds,21600);
 for(const c of JSON.parse(fs.readFileSync('vercel.json')).crons){assert(['0','*/15'].includes(c.schedule.split(' ')[0]),`${c.path} must stay in a shared quarter-hour window`);}
 assert(fs.readFileSync('.github/workflows/cron-frequent.yml','utf8').includes('*/15 * * * *'));assert(fs.readFileSync('.github/workflows/cron-watchdog.yml','utf8').includes('15,45 * * * *'));
 const {startCronScheduler}=await load('scripts/cron-scheduler.ts');let clock=0;const calls=[];const originalFlags={};for(const j of jobs)if(j.flag){originalFlags[j.flag]=process.env[j.flag];process.env[j.flag]='true';}
 const worker=startCronScheduler({port:1,secret:'fixture',now:()=>clock,random:()=>0,fetcher:async input=>{calls.push({id:new URL(String(input)).pathname.split('/').at(-1),at:clock});return Response.json({success:true});}});
 try{await new Promise(r=>setImmediate(r));for(clock=15000;clock<259200000;clock+=15000)await worker.tick();}finally{worker.stop();for(const [k,v]of Object.entries(originalFlags)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
 assert(calls.filter(c=>c.at>=900000).every(c=>c.at%900000===0),'Empty bulk queues must drain together, without a per-job timer gap');
 assert(calls.some(c=>c.id==='team-performance'&&c.at===15.5*3600000),'The 21:00 IST nightly-plan opportunity must remain scheduled');
 const expected=jobs.reduce((n,j)=>n+259200/j.seconds,0);assert.equal(calls.length,expected,'Aligned scheduling must neither skip nor duplicate registered jobs over three days');for(const job of jobs)assert.equal(calls.filter(c=>c.id===job.id).length,259200/job.seconds,job.id+' keeps its own complete schedule');
 console.log(`PASS three-day scheduler simulation: ${calls.length} runs, all regular wake windows aligned, serial bulk drain and 21:00 IST reports preserved.`);
 // A provider's longer cooldown wins even when the same response asks for a fast batch continuation.
 let retryClock=0,photoRuns=0;const retryWorker=startCronScheduler({port:1,secret:'fixture',now:()=>retryClock,random:()=>0,fetcher:async input=>{if(String(input).endsWith('/spotify-artist-photos')){photoRuns++;return Response.json({success:true},{headers:{'X-HYMN-Cron-Continue-After':'60','Retry-After':'120'}});}return Response.json({success:true});}});
 try{await new Promise(r=>setImmediate(r));retryClock=100000;await retryWorker.tick();assert.equal(photoRuns,1);retryClock=219999;await retryWorker.tick();assert.equal(photoRuns,1);retryClock=220000;await retryWorker.tick();assert.equal(photoRuns,2);}finally{retryWorker.stop();}
 process.env.CRON_SECRET='fixture';let values={};global.__scheduleCall=async name=>{const value=values[name];if(value instanceof Error)throw value;return value??0;};
 const exportsFor=names=>names.map(n=>`exports.${n}=(...args)=>global.__scheduleCall('${n}',args);`).join('\n');
 const maps={
  'team-briefings':{'@/lib/team/briefing-outbox':['deliverTeamBriefings']},
  'team-release-qc':{'@/lib/team/release-qc':['syncReleaseQcWork','deliverApprovedReleaseQc']},
  'team-appointments':{'@/lib/team/appointments':['processAppointments']},
  'support-mail':{'@/lib/support':['processSupportMail']},
  'team-outreach':{'@/lib/team/outreach-email':['processTeamOutreachEmail']},
  'team-push':{'@/lib/team/push':['dispatchTeamPush']},
  'team-performance':{'@/lib/team/performance-outbox':['queuePerformanceReports','deliverPerformanceReports'],'@/lib/team/nightly-plan':['queueNightlyPlans','deliverNightlyPlans']},
  'distribution-automation':{'@/lib/distribution-automation':['processDistributionAutomation'],'@/lib/distribution-reviewed-queue':['recoverQueuedReviewSignature']},
  'direnote-ingest-status':{'@/lib/direnote-ingest-jobs':['pollDireNoteIngestJobs'],'@/lib/distribution-services':['processDistributionServiceQueue'],'@/lib/distribution-webhooks':['processDistributionWebhookQueue'],'@/lib/release-amendment-automation':['processPendingAutomaticAmendments'],'@/lib/release-support-corrections':['syncPendingSupportCorrections'],'@/lib/artist-hub-worker':['processArtistHubInterventions','processArtistHubMail','processArtistHubActivity']}
 };
 const make=async(name,data)=>{values=data;const mocks={'@/lib/cron/runtime':'exports.cronHandler=(_id,handler)=>handler;'};for(const [key,names]of Object.entries(maps[name]))mocks[key]=exportsFor(names);const {GET}=await load(`app/api/cron/${name}/route.ts`,mocks);return GET(new Request(`https://fixture.invalid/api/cron/${name}`,{headers:{authorization:'Bearer fixture'}}));};
 const check=async(name,data,continuation)=>{const r=await make(name,data);assert.equal(r.headers.get('x-hymn-cron-continue-after'),continuation,name);return r;};
 await check('team-briefings',{deliverTeamBriefings:{sent:0,cancelled:0}},null);await check('team-briefings',{deliverTeamBriefings:{sent:0,cancelled:1}},'60');
 await check('team-release-qc',{syncReleaseQcWork:{created:0},deliverApprovedReleaseQc:{sent:0}},null);await check('team-release-qc',{syncReleaseQcWork:{created:1},deliverApprovedReleaseQc:{sent:0}},'60');
 await check('team-appointments',{processAppointments:[]},null);await check('team-appointments',{processAppointments:[{status:'PENDING'}]},null);await check('team-appointments',{processAppointments:[{status:'SENT'}]},'60');
 await check('support-mail',{processSupportMail:{queued:true,configured:false}},null);await check('support-mail',{processSupportMail:{processed:1,configured:true}},'60');
 await check('team-outreach',{processTeamOutreachEmail:[{status:'QUEUED'}]},null);await check('team-outreach',{processTeamOutreachEmail:[{status:'SENT'}]},'60');
 await check('team-push',{dispatchTeamPush:{enabled:false,sent:0,failed:0}},null);await check('team-push',{dispatchTeamPush:{enabled:true,claimed:100,sent:0,failed:0}},'60');
 const report={queuePerformanceReports:{queued:0},deliverPerformanceReports:{sent:0,processed:0},queueNightlyPlans:{queued:0},deliverNightlyPlans:{sent:0}};await check('team-performance',report,null);await check('team-performance',{...report,deliverNightlyPlans:{sent:4}},'60');assert.equal((await make('team-performance',{...report,deliverNightlyPlans:new Error('fixture')})).status,503);
 await check('distribution-automation',{processDistributionAutomation:{checked:2,submitted:0,amendments:1}},null);await check('distribution-automation',{processDistributionAutomation:{checked:2,submitted:1}},'60');
 const ingest={checked:0,deferred:0,retryAfterSeconds:0};await check('direnote-ingest-status',{pollDireNoteIngestJobs:ingest,processArtistHubInterventions:4,processPendingAutomaticAmendments:2},null);await check('direnote-ingest-status',{pollDireNoteIngestJobs:{...ingest,checked:1}},'60');const limited=await check('direnote-ingest-status',{pollDireNoteIngestJobs:{...ingest,retryAfterSeconds:3600}},null);assert.equal(limited.headers.get('retry-after'),'3600');
 delete global.__scheduleCall;console.log('PASS actual route responses: empty/disabled/blocked queues stay quiet, successful work resumes promptly, report failures stay failures, and provider cooldown remains explicit. No database or provider accessed.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
