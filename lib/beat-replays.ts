import 'server-only';
import { mediaOperationsMode, readHostedReplay, writeHostedReplay } from './media-operations-store';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { createHash } from 'node:crypto';
import { beatWaveform, type BeatWaveformSource } from './beat-waveform';
import { mergeReplayBatch, type ReplayBatch, type ReplayProfile } from './beat-replay-policy';

const cache = new Map<string, { expires: number; bins: number[] }>();
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export async function replayTarget(beatId: number, source: string) {
  const waveform = await beatWaveform(beatId, source as BeatWaveformSource);
  if (!waveform) return null;
  if (waveform.state !== 'ready') throw Error('Waveform is still preparing.');
  const revision = createHash('sha256').update(waveform.etag).digest('hex').slice(0, 24);
  return { key: `beat-replay:v1:${beatId}:${source}:${revision}`, duration: waveform.data.duration, revision };
}
export async function readReplayBins(key: string) {
  const mode=await mediaOperationsMode(), cacheKey=`${mode}:${key}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.bins;
  if(mode==='hosted'){const bins=await readHostedReplay(key);remember(cacheKey,bins);return bins;}
  const row = await prisma.growthEvent.findUnique({ where: { key }, select: { properties: true } });
  const bins = (row?.properties as { bins?: number[] } | null)?.bins ?? [];
  remember(cacheKey, bins); return bins;
}
function remember(key: string, bins: number[]) {
  if (cache.size >= 300) cache.delete(cache.keys().next().value!);
  cache.set(key, { bins, expires: Date.now() + 120000 });
}
/** Existing durable event storage: one aggregate per media revision, one bounded
 * daily contribution per browser. Row locks make parallel tabs/workers additive. */
export async function writeReplayBins(key: string, visitor: string, batch: ReplayBatch, duration: number) {
  if(await mediaOperationsMode()==='hosted'){const bins=await writeHostedReplay(key,visitor,batch,duration);remember(`hosted:${key}`,bins);return bins;}
  const day = new Date().toISOString().slice(0, 10), profileKey = `${key}:visitor:${visitor}`;
  const bins = await prisma.$transaction(async tx => {
    await tx.growthEvent.createMany({ data: [
      { key, event: 'BEAT_REPLAY_AGGREGATE', source: 'beat-store', properties: { bins: [] } },
      { key: profileKey, event: 'BEAT_REPLAY_CONTRIBUTION', source: 'beat-store', properties: { day, bins: [], sessions: {} } }
    ], skipDuplicates: true });
    await tx.$queryRaw`SELECT key FROM growth_events WHERE key IN (${key}, ${profileKey}) ORDER BY key FOR UPDATE`;
    const rows = await tx.growthEvent.findMany({ where: { key: { in: [key, profileKey] } }, select: { key: true, properties: true } });
    const existing = (rows.find(row => row.key === key)?.properties as { bins: number[] }).bins;
    const stored = rows.find(row => row.key === profileKey)?.properties as unknown as ReplayProfile & { day: string };
    const profile = stored.day === day ? stored : { bins: [], sessions: {} };
    const merged = mergeReplayBatch(profile, batch, Date.now(), duration);
    if (!merged) return existing;
    const next = merged.increments.map((delta, i) => Math.min(1000000000, (existing[i] ?? 0) + delta));
    await tx.growthEvent.update({ where: { key: profileKey }, data: { properties: json({ ...merged.profile, day }) } });
    if (merged.increments.some(n => n > 0)) await tx.growthEvent.update({ where: { key }, data: { properties: { bins: next } } });
    return next;
  });
  remember(`legacy:${key}`, bins); return bins;
}
