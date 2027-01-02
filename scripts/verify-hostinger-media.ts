import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { operationsPool, operationsRows } from '../lib/hostinger-operations';
import { readHostedReplay, writeHostedReplay, hostedPlaylistHistory, writeHostedPlaylist, hostedPlaylistRecent } from '../lib/media-operations-store';
import { playlistGrowthMonths } from '../lib/playlist-growth-domain';

/** Real MySQL transactions, fixture keys only. No Spotify, email, customer or payment mutations. */
async function main(){
  const pool=await operationsPool(),key=`verify-media:${randomUUID()}`,listingId=-Math.floor(Math.random()*1000000000)-1,session=randomUUID();
  const batch={session,seq:1,bins:[10]};
  try {
    await Promise.all(Array.from({length:12},()=>writeHostedReplay(key,'same-browser',batch,20)));
    assert.equal((await readHostedReplay(key))[0],1,'Concurrent retries must count once.');
    await Promise.all(Array.from({length:8},(_,i)=>writeHostedReplay(key,`browser-${i}`,{session:randomUUID(),seq:1,bins:[10]},20)));
    assert.equal((await readHostedReplay(key))[0],9,'Independent listeners must be additive.');
    await assert.rejects(writeHostedReplay(key,'same-browser',{session,seq:2,bins:[2]},20),/forward/);
    await assert.rejects(writeHostedReplay(key,'invalid-new',{session:randomUUID(),seq:1,bins:[50]},20),/elapsed/);
    assert.equal((await readHostedReplay(key))[0],9,'Rejected transactions must leave the aggregate unchanged.');
    assert.equal((await operationsRows('SELECT profile_key FROM hymn_replay_profiles WHERE profile_key=?',[`${key}:visitor:invalid-new`])).length,0,'Invalid new contributions roll back inserted profiles.');
    assert.deepEqual(await readHostedReplay(`${key}:different-audio`),[],'New media revisions have separate highlights.');
    await pool.execute('UPDATE hymn_replay_profiles SET value_json=? WHERE profile_key=?',[JSON.stringify({day:'2000-01-01',bins:[105],sessions:{}}),`${key}:visitor:same-browser`]);
    await writeHostedReplay(key,'same-browser',batch,20);assert.equal((await readHostedReplay(key))[0],10,'Daily contribution state resets safely.');
    const cappedKey=`${key}:cap`,capProfile=`${cappedKey}:visitor:same`;
    await writeHostedReplay(cappedKey,'same',{session:randomUUID(),seq:1,bins:[5]},20);
    await pool.execute('UPDATE hymn_replay_profiles SET value_json=? WHERE profile_key=?',[JSON.stringify({day:new Date().toISOString().slice(0,10),bins:[104],sessions:{}}),capProfile]);
    await writeHostedReplay(cappedKey,'same',{session:randomUUID(),seq:1,bins:[40]},20);assert.equal((await readHostedReplay(cappedKey))[0],1,'Daily cap allows only the final remaining repeat.');
    await writeHostedReplay(cappedKey,'same',{session:randomUUID(),seq:1,bins:[40]},20);assert.equal((await readHostedReplay(cappedKey))[0],1,'Daily contribution cannot exceed the cap.');
    const unicode=`${key}:音楽`;await writeHostedReplay(unicode,'listener',{session:randomUUID(),seq:1,bins:[10]},20);assert.equal((await readHostedReplay(unicode))[0],1);
    for(const metadata of [{at:'2026-10-31T00:00:00Z',followers:100,tracks:10,status:'AVAILABLE'},{at:'2026-12-31T00:00:00Z',followers:0,tracks:null,status:'AVAILABLE'}])
      await writeHostedPlaylist({action:'SPOTIFY_PLAYLIST_OBSERVATION',entityId:String(listingId),metadata});
    const history=await hostedPlaylistHistory(listingId),months=playlistGrowthMonths(history.map(row=>row.metadata));
    assert.deepEqual(months.map(row=>row.month),['2026-10','2026-12']);assert.equal(months[1].followers,0);assert.equal(months[1].tracks,null);
    assert((await hostedPlaylistRecent(new Date(Date.now()-60000))).some(row=>row.entityId===String(listingId)));
    console.log('PASS real Hostinger MySQL: 12 duplicate writers, 8 additive listeners, decreasing/over-budget rollback, daily reset/cap, Unicode, audio isolation, zero/null playlist counts, missing-month preservation and recent-sync lookup.');
  }finally{
    await pool.execute('DELETE FROM hymn_replay_profiles WHERE profile_key LIKE ?',[`${key}%`]);
    await pool.execute('DELETE FROM hymn_playlist_observations WHERE listing_id=?',[listingId]);await pool.end();
  }
}
main().catch(error=>{console.error({test:'media-operations',code:error?.code||'unknown',message:error?.code==='ERR_ASSERTION'?error.message:undefined});process.exitCode=1;});
