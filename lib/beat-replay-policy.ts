export const REPLAY_BIN_SECONDS = 5;
export const REPLAY_MAX_BINS = 720;
export type ReplayBatch = { session: string; seq: number; bins: number[] };
export type ReplayProfile = { bins: number[]; sessions: Record<string, { seq: number; bins: number[]; at: number }> };
export function validReplayBatch(value: unknown): value is ReplayBatch {
  const v = value as ReplayBatch | null;
  return !!v && typeof v.session === 'string' && /^[a-f0-9-]{36}$/i.test(v.session) && Number.isSafeInteger(v.seq) && v.seq > 0 && v.seq < 100000 && Array.isArray(v.bins) && v.bins.length > 0 && v.bins.length <= REPLAY_MAX_BINS && v.bins.every(n => Number.isFinite(n) && n >= 0 && n <= 3600);
}
/** Cumulative, sequenced reports are idempotent, including network retries. */
export function mergeReplayBatch(profile: ReplayProfile, batch: ReplayBatch, now: number, duration: number) {
  const previous = profile.sessions[batch.session];
  if (previous && batch.seq <= previous.seq) return null;
  if (!previous && Object.keys(profile.sessions).length >= 8) return null;
  const length = Math.min(REPLAY_MAX_BINS, Math.ceil(duration / REPLAY_BIN_SECONDS));
  if (batch.bins.length > length) throw Error('Invalid preview positions.');
  if (previous && batch.bins.length < previous.bins.length) throw Error('Listening reports must move forward.');
  const delta = batch.bins.map((n, i) => n - (previous?.bins[i] ?? 0));
  if (delta.some(n => n < -.001)) throw Error('Listening reports must move forward.');
  const seconds = delta.reduce((sum, n) => sum + Math.max(0, n), 0);
  const budget = previous ? Math.min(65, Math.max(0, (now - previous.at) / 1000) + 3) : 45;
  if (seconds > budget) throw Error('Listening report exceeds elapsed playback time.');
  const bins = [...profile.bins], increments: number[] = [];
  for (let i = 0; i < length; i++) {
    const width = Math.min(REPLAY_BIN_SECONDS, duration - i * REPLAY_BIN_SECONDS);
    const before = bins[i] ?? 0;
    // One browser contributes at most twenty repeats per section per UTC day.
    const after = Math.min(width * 21, before + Math.max(0, delta[i] ?? 0));
    bins[i] = after;
    increments[i] = Math.max(0, Math.floor((after + .01) / width) - 1) - Math.max(0, Math.floor((before + .01) / width) - 1);
  }
  return { profile: { bins, sessions: { ...profile.sessions, [batch.session]: { seq: batch.seq, bins: batch.bins, at: now } } }, increments };
}
export function replayColour(repeats: number) {
  return repeats >= 8 ? '#167044' : repeats >= 3 ? '#26965c' : repeats >= 1 ? '#87e6ad' : null;
}
