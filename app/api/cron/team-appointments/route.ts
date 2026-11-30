import { cronWorkResponse } from '@/lib/cron/work-response';
import { cronHandler } from "@/lib/cron/runtime";
export const GET = cronHandler("team-appointments", runJob);
import { timingSafeEqual } from "node:crypto";
import { processAppointments } from "@/lib/team/appointments";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
async function runJob(request: Request) {
  const expected = Buffer.from(`Bearer ${process.env.CRON_SECRET || ""}`), actual = Buffer.from(request.headers.get("authorization") || "");
  if (!process.env.CRON_SECRET || expected.length !== actual.length || !timingSafeEqual(expected, actual)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  try { const messages = await processAppointments(); return cronWorkResponse({ messages }, messages.some(row => ["SENT", "SKIPPED", "CANCELLED"].includes(row.status))); }
  catch { return Response.json({ error: "Appointment queue unavailable; retry on the next scheduled check." }, { status: 503 }); }
}
