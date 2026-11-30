import { cronWorkResponse } from '@/lib/cron/work-response';
import { cronHandler } from "@/lib/cron/runtime";
import { dispatchTeamPush } from "@/lib/team/push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function runJob() {
  try { const result = await dispatchTeamPush(); return cronWorkResponse(result, result.enabled === true && (result.sent > 0 || (result.claimed ?? 0) > 0)); }
  catch { return Response.json({ error: "Team push queue unavailable; retry on the next scheduled check." }, { status: 503 }); }
}

export const GET = cronHandler("team-push", runJob);
