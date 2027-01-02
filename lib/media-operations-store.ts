import 'server-only';
import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { operationsConfigured, operationsPool, operationsRows } from './hostinger-operations';
import { mergeReplayBatch, type ReplayBatch, type ReplayProfile } from './beat-replay-policy';
import type { PlaylistObservation } from './playlist-growth-domain';

export const MEDIA_OPERATIONS_KEY = 'media-observations-v1';
export const PLAYLIST_OBSERVATION = 'SPOTIFY_PLAYLIST_OBSERVATION';
export const PLAYLIST_BACKOFF = 'SPOTIFY_PLAYLIST_RATE_LIMIT';
export function operationsJson<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
/** No fallback after cutover: an outage must never create two writable histories. */
export async function mediaOperationsMode(): Promise<'legacy'|'hosted'> {
  if (!operationsConfigured()) return 'legacy';
  const rows = await operationsRows<{value_json:string}>('SELECT value_json FROM hymn_operations_state WHERE state_key=?',[MEDIA_OPERATIONS_KEY]);
  if (!rows.length) return 'legacy';
  const state=operationsJson<{phase:string}>(rows[0].value_json);
  if (state.phase==='ready') return 'hosted';
  throw Error('Media observations are temporarily paused for verified migration.');
}
export async function readHostedReplay(key:string) {
  const rows=await operationsRows<{value_json:unknown}>('SELECT value_json FROM hymn_replay_profiles WHERE profile_key=?',[key]);
  return rows.length ? operationsJson<{bins:number[]}>(rows[0].value_json).bins : [];
}
/** Aggregate first, then contributor: every writer locks in the same order. */
export async function writeHostedReplay(key:string,visitor:string,batch:ReplayBatch,duration:number) {
  const pool=await operationsPool(),conn=await pool.getConnection();
  const day=new Date().toISOString().slice(0,10),profileKey=`${key}:visitor:${visitor}`;
  try {
    await conn.beginTransaction();
    for(const [id,value] of [[key,{bins:[]}],[profileKey,{day,bins:[],sessions:{}}]] as const)
      await conn.execute('INSERT INTO hymn_replay_profiles(profile_key,value_json) VALUES (?,?) ON DUPLICATE KEY UPDATE profile_key=VALUES(profile_key)',[id,JSON.stringify(value)]);
    const [rows]=await conn.execute<RowDataPacket[]>('SELECT profile_key,value_json FROM hymn_replay_profiles WHERE profile_key IN (?,?) FOR UPDATE',[key,profileKey]);
    const existing=operationsJson<{bins:number[]}>(rows.find(r=>r.profile_key===key)!.value_json).bins;
    const stored=operationsJson<ReplayProfile & {day:string}>(rows.find(r=>r.profile_key===profileKey)!.value_json);
    const merged=mergeReplayBatch(stored.day===day?stored:{bins:[],sessions:{}},batch,Date.now(),duration);
    if(!merged){await conn.commit();return existing;}
    const next=merged.increments.map((delta,i)=>Math.min(1000000000,(existing[i]??0)+delta));
    await conn.execute('UPDATE hymn_replay_profiles SET value_json=? WHERE profile_key=?',[JSON.stringify({...merged.profile,day}),profileKey]);
    if(merged.increments.some(n=>n>0))await conn.execute('UPDATE hymn_replay_profiles SET value_json=? WHERE profile_key=?',[JSON.stringify({bins:next}),key]);
    await conn.commit();return next;
  } catch(error){await conn.rollback();throw error;} finally{conn.release();}
}
export async function hostedPlaylistHistory(listingId:number) {
  const rows=await operationsRows<{value_json:unknown}>('SELECT value_json FROM hymn_playlist_observations WHERE listing_id=? AND action=? ORDER BY created_at DESC,observation_key DESC LIMIT 400',[listingId,PLAYLIST_OBSERVATION]);
  return rows.map(row=>({metadata:operationsJson<PlaylistObservation>(row.value_json)}));
}
export async function hostedPlaylistBackoff() {
  const rows=await operationsRows<{value_json:unknown}>('SELECT value_json FROM hymn_playlist_observations WHERE action=? ORDER BY created_at DESC,observation_key DESC LIMIT 1',[PLAYLIST_BACKOFF]);
  return rows.length?{metadata:operationsJson<{retryAt?:string}>(rows[0].value_json)}:null;
}
export async function hostedPlaylistRecent(cutoff:Date) {
  return (await operationsRows<{listing_id:number}>('SELECT DISTINCT listing_id FROM hymn_playlist_observations WHERE action=? AND created_at>=? AND listing_id IS NOT NULL',[PLAYLIST_OBSERVATION,cutoff])).map(row=>({entityId:String(row.listing_id)}));
}
export async function writeHostedPlaylist(input:{action:string;entityId?:string;metadata:unknown}) {
  await (await operationsPool()).execute('INSERT INTO hymn_playlist_observations(observation_key,listing_id,action,value_json,created_at) VALUES (?,?,?,?,?)',[randomUUID(),input.entityId?Number(input.entityId):null,input.action,JSON.stringify(input.metadata),new Date()]);
}
