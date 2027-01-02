import { cronHandler } from '@/lib/cron/runtime';
import { processSupportAutomation } from '@/lib/support-automation';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export const GET=cronHandler('support-automation',async()=>Response.json(await processSupportAutomation(),{headers:{'Cache-Control':'no-store'}}));
