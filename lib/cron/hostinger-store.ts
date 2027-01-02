import 'server-only';
import { operationsPool, operationsRows } from '../hostinger-operations';
import type { ResultSetHeader } from 'mysql2';

let bridgeUntil:number|undefined;
/** During cutover new workers acquire both stores. This prevents overlapping
 * an old deployment that still holds a PostgreSQL-only 10-minute lease. */
export async function hostedCronNeedsBridge() {
  if(bridgeUntil===undefined){
    const pool=await operationsPool(),until=Date.now()+12*60000;
    await pool.execute("INSERT IGNORE INTO hymn_operations_state(state_key,value_json,updated_at) VALUES ('cron-storage-bridge',?,?)",[JSON.stringify({until}),Date.now()]);
    const [row]=await operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='cron-storage-bridge'");
    bridgeUntil=Number(JSON.parse(row.value_json).until);
    if(!Number.isFinite(bridgeUntil))throw Error('Invalid scheduler cutover state.');
  }
  return Date.now()<bridgeUntil;
}

export async function acquireHostedCron(key:string, runId:string, manual:boolean) {
  const conn=await (await operationsPool()).getConnection(), now=Date.now();
  try {
    await conn.beginTransaction();
    await conn.execute('INSERT INTO hymn_cron_leases(lease_key,run_id,leased_until) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE lease_key=VALUES(lease_key)',[key,'unclaimed']);
    const [result]=await conn.execute<ResultSetHeader>(`UPDATE hymn_cron_leases SET run_id=?,leased_until=?
      WHERE lease_key=? AND (leased_until<? OR (?=1 AND run_id LIKE 'completed:%'))`,[runId,now+600000,key,now,manual?1:0]);
    await conn.commit(); return result.affectedRows===1;
  } catch(error) { await conn.rollback(); throw error; } finally {conn.release();}
}
export async function recordHostedCron(id:string, action:string, metadata:Record<string,unknown>) {
  await (await operationsPool()).execute(`INSERT INTO hymn_cron_records(record_key,entity_id,action,metadata,created_at) VALUES (?,?,?,?,?)
    ON DUPLICATE KEY UPDATE metadata=VALUES(metadata),created_at=VALUES(created_at)`,[`${id}:${action}`,id,action,JSON.stringify(metadata),new Date()]);
}
export async function releaseHostedCron(key:string, runId:string, nextDelay:number|undefined) {
  await (await operationsPool()).execute('UPDATE hymn_cron_leases SET run_id=?,leased_until=? WHERE lease_key=? AND run_id=?',
    [nextDelay===undefined?runId:`completed:${runId}`,Date.now()+(nextDelay??0),key,runId]);
}
export async function hostedCronHealth() {
  const records=await operationsRows<{entity_id:string;action:string;metadata:Record<string,unknown>|string;created_at:Date;age_seconds:number}>(
    'SELECT entity_id,action,metadata,created_at,TIMESTAMPDIFF(SECOND,created_at,UTC_TIMESTAMP()) AS age_seconds FROM hymn_cron_records');
  const leases=await operationsRows<{lease_key:string;run_id:string;leased_until:number}>('SELECT * FROM hymn_cron_leases');
  return {records:records.map(row=>({...row,metadata:typeof row.metadata==='string'?JSON.parse(row.metadata):row.metadata})),
    leases:leases.map(row=>({leaseKey:row.lease_key,leasedUntil:new Date(Number(row.leased_until)),running:Number(row.leased_until)>Date.now()&&!row.run_id.startsWith('completed:'),waiting:Number(row.leased_until)>Date.now()&&row.run_id.startsWith('completed:')}))};
}
