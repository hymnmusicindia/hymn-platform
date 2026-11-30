"use client";
import { useEffect, useRef, useState } from 'react';
import type { ListeningRecord } from '@/lib/beat-listening';
type Snapshot = { key: string; bins: number[]; status: 'loading' | 'ready' | 'unavailable' };
function validResponse(value: unknown): value is { bins: number[]; revision: string } {
  const data = value as { bins?: unknown; revision?: unknown } | null;
  return !!data && typeof data.revision === 'string' && /^[a-f0-9]{24}$/.test(data.revision) && Array.isArray(data.bins) && data.bins.length <= 720 && data.bins.every(n => Number.isInteger(n) && n >= 0 && n <= 1000000000);
}
/** No idle polling. One read on selection; cumulative reports at most every
 * thirty seconds while audible listening changes, plus best-effort exit flush. */
export function useBeatReplays(beatId: number | null, source: string, record?: ListeningRecord) {
  const key = `${beatId}:${source}`, latest = useRef(new Map<string, ListeningRecord | undefined>());
  latest.current.set(key, record);
  const [snapshot, setSnapshot] = useState<Snapshot>({ key: '', bins: [], status: 'loading' });
  useEffect(() => {
    if (!beatId) return;
    const records = latest.current;
    let live = true, revision = '', seq = 0, sending = false, lastSeconds = 0, attempts = 0, loading = false, retryLoad = false;
    let baseline = [...(records.get(key)?.bins ?? [])], baselineSeconds = records.get(key)?.seconds ?? 0;
    const session = crypto.randomUUID(), controller = new AbortController();
    const url = `/api/beats/${beatId}/replays?source=${source}`;
    setSnapshot({ key, bins: [], status: 'loading' });
    const load = () => {
      loading = true; attempts++;
      void fetch(url, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' }).then(async response => {
      retryLoad = response.status >= 500 || response.status === 202;
      const data: unknown = await response.json();
      if (!response.ok || !validResponse(data)) throw Error('Unavailable');
      revision = data.revision;
      baseline = [...(records.get(key)?.bins ?? [])]; baselineSeconds = records.get(key)?.seconds ?? 0;
      if (live) setSnapshot({ key, bins: data.bins, status: 'ready' });
    }).catch(error => { if (error instanceof TypeError) retryLoad = true; if (live) setSnapshot({ key, bins: [], status: 'unavailable' }); }).finally(() => { loading = false; });
    };
    load();
    const flush = () => {
      const current = records.get(key);
      const seconds = (current?.seconds ?? 0) - baselineSeconds;
      if (sending || !current || seconds - lastSeconds < 1) return;
      if (!revision) { if (live && retryLoad && attempts < 3 && !loading) load(); return; }
      const bins = current.bins.map((n, i) => Math.round(Math.max(0, (n ?? 0) - (baseline[i] ?? 0)) * 100) / 100);
      // Fill sparse positions explicitly; JSON nulls are not valid time samples.
      const dense = Array.from({ length: bins.length }, (_, i) => bins[i] ?? 0);
      sending = true;
      void fetch(url, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session, seq: ++seq, bins: dense, revision }) }).then(async response => {
        const data: unknown = await response.json();
        if (response.ok && validResponse(data)) {
          lastSeconds = seconds;
          if (live) setSnapshot({ key, bins: data.bins, status: 'ready' });
        } else if (response.status === 409) {
          revision = '';
          retryLoad = false;
          if (live) setSnapshot({ key, bins: [], status: 'unavailable' });
        }
      }).catch(() => { /* A later cumulative batch retries without double counting. */ }).finally(() => { sending = false; });
    };
    const timer = setInterval(flush, 30000);
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush); document.addEventListener('visibilitychange', hidden);
    return () => { flush(); records.delete(key); live = false; controller.abort(); clearInterval(timer); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hidden); };
  // Sampling updates a ref; restarting this effect on each sample would discard
  // the cumulative report and manufacture new sessions.
  }, [beatId, source, key]);
  return snapshot.key === key ? snapshot : { key, bins: [], status: 'loading' as const };
}
