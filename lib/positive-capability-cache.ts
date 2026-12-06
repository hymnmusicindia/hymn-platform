/** Cache successful schema probes only. Missing capabilities and failures retry immediately. */
export function positiveCapabilityCache(probe: () => Promise<boolean>, ttlMs = 300_000, now = Date.now) {
  let expires = 0;
  let pending: Promise<boolean> | undefined;
  return async () => {
    if (now() < expires) return true;
    if (!pending) {
      pending = Promise.resolve().then(probe).then(found => {
        if (found) expires = now() + ttlMs;
        return found;
      }).finally(() => { pending = undefined; });
    }
    return pending;
  };
}
