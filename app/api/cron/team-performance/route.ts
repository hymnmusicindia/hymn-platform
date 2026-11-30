import { cronWorkResponse } from '@/lib/cron/work-response';
import { cronHandler } from '@/lib/cron/runtime';
import { queuePerformanceReports, deliverPerformanceReports } from '@/lib/team/performance-outbox';
import { queueNightlyPlans, deliverNightlyPlans } from '@/lib/team/nightly-plan';
export const runtime = 'nodejs';
export const maxDuration = 120;
export const GET = cronHandler("team-performance", async () => {
  const now = new Date();
  // An independent weekly-report failure must not block tomorrow's work plan.
  const [performance, nightly] = await Promise.allSettled([
    (async () => ({ ...await queuePerformanceReports(now), ...await deliverPerformanceReports(now) }))(),
    (async () => ({ ...await queueNightlyPlans(now), ...await deliverNightlyPlans(now) }))(),
  ]);
  const body = {
    ...(performance.status === 'fulfilled' ? performance.value : { error: 'Weekly report phase failed.' }),
    nightly: nightly.status === 'fulfilled' ? nightly.value : { error: 'Nightly plan phase failed.' },
  };
  if (performance.status === 'rejected' || nightly.status === 'rejected') return Response.json(body, { status: 503 });
  return cronWorkResponse(body, performance.value.queued > 0 || (performance.value.processed ?? 0) > 0 || nightly.value.queued > 0 || nightly.value.sent > 0);
});
