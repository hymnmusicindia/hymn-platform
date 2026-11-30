import "server-only";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { CRON_JOBS, cronEnabled, cronHasFailures, cronNextRunAt, type CronJobId } from "./registry";

// Bounded by the registered job IDs. These hints never replace durable exclusion.
const localDue = new Map<string, number>();
const localRunning = new Set<string>();
function skipped(id: string, reason: string, seconds?: number) {
  return Response.json({ success: true, skipped: reason, job: id }, { headers: {
    "Cache-Control": "no-store",
    ...(seconds ? { "X-HYMN-Cron-Continue-After": String(Math.max(15, Math.ceil(seconds))) } : {})
  } });
}

export function authorizedCron(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** No Promise.race timeout: releasing a lease while work still runs is unsafe.
 * Individual I/O and service loops own their deadlines. Lease exceeds maxDuration. */
export function cronHandler(id: CronJobId, handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    if (!authorizedCron(request)) return Response.json({ error: "Unauthorized." }, { status: 401 });
    const job = CRON_JOBS.find(job => job.id === id)!;
    if (!cronEnabled(job)) return Response.json({ success: true, skipped: "disabled", job: id }, { headers: { "Cache-Control": "no-store" } });
    const runId = randomUUID(), key = `cron-runtime:${id}`, started = Date.now();
    // Only a caller with the cron credential can request explicit recovery.
    const manual = request.headers.get("x-hymn-cron-mode") === "manual" ||
      (id === "distribution-automation" && ["releaseId", "recoverReviewVersion"].some(key => new URL(request.url).searchParams.has(key))) ||
      (id === "team-briefings" && new URL(request.url).searchParams.has("emailLogId")) ||
      (id === "release-emails" && ["releaseId", "subscriptionReceiptLogId"].some(key => new URL(request.url).searchParams.has(key)));
    if (localRunning.has(id)) return skipped(id, "already_running");
    if (!manual && (localDue.get(id) ?? 0) > started) return skipped(id, "not_due", ((localDue.get(id) ?? started) - started) / 1000);
    localRunning.add(id);
    let acquired = false, nextDelay: number | undefined;
    try {
      const rows = await prisma.$queryRaw<Array<{ run_id: string }>>`
        INSERT INTO cron_leases (lease_key, run_id, leased_until, updated_at)
        VALUES (${key}, ${runId}, NOW() + INTERVAL '10 minutes', NOW())
        ON CONFLICT (lease_key) DO UPDATE SET run_id=EXCLUDED.run_id, leased_until=EXCLUDED.leased_until, updated_at=NOW()
        WHERE cron_leases.leased_until < NOW()
          OR (${manual} AND cron_leases.run_id LIKE 'completed:%') RETURNING run_id`;
      acquired = rows[0]?.run_id === runId;
      if (!acquired) return skipped(id, manual ? "already_running" : "not_due_or_running");
      // Fail closed if the durable start record cannot be written.
      await prisma.auditLog.create({ data: { actorType: "system", action: "CRON_RUN_STARTED", entity: "cron_job", entityId: id, metadata: { runId, source: request.headers.get("x-hymn-cron-source")?.slice(0, 60) ?? "external" } } });
      const response = await handler(request);
      let body: unknown;
      try { body = await response.clone().json(); } catch { body = { error: "Job returned a non-JSON result." }; }
      const failed = !response.ok || cronHasFailures(body);
      // Store counts/state only, never recipient lists, tokens or provider payloads.
      await prisma.auditLog.create({ data: { actorType: "system", action: "CRON_RUN_FINISHED", entity: "cron_job", entityId: id, metadata: { runId, state: failed ? "failed" : "completed", httpStatus: response.status, durationMs: Date.now() - started, disabled: !!body && typeof body === "object" && ((body as { enabled?: boolean }).enabled === false || (body as { skipped?: string }).skipped === "disabled") } } });
      const continuation = Number(response.headers.get("x-hymn-cron-continue-after"));
      const retryAfter = Number(response.headers.get("retry-after"));
      const nextAt = Math.max(cronNextRunAt(job.seconds, started, Date.now(), continuation, failed),
        Number.isFinite(retryAfter) && retryAfter > 0 ? Date.now() + Math.min(86400, retryAfter) * 1000 : 0);
      nextDelay = Math.max(0, nextAt - Date.now());
      localDue.set(id, nextAt);
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-store"); headers.set("X-HYMN-Cron-Run", runId);
      // Once the handler ran, its non-success result is a completed domain run,
      // including a handler-produced 503. Triggers must keep the normal cadence
      // instead of retrying provider side effects as if the endpoint were down.
      if (failed) headers.set("X-HYMN-Cron-Outcome", "domain-failure");
      return new Response(response.body, { status: failed && response.ok ? 503 : response.status, headers });
    } catch {
      if (acquired) await prisma.auditLog.create({ data: { actorType: "system", action: "CRON_RUN_FINISHED", entity: "cron_job", entityId: id, metadata: { runId, state: "failed", durationMs: Date.now() - started, reason: "Job or audit persistence failed; inspect domain logs before retrying uncertain side effects." } } }).catch(() => undefined);
      return Response.json({ success: false, job: id, runId, error: "Scheduled job did not complete. Inspect its run and domain logs." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    } finally {
      // Reuse the existing release write: completed:<runId> is a cooldown,
      // while a plain UUID remains a running lease. The row's atomic conflict
      // update checks the newest state even when two workers race at completion.
      if (acquired) await prisma.$executeRaw`
        UPDATE cron_leases SET run_id=${nextDelay === undefined ? runId : `completed:${runId}`},
          leased_until=NOW() + ${nextDelay ?? 0} * INTERVAL '1 millisecond', updated_at=NOW()
        WHERE lease_key=${key} AND run_id=${runId}`.catch(() => {
          console.error("Cron lease finalization unavailable; the existing lease will expire safely.", { job: id });
        });
      localRunning.delete(id);
    }
  };
}
