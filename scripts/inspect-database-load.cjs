// Explicit, bounded, read-only production diagnostics. Never print connection URLs or record payloads.
const fs=require('node:fs'),{parse}=require('dotenv'),{PrismaClient}=require('@prisma/client');
async function main(){
 if(!process.argv.includes('--production-read-only'))throw Error('Explicit --production-read-only is required.');
 const file=process.argv.find(v=>v.startsWith('--env='))?.slice(6);if(!file||!/^\.env\.[a-z.-]+$/.test(file))throw Error('Choose an explicit local environment file.');
 const env=parse(fs.readFileSync(file));const url=new URL(env.DATABASE_URL||'');if(!url.hostname.endsWith('.neon.tech')||url.pathname!=='/neondb')throw Error('Expected the configured Neon neondb endpoint.');
 for(const [k,v]of Object.entries({connection_limit:'1',connect_timeout:'5',pool_timeout:'5'}))url.searchParams.set(k,v);
 const db=new PrismaClient({datasources:{db:{url:url.toString()}}});
 const read=sql=>db.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4s'");return tx.$queryRawUnsafe(sql);},{timeout:10000,maxWait:5000});
 const out={capturedAt:new Date().toISOString(),readOnly:true};
 try{
  const [identity]=await read('SELECT current_database() AS database');if(identity.database!=='neondb')throw Error('Unexpected database identity.');
  const queries={
   activity:"SELECT state, count(*)::int AS connections, round(max(EXTRACT(EPOCH FROM (clock_timestamp()-xact_start)))::numeric,1)::text AS oldest_transaction_seconds FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state",
   cronSources:"SELECT entity_id AS job, COALESCE(metadata->>'source','external') AS source, count(*)::int AS runs FROM audit_logs WHERE entity='cron_job' AND action='CRON_RUN_STARTED' AND created_at>=LOCALTIMESTAMP-INTERVAL '6 hours' GROUP BY entity_id,metadata->>'source' ORDER BY runs DESC LIMIT 80",
   repeatedMinutes:"SELECT job, sum(runs-1)::int AS extra_runs_in_same_minute FROM (SELECT entity_id AS job,date_trunc('minute',created_at),count(*) AS runs FROM audit_logs WHERE entity='cron_job' AND action='CRON_RUN_STARTED' AND created_at>=LOCALTIMESTAMP-INTERVAL '6 hours' GROUP BY entity_id,date_trunc('minute',created_at) HAVING count(*)>1) x GROUP BY job ORDER BY extra_runs_in_same_minute DESC LIMIT 30",
   topQueries:"SELECT queryid::text,calls::text,round(total_exec_time::numeric,1)::text AS total_ms,round(mean_exec_time::numeric,2)::text AS mean_ms,rows::text,query FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) ORDER BY total_exec_time DESC LIMIT 12"
  };
  if(process.argv.includes('--usage')) Object.assign(queries,{
   appointments: `SELECT status,kind,count(*)::int AS count,count(*) FILTER(WHERE "dueAt"<=LOCALTIMESTAMP)::int AS due_now FROM team_appointment_messages WHERE status='PENDING' OR "updatedAt">=LOCALTIMESTAMP-INTERVAL '7 days' GROUP BY status,kind`,
   calendarActivity: `SELECT count(*) FILTER(WHERE "createdAt">=LOCALTIMESTAMP-INTERVAL '7 days')::int AS created_last_week,count(*) FILTER(WHERE status='SCHEDULED' AND "startsAt">=LOCALTIMESTAMP AND "startsAt"<LOCALTIMESTAMP+INTERVAL '24 hours')::int AS scheduled_next_24h,count(*) FILTER(WHERE status='SCHEDULED' AND "startsAt">=LOCALTIMESTAMP AND "startsAt"<LOCALTIMESTAMP+INTERVAL '7 days')::int AS scheduled_next_week FROM team_calendar_events WHERE kind IN ('CALL','FOLLOW_UP')`,
   emailActivity: `SELECT template,status,count(*)::int AS count FROM email_logs WHERE created_at>=LOCALTIMESTAMP-INTERVAL '7 days' OR status IN ('pending','sending','queued') GROUP BY template,status ORDER BY count DESC LIMIT 60`,
   outreach: `SELECT status,count(*)::int AS count FROM team_outreach_emails WHERE "createdAt">=LOCALTIMESTAMP-INTERVAL '7 days' OR status IN ('QUEUED','SENDING') GROUP BY status`,
   support: `SELECT status,count(*)::int AS count FROM support_replies WHERE "createdAt">=LOCALTIMESTAMP-INTERVAL '7 days' OR status IN ('QUEUED','SENDING') GROUP BY status`,
   ingestion: `SELECT state,provider_status,count(*)::int AS count FROM distribution_submission_attempts WHERE is_current=true AND (updated_at>=LOCALTIMESTAMP-INTERVAL '7 days' OR state IN ('processing','reconciliation_required')) GROUP BY state,provider_status`,
   push: `SELECT count(*) FILTER(WHERE "deliveredAt" IS NULL AND attempts<8)::int AS pending,count(*) FILTER(WHERE "deliveredAt">=LOCALTIMESTAMP-INTERVAL '7 days')::int AS delivered_last_week FROM team_push_deliveries`,
   studio: `SELECT status,count(*)::int AS count FROM studio_service_orders WHERE updated_at>=LOCALTIMESTAMP-INTERVAL '7 days' GROUP BY status`
  });
  for(const [key,sql]of Object.entries(queries)){try{out[key]=await read(sql);if(key==='topQueries')out[key]=out[key].map(({query,...rest})=>({...rest,pattern:query.replace(/'(?:''|[^'])*'/g,'?').replace(/\b\d+\b/g,'?').replace(/\s+/g,' ').slice(0,450)}));}catch(e){out[key]={unavailable:true,code:e.code||'QUERY_FAILED',databaseCode:e.meta?.code||null};}}
  fs.mkdirSync('.tmp',{recursive:true});const destination='.tmp/neon-load-inspection.json';fs.writeFileSync(destination,JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));
 }finally{await db.$disconnect();}
}
main().catch(e=>{console.error('Database inspection unavailable:',e.code||e.name||'ERROR');process.exitCode=1;});
