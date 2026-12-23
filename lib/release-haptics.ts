export type ReleaseHaptic = 'selection' | 'warning' | 'success';
let lastPulse = 0;

/** Optional enhancement. Safari/iOS lacks vibrate; blocked hardware is harmless. */
export function releaseHaptic(kind: ReleaseHaptic) {
  if (typeof window === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  if (document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const now = Date.now();
  if (now - lastPulse < 90) return false;
  try {
    if (window.localStorage.getItem('hymn-release-haptics') === 'off') return false;
  } catch { /* Storage is optional in private browsing. */ }
  try {
    const accepted = navigator.vibrate(kind === 'selection' ? 8 : kind === 'warning' ? 18 : [10, 35, 14]);
    if (accepted) lastPulse = now;
    return accepted;
  } catch { return false; }
}
