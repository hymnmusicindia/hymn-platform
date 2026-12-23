import { cronWorkResponse } from '@/lib/cron/work-response';
import { cronHandler } from '@/lib/cron/runtime';
import { queuePerformanceReports, deliverPerformanceReports } from '@/lib/team/performance-outbox';
export const runtime = 'nodejs';
export const maxDuration = 120;
export const GET = cronHandler('team-performance', async () => {
  const now = new Date();
  const result = { ...await queuePerformanceReports(now), ...await deliverPerformanceReports(now) };
  return cronWorkResponse(result, result.queued > 0 || (result.processed ?? 0) > 0);
});
