import { prisma } from '../lib/prisma';
import { operationsConfigured, operationsPool, operationsRows } from '../lib/hostinger-operations';
import { writeOperationsConversion } from '../lib/conversion-hostinger';

/** One-time, resumable COPY. Never deletes or rewrites the source history. */
async function main() {
  if (!operationsConfigured()) throw Error('Configure the Hostinger operations database first.');
  const pool=await operationsPool();
  const state=await operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='conversion-history-copy'");
  let lastId=state[0]&&!process.argv.includes('--from-start')?String(JSON.parse(state[0].value_json).lastId||''):'', copied=0;
  const limits=await prisma.securityRateLimit.findMany({where:{expiresAt:{gt:new Date()}},take:10000});
  for(const row of limits)await pool.execute('INSERT IGNORE INTO hymn_rate_limits(key_hash,count,expires_at) VALUES (?,?,?)',[row.keyHash,row.count,row.expiresAt.getTime()]);
  for (let batch=0;batch<200;batch++) {
    const rows=await prisma.growthEvent.findMany({where:{id:{gt:lastId},event:{startsWith:'conversion_'}},orderBy:{id:'asc'},take:500});
    for (const row of rows) {
      const props=row.properties as Record<string,unknown>|null;
      if(typeof props?.service==='string')await writeOperationsConversion({key:row.key,event:row.event,source:row.source==='server'?'server':'client',userId:row.userId,session:typeof props.session==='string'?props.session:undefined,service:props.service,device:typeof props.device==='string'?props.device:'unknown',amountMinor:typeof props.amountMinor==='number'?props.amountMinor:0,currency:typeof props.currency==='string'?props.currency:'INR',createdAt:row.createdAt});
      lastId=row.id;copied++;
    }
    await pool.execute(`INSERT INTO hymn_operations_state(state_key,value_json,updated_at) VALUES ('conversion-history-copy',?,?)
      ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=VALUES(updated_at)`,[JSON.stringify({lastId,complete:rows.length<500}),Date.now()]);
    if(rows.length<500){console.log(JSON.stringify({complete:true,copied,lastId}));return;}
  }
  console.log(JSON.stringify({complete:false,copied,lastId,resume:true}));
}
main().catch(()=>{console.error('History copy failed; source data is intact. Resume this script after checking database connectivity.');process.exitCode=1;}).finally(async()=>{await prisma.$disconnect();if(operationsConfigured())await(await operationsPool()).end();});
