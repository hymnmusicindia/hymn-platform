/** Quiet queues use the registry cadence. A worker that actually made progress
 * can drain a bounded backlog promptly without waking an idle database forever. */
export function cronWorkResponse(body: unknown, madeProgress: boolean, retryAfterSeconds = 0) {
  const retry = Number.isFinite(retryAfterSeconds) ? Math.max(0, Math.min(86400, retryAfterSeconds)) : 0;
  return Response.json(body, { headers: {
    ...(madeProgress ? { "X-HYMN-Cron-Continue-After": String(Math.max(60, retry)) } : {}),
    ...(retry > 0 ? { "Retry-After": String(Math.ceil(retry)) } : {})
  } });
}
