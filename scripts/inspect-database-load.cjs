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
  for(const [key,sql]of Object.entries(queries)){try{out[key]=await read(sql);if(key==='topQueries')out[key]=out[key].map(({query,...rest})=>({...rest,pattern:query.replace(/'(?:''|[^'])*'/g,'?').replace(/\b\d+\b/g,'?').replace(/\s+/g,' ').slice(0,450)}));}catch(e){out[key]={unavailable:true,code:e.code||'QUERY_FAILED',databaseCode:e.meta?.code||null};}}
  fs.mkdirSync('.tmp',{recursive:true});const destination='.tmp/neon-load-inspection.json';fs.writeFileSync(destination,JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));
 }finally{await db.$disconnect();}
}
main().catch(e=>{console.error('Database inspection unavailable:',e.code||e.name||'ERROR');process.exitCode=1;});
