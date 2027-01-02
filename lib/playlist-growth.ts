import { mediaOperationsMode, hostedPlaylistHistory, hostedPlaylistBackoff, hostedPlaylistRecent, writeHostedPlaylist } from './media-operations-store';
import type { Prisma } from '@prisma/client';
import { prisma } from "@/lib/prisma";
import { getSpotifyAccessToken } from "@/lib/spotify";
import { playlistGrowthMonths, type PlaylistObservation } from "@/lib/playlist-growth-domain";

const entity = "playlist_spotify_metrics";
const action = "SPOTIFY_PLAYLIST_OBSERVATION";
const count = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

export async function readPlaylistGrowth(listingId: number) {
  const rows = await mediaOperationsMode()==='hosted' ? await hostedPlaylistHistory(listingId) : await prisma.auditLog.findMany({ where:{entity,entityId:String(listingId),action},orderBy:{createdAt:"desc"},take:400,select:{metadata:true} });
  const observations = rows.map(row=>row.metadata as PlaylistObservation | null).filter((row):row is PlaylistObservation=>Boolean(row && typeof row.at === "string" && typeof row.status === "string"));
  return {months:playlistGrowthMonths(observations),status:observations[0]?.status ?? "AWAITING_FIRST_SYNC",asOf:observations[0]?.at ?? null};
}

/** Runs inside the existing leased cron job. Bounded daily metadata reads, never audio. */
export async function collectPlaylistGrowth() {
  if (!process.env.SPOTIFY_CLIENT_ID || !process.env.SPOTIFY_CLIENT_SECRET) return {status:"NOT_CONFIGURED",collected:0};
  const hosted=await mediaOperationsMode()==='hosted';
  const save=async(data:{action:string;entityId?:string;metadata:Prisma.InputJsonObject})=>{
    // A collector started before the cutover must not append to the old history afterwards.
    if((await mediaOperationsMode()==='hosted')!==hosted)throw Error('Observation storage changed; retry collection.');
    return hosted?writeHostedPlaylist(data):prisma.auditLog.create({data:{...data,actorType:'system',entity}});
  };
  const backoff = hosted ? await hostedPlaylistBackoff() : await prisma.auditLog.findFirst({where:{entity,action:"SPOTIFY_PLAYLIST_RATE_LIMIT"},orderBy:{createdAt:"desc"},select:{metadata:true}});
  const retryAt = (backoff?.metadata as {retryAt?:string}|null)?.retryAt;
  if(retryAt && new Date(retryAt).getTime()>Date.now())return {status:"RATE_LIMITED",collected:0};
  const cutoff = new Date(Date.now()-24*60*60*1000);
  const recent = hosted ? await hostedPlaylistRecent(cutoff) : await prisma.auditLog.findMany({where:{entity,action,createdAt:{gte:cutoff}},select:{entityId:true}});
  const seen = [...new Set(recent.flatMap(row=>row.entityId && /^\d+$/.test(row.entityId) ? [Number(row.entityId)] : []))];
  const listings = await prisma.playlistReviewListing.findMany({where:{status:"APPROVED",id:{notIn:seen}},orderBy:{id:"asc"},take:20,select:{id:true,playlistUrl:true}});
  if (!listings.length) return {status:"UP_TO_DATE",collected:0};
  let token: string;
  try { token = await getSpotifyAccessToken(); }
  catch { return {status:"AUTH_REQUIRED",collected:0}; }
  let collected=0;
  for (const listing of listings) {
    let playlistId: string | undefined;
    try {const url=new URL(listing.playlistUrl);if(url.protocol==="https:" && url.hostname==="open.spotify.com") playlistId=url.pathname.match(/^\/(?:intl-[a-z]+\/)?playlist\/([A-Za-z0-9]{22})\/?$/)?.[1];}catch{}
    if (!playlistId) continue;
    try {
      const response=await fetch(`https://api.spotify.com/v1/playlists/${playlistId}?fields=followers(total),items(total),tracks(total)`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(8000)});
      // Stop immediately on rate limiting; no alternate provider or scrape fallback.
      if(response.status===429) {
        const delay = Number(response.headers.get("retry-after") || 60);
        const seconds = Number.isFinite(delay) && delay>0 ? Math.max(60,delay) : 60;
        await save({action:"SPOTIFY_PLAYLIST_RATE_LIMIT",metadata:{retryAt:new Date(Date.now()+Math.min(seconds,604800)*1000).toISOString()}});
        return {status:"RATE_LIMITED",collected};
      }
      if(response.status===401) return {status:"AUTH_REQUIRED",collected};
      const body=response.ok ? await response.json() : null;
      const followers=count(body?.followers?.total), tracks=count(body?.items?.total ?? body?.tracks?.total);
      const status=response.ok ? (followers!==null || tracks!==null ? "AVAILABLE" : "METRICS_UNAVAILABLE") : response.status===403 ? "ACCESS_RESTRICTED" : "UNAVAILABLE";
      await save({action,entityId:String(listing.id),metadata:{at:new Date().toISOString(),followers,tracks,status}});
      collected++;
    } catch { return {status:"RETRY_LATER",collected}; }
  }
  return {status:"COMPLETE",collected};
}
