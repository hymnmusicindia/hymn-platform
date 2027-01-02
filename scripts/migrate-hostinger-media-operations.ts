import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { prisma } from '../lib/prisma';
import { operationsPool, operationsRows } from '../lib/hostinger-operations';
import { MEDIA_OPERATIONS_KEY, PLAYLIST_OBSERVATION, PLAYLIST_BACKOFF, operationsJson } from '../lib/media-operations-store';

/** Deploy the guarded readers/writers FIRST. Copy, verify, then activate; never delete Neon history.
 * A failed run leaves observations paused and is safe to resume. Never rerun an active cutover.
 */
export async function migrateHostingerMediaOperations() {
  const pool=await operationsPool(),lock=await pool.getConnection();
  try {
    const [claim]=await lock.query<import('mysql2').RowDataPacket[]>("SELECT GET_LOCK('hymn-media-copy-v1',0) AS claimed");
    assert.equal(Number(claim[0].claimed),1,'Another copy is already running.');
    const state=await operationsRows<{value_json:string}>('SELECT value_json FROM hymn_operations_state WHERE state_key=?',[MEDIA_OPERATIONS_KEY]);
    const prior=state[0]?operationsJson<{phase:string;pausedAt:number}>(state[0].value_json):null;
    if(prior?.phase==='ready'){console.log('Already active; source history was not copied over live observations.');return;}
    assert(!prior||prior.phase==='copying','Unexpected migration state: inspect before continuing.');
    const pausedAt=prior?.pausedAt||Date.now();
    await pool.execute('INSERT INTO hymn_operations_state(state_key,value_json,updated_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=VALUES(updated_at)',[MEDIA_OPERATIONS_KEY,JSON.stringify({phase:'copying',pausedAt}),Date.now()]);
    console.log('Observation writes paused; draining in-flight legacy transactions.');
    // New playlist saves recheck the marker. Replay transactions have a five-second default timeout.
    const drain=60000-(Date.now()-pausedAt);if(drain>0)await pause(drain);
    let replayCursor='',auditCursor=0,replays=0,observations=0;
    const replayWhere={event:{in:['BEAT_REPLAY_AGGREGATE','BEAT_REPLAY_CONTRIBUTION']}};
    const auditWhere={entity:'playlist_spotify_metrics',action:{in:[PLAYLIST_OBSERVATION,PLAYLIST_BACKOFF]}};
    for(;;){
      const rows=await prisma.growthEvent.findMany({where:{...replayWhere,id:{gt:replayCursor}},orderBy:{id:'asc'},take:250});
      for(const row of rows){
        await pool.execute('INSERT INTO hymn_replay_profiles(profile_key,value_json) VALUES (?,?) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json)',[row.key,JSON.stringify(row.properties)]);
        const saved=await operationsRows<{value_json:unknown}>('SELECT value_json FROM hymn_replay_profiles WHERE profile_key=?',[row.key]);
        assert.deepEqual(operationsJson(saved[0].value_json),row.properties,'Replay copy did not match.');
        replayCursor=row.id;replays++;
      }
      if(rows.length<250)break;
    }
    for(;;){
      const rows=await prisma.auditLog.findMany({where:{...auditWhere,id:{gt:auditCursor}},orderBy:{id:'asc'},take:250});
      for(const row of rows){
        const listingId=row.entityId&&/^\d+$/.test(row.entityId)?Number(row.entityId):null;
        await pool.execute('INSERT INTO hymn_playlist_observations(observation_key,listing_id,action,value_json,created_at) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE listing_id=VALUES(listing_id),action=VALUES(action),value_json=VALUES(value_json),created_at=VALUES(created_at)',[`legacy:${row.id}`,listingId,row.action,JSON.stringify(row.metadata),row.createdAt]);
        const saved=await operationsRows<{value_json:unknown;created_at:Date;listing_id:number|null;action:string}>('SELECT value_json,created_at,listing_id,action FROM hymn_playlist_observations WHERE observation_key=?',[`legacy:${row.id}`]);
        assert.deepEqual(operationsJson(saved[0].value_json),row.metadata,'Playlist copy did not match.');
        assert.equal(saved[0].created_at.getTime(),row.createdAt.getTime());assert.equal(saved[0].listing_id,listingId);assert.equal(saved[0].action,row.action);
        auditCursor=row.id;observations++;
      }
      if(rows.length<250)break;
    }
    assert.equal(await prisma.growthEvent.count({where:replayWhere}),replays,'Source changed during replay copy.');
    assert.equal(await prisma.auditLog.count({where:auditWhere}),observations,'Source changed during playlist copy.');
    const targetReplays=await operationsRows<{n:number}>('SELECT COUNT(*) AS n FROM hymn_replay_profiles');
    const targetObservations=await operationsRows<{n:number}>("SELECT COUNT(*) AS n FROM hymn_playlist_observations WHERE observation_key LIKE 'legacy:%'");
    assert.equal(Number(targetReplays[0].n),replays,'Unexpected target replay rows; inspect before activation.');
    assert.equal(Number(targetObservations[0].n),observations,'Unexpected target playlist rows; inspect before activation.');
    await pool.execute('UPDATE hymn_operations_state SET value_json=?,updated_at=? WHERE state_key=?',[JSON.stringify({phase:'ready',pausedAt,verifiedAt:new Date().toISOString(),replays,observations}),Date.now(),MEDIA_OPERATIONS_KEY]);
    console.log(JSON.stringify({active:true,replays,observations,sourcePreserved:true}));
  }finally{await lock.query("SELECT RELEASE_LOCK('hymn-media-copy-v1')");lock.release();}
}
if(process.env.HYMN_MEDIA_MIGRATION_TEST!=='true')migrateHostingerMediaOperations().catch(error=>{console.error({migration:'paused-not-activated',code:error?.code||'verification_failed',message:error?.code==='ERR_ASSERTION'?error.message:undefined});process.exitCode=1;}).finally(async()=>{await prisma.$disconnect();await(await operationsPool()).end();});
