import type { StorefrontBeat } from './beat-store';
export type ListeningRecord = { seconds: number; bins: number[] };
export function recordListening(previous: ListeningRecord | undefined, from: number, to: number, wallSeconds: number): ListeningRecord | null {
  const delta = to - from;
  if (![from,to,wallSeconds].every(Number.isFinite) || from < 0 || delta <= 0 || delta > Math.min(2.5, wallSeconds + .25)) return null;
  const bins = [...(previous?.bins ?? [])];
  for (let cursor = from; cursor < to;) {
    const index = Math.floor(cursor / 5);
    if (index >= 720) break;
    const end = Math.min(to, (index + 1) * 5);
    bins[index] = (bins[index] ?? 0) + end - cursor; cursor = end;
  }
  return { seconds: (previous?.seconds ?? 0) + delta, bins };
}
export function replayPeak(record?: ListeningRecord) {
  if (!record) return null;
  let index = -1, maximum = 7;
  record.bins.forEach((seconds, i) => { if (seconds > maximum) { maximum = seconds; index = i; } });
  return index < 0 ? null : { start: index * 5, end: (index + 1) * 5 };
}
export function relatedBeats(active: StorefrontBeat, beats: StorefrontBeat[]) {
  return beats.filter(beat => beat.id !== active.id && (beat.previewUrl || beat.fileUrl)).map(beat => {
    const genre = !!active.genre && beat.genre === active.genre;
    const tempo = active.bpm > 0 && beat.bpm > 0 && Math.abs(active.bpm - beat.bpm) <= 12;
    const key = !!active.keySignature && beat.keySignature === active.keySignature;
    const producer = beat.producerId === active.producerId;
    return { beat, score: Number(genre)*4 + Number(tempo)*3 + Number(key)*2 + Number(producer), reason: genre && tempo ? 'Similar genre & tempo' : genre ? 'Similar genre' : tempo ? 'Close in tempo' : key ? 'Same musical key' : producer ? 'More from this producer' : 'Explore a different sound' };
  }).sort((a,b) => b.score-a.score || a.beat.id-b.beat.id).slice(0,4);
}
