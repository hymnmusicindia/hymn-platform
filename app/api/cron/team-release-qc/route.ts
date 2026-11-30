import { cronWorkResponse } from '@/lib/cron/work-response';
import { cronHandler } from '@/lib/cron/runtime';
import { syncReleaseQcWork, deliverApprovedReleaseQc } from '@/lib/team/release-qc';
export const runtime = 'nodejs';
export const maxDuration = 300;
export const GET = cronHandler('team-release-qc', async () => { const result = { ...await syncReleaseQcWork(), ...await deliverApprovedReleaseQc() }; return cronWorkResponse(result, result.created > 0 || result.sent > 0); });
