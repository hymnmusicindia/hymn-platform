import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CRON_JOBS, cronEnabled, cronHasFailures, cronNextRunAt } from "../lib/cron/registry";
import { startCronScheduler } from "./cron-scheduler";
import { runCronJobs } from "./run-cron-jobs.mjs";
import { recoverFailedCronJobs } from "./recover-failed-cron-jobs.mjs";

async function main() {
  assert(CRON_JOBS.length >= 21, "The scheduled job registry must include the expected automation set.");
  assert.equal(new Set(CRON_JOBS.map(job => job.id)).size, CRON_JOBS.length, "Cron job IDs must remain unique as jobs are added.");
  const workflows = ["frequent", "hourly", "daily"].map(group => readFileSync(`.github/workflows/cron-${group}.yml`, "utf8")).join("\n");
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
  const registeredIds = new Set(CRON_JOBS.map(job => job.id));
  for (const job of CRON_JOBS) {
    assert(job.seconds >= 60 && job.seconds <= 259200);
    assert(workflows.includes(job.id), `${job.id} needs an independent fallback`);
    assert(vercel.crons.some((row: { path: string }) => row.path === `/api/cron/${job.id}`));
    const source = readFileSync(`app/api/cron/${job.id}/route.ts`, "utf8");
    assert(new RegExp(`cronHandler\\(\\s*["']${job.id}["']`).test(source), `${job.id} must use durable run guards`);
  }
  assert.equal(CRON_JOBS.find(job => job.id === "exchange-rate-refresh")?.seconds, 259200, "USD/INR checks must use the three-day cadence.");
  for (const entry of readdirSync("app/api/cron", { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const source = readFileSync(`app/api/cron/${entry.name}/route.ts`, "utf8");
    if (source.includes("cronHandler(")) assert(registeredIds.has(entry.name as typeof CRON_JOBS[number]["id"]), `${entry.name} uses cronHandler but is missing from the scheduled-job registry`);
  }
  assert.equal(cronEnabled(CRON_JOBS.find(job=>job.id==='team-release-qc')!, { TEAM_AUTOMATION_ENABLED: "false" }), false);
  assert.equal(cronEnabled(CRON_JOBS.find(job => job.id === "release-emails")!, { RELEASE_EMAILS_ENABLED: "false" }), false);
  for (const body of [{ success: false }, { errors: ["error"] }, { child: { failed: 1 } }, { messages: [{ status: "REVIEW" }] }, { issues: [{ autoRepaired: false }] }, { issues: ["Gateway unavailable"] }]) assert.equal(cronHasFailures(body), true);
  for (const body of [{ errors: [] }, { skipped: "already_running" }, { child: { sent: 1 } }, { issues: [{ autoRepaired: true }] }]) assert.equal(cronHasFailures(body), false);
  assert.equal(cronNextRunAt(60, 59_999, 60_010, 0, false), 60_000, "A long run must not postpone the next due period.");
  assert.equal(cronNextRunAt(60, 60_000, 60_010, 0, false), 120_000);
  assert.equal(cronNextRunAt(86400, 86_399_000, 86_399_010, 0, false), 86_400_000, "Restarting today must not suppress tomorrow's calendar run.");
  assert.equal(cronNextRunAt(86400, 1000, 2000, 60, false), 62_000);
  assert.equal(cronNextRunAt(60, 1000, 2000, 1, false), 17_000, "Continuation has a 15-second minimum.");
  assert.equal(cronNextRunAt(60, 1000, 2000, 9999, false), 62_000);
  assert.equal(cronNextRunAt(86400, 1000, 2000, 60, true), 86_400_000, "Domain failures do not request fast side-effect replays.");
  let manualHeaders: HeadersInit | undefined;
  await runCronJobs(["team-appointments"], { secret: "fixture", manual: true, fetcher: async (_input, init) => { manualHeaders = init?.headers; return Response.json({ success: true }); } });
  assert.equal(new Headers(manualHeaders).get("x-hymn-cron-mode"), "manual");
  let calls = 0;
  const fetcher = async (_input: unknown, init?: RequestInit) => { calls++; assert.equal(init?.redirect, "error"); return Response.json({ healthy: false }, { status: 503 }); };
  await assert.rejects(() => runCronJobs(["health"], { secret: "", fetcher }), /missing/);
  await assert.rejects(() => runCronJobs(["unknown"], { secret: "fixture", fetcher }), /allowlist/);
  assert.equal(calls, 0);
  assert.equal((await runCronJobs(["health"], { secret: "fixture", fetcher }))[0].healthy, false);
  let transientCalls = 0;
  const delays: number[] = [];
  const recovered = await runCronJobs(["health"], { secret: "fixture", attempts: 3, delay: async ms => { delays.push(ms); }, fetcher: async () => {
    transientCalls++;
    return transientCalls === 1 ? Response.json({ error: "temporary" }, { status: 503 }) : Response.json({ healthy: true });
  } });
  assert.equal(recovered[0].healthy, true, "Transient cron errors must recover within the bounded retry window.");
  assert.equal(recovered[0].attempts, 2);
  assert.equal(transientCalls, 2);
  assert.deepEqual(delays, [1000]);
  let domainCalls = 0;
  const domainFailure = await runCronJobs(["health"], { secret: "fixture", attempts: 3, delay: async () => {}, fetcher: async () => { domainCalls++; return Response.json({ errorCount: 1 }); } });
  assert.equal(domainFailure[0].healthy, false);
  assert.equal(domainCalls, 1, "A domain result with uncertain side effects must not be replayed automatically.");
  // The durable wrapper turns a completed run that reported problems into a 503,
  // which is also a retryable status. Its outcome header must stop the replay.
  let wrappedCalls = 0;
  const wrapped = await runCronJobs(["health"], { secret: "fixture", attempts: 3, delay: async () => {}, fetcher: async () => { wrappedCalls++; return Response.json({ errorCount: 1 }, { status: 503, headers: { "X-HYMN-Cron-Outcome": "domain-failure" } }); } });
  assert.equal(wrapped[0].healthy, false);
  assert.equal(wrapped[0].reason, "job_reported_errors");
  assert.equal(wrappedCalls, 1, "A wrapped domain failure must not be retried like an outage.");
  const html = await runCronJobs(["health"], { secret: "fixture", attempts: 1, fetcher: async () => new Response("<html>404</html>", { status: 404 }) });
  assert.deepEqual([html[0].status, html[0].reason], [404, "non_json_response"], "A non-JSON page must keep its HTTP status and say why.");
  // A release still waiting for DireNote to assign a UPC is an expected state.
  assert.equal(cronHasFailures({ results: [{ releaseId: 1, success: true, pending: true, reason: "Awaiting UPC (UPC_NOT_YET_ASSIGNED)" }], errorCount: 0, pendingCount: 1 }), false);
  let healthCalls = 0, recoveryCalls = 0;
  const recoveredWatchdog = await recoverFailedCronJobs({ secret: "fixture", delay: async () => {}, log: () => {}, fetcher: async input => {
    const url = new URL(String(input));
    if (url.pathname === "/api/cron/health") {
      healthCalls++;
      return Response.json(healthCalls === 1
        ? { healthy: false, jobs: [{ id: "team-appointments", status: "stale" }, { id: "team-os", status: "healthy" }] }
        : { healthy: true, jobs: [{ id: "team-appointments", status: "healthy" }, { id: "team-os", status: "healthy" }] });
    }
    recoveryCalls++;
    return Response.json({ success: true });
  } });
  assert.equal(recoveredWatchdog.healthy, true, "The watchdog must replay unhealthy jobs and recheck health.");
  assert.equal(healthCalls, 2);
  assert.equal(recoveryCalls, 1, "Only unhealthy registered jobs should be replayed.");
  let transientHealthCalls = 0;
  const transientHealth = await recoverFailedCronJobs({ secret: "fixture", delay: async () => {}, log: () => {}, fetcher: async () => {
    transientHealthCalls++;
    if (transientHealthCalls === 1) throw new TypeError("fetch failed", { cause: Object.assign(new Error("socket reset"), { code: "ECONNRESET" }) });
    return Response.json({ healthy: true, jobs: [{ id: "team-os", status: "healthy" }] });
  } });
  assert.equal(transientHealth.healthy, true, "A transient health probe network error must recover on retry.");
  assert.equal(transientHealthCalls, 3, "The watchdog checks health before and after recovery, retrying only the first transient failure.");
  let failedHealthCalls = 0;
  await assert.rejects(() => recoverFailedCronJobs({ secret: "fixture", delay: async () => {}, log: () => {}, healthAttempts: 2, fetcher: async () => {
    failedHealthCalls++;
    throw new TypeError("fetch failed", { cause: Object.assign(new Error("socket reset"), { code: "ECONNRESET" }) });
  } }), /failed after 2 attempts \(ECONNRESET\)/);
  assert.equal(failedHealthCalls, 2, "A persistent health outage is bounded and reports the transport cause.");
  // A job that ran and flagged something for a person must not be replayed every
  // watchdog cycle, and an open review item must not fail scheduler health.
  let reviewReplays = 0;
  const reviewLog: string[] = [];
  const reviewWatchdog = await recoverFailedCronJobs({ secret: "fixture", delay: async () => {}, log: line => { reviewLog.push(String(line)); }, fetcher: async input => {
    if (new URL(String(input)).pathname === "/api/cron/health") return Response.json({ healthy: false, review: { financialTasks: 1 }, jobs: [{ id: "payment-reconciliation", status: "attention" }, { id: "team-os", status: "healthy" }] });
    reviewReplays++;
    return Response.json({ success: true });
  } });
  assert.equal(reviewReplays, 0, "Jobs awaiting human review must not be replayed.");
  // Loopback refused (host-assigned port or socket): switch to the public origin once.
  let fallbackClock = 0, fellBackTo = "";
  const fallbackCalls: string[] = [];
  const fallbackWorker = startCronScheduler({ port: 3000, secret: "fixture", fallbackOrigin: "https://fallback.test", onFallback: (_from, to) => { fellBackTo = to; }, now: () => fallbackClock, random: () => 0, fetcher: (async input => {
    fallbackCalls.push(String(input));
    if (String(input).startsWith("http://127.0.0.1")) throw new TypeError("fetch failed");
    return Response.json({ success: true });
  }) as typeof fetch });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(fellBackTo, "https://fallback.test");
  fallbackClock = 10_000_000;
  await fallbackWorker.tick();
  fallbackWorker.stop();
  assert(fallbackCalls[0].startsWith("http://127.0.0.1:3000/"));
  assert(fallbackCalls.length > 1 && fallbackCalls.slice(1).every(url => url.startsWith("https://fallback.test/")), "After a refused loopback call every job must use the public origin.");
  assert.equal(reviewWatchdog.healthy, true);
  assert(reviewLog.some(line => line.startsWith("::warning::") && line.includes("payment-reconciliation") && line.includes("financialTasks=1")), "Review items must stay visible as a warning.");
  const schedulerErrors: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => { schedulerErrors.push(args); };
  const leasedWorker = startCronScheduler({ port: 3000, secret: "fixture", now: () => 0, random: () => 0, fetcher: (async () => Response.json({ success: true, skipped: "already_running" })) as typeof fetch });
  try { await new Promise(resolve => setImmediate(resolve)); }
  finally { leasedWorker.stop(); console.error = originalConsoleError; }
  assert.equal(schedulerErrors.length, 0, "Another worker's durable lease skip must not be reported as a CRON error.");
  // Keep the urgent request unresolved while a bulk job completes. It must not
  // be duplicated by another tick or block the separate bulk lane.
  let clock = 0, resolveUrgent: ((response: Response) => void) | undefined;
  const invoked: string[] = [];
  const worker = startCronScheduler({ port: 3000, secret: "fixture", now: () => clock, random: () => 0, fetcher: (async input => {
    const id = new URL(String(input)).pathname.split("/").at(-1)!; invoked.push(id);
    if (id === "team-appointments") return new Promise<Response>(resolve => { resolveUrgent = resolve; });
    return Response.json({ success: true });
  }) as typeof fetch });
  try {
    await new Promise(resolve => setImmediate(resolve));
    clock = 300000;
    const running = worker.tick();
    await new Promise(resolve => setImmediate(resolve));
    assert(invoked.includes('team-appointments'));
    assert(invoked.filter(id => id !== 'team-appointments').length >= 2, 'An urgent job must not block bulk work.');
    assert.equal(invoked.filter(id => id === "team-appointments").length, 1);
    resolveUrgent!(Response.json({ success: true }));
    await running;
    await new Promise(resolve => setImmediate(resolve));
    clock = 899999;
    await worker.tick();
    assert.equal(invoked.filter(id => id === "team-appointments").length, 1);
    clock += 1;
    const next = worker.tick();
    assert.equal(invoked.filter(id => id === "team-appointments").length, 2);
    resolveUrgent!(Response.json({ success: true })); await next;
  } finally { worker.stop(); }
  let retryClock = 0, urgentAttempts = 0;
  const retryWorker = startCronScheduler({ port: 3000, secret: "fixture", now: () => retryClock, random: () => 0, fetcher: (async input => {
    if (String(input).endsWith("/team-appointments")) { urgentAttempts++; return Response.json({ error: "fixture capacity" }, { status: 429, headers: { "Retry-After": "120" } }); }
    return Response.json({ success: true });
  }) as typeof fetch });
  try {
    await new Promise(resolve => setImmediate(resolve));
    retryClock = 4000; await retryWorker.tick();
    retryClock = 123999; await retryWorker.tick();
    assert.equal(urgentAttempts, 1, "Provider Retry-After must override the ordinary minute retry.");
    retryClock = 124000; await retryWorker.tick();
    assert.equal(urgentAttempts, 2);
  } finally { retryWorker.stop(); }
  let continuationClock = 0, photoRuns = 0;
  const photoJob = CRON_JOBS.find(job => job.id === 'spotify-artist-photos')!;
  const continuationWorker = startCronScheduler({port: 3000, secret: 'fixture', now: () => continuationClock, random: () => 0, fetcher: (async input => {
    if (String(input).endsWith('/spotify-artist-photos')) { photoRuns++; return Response.json({success: true, deferred: 6}, {headers: {'X-HYMN-Cron-Continue-After': '60'}}); }
    return Response.json({success: true});
  }) as typeof fetch});
  try {
    await new Promise(resolve => setImmediate(resolve));
    continuationClock = 100000;
    for (let i = 0; i < CRON_JOBS.length; i++) await continuationWorker.tick();
    assert.equal(photoRuns, 1);
    continuationClock += 59999;
    for (let i = 0; i < CRON_JOBS.length; i++) await continuationWorker.tick();
    assert.equal(photoRuns, 1);
    continuationClock++;
    for (let i = 0; i < CRON_JOBS.length; i++) await continuationWorker.tick();
    assert.equal(photoRuns, 2, 'A healthy bounded photo batch continues without waiting a full day.');
    assert(photoJob.seconds > 60);
  } finally { continuationWorker.stop(); }
  const dispatchSource = readFileSync('lib/cron/local-dispatch.ts', 'utf8');
  for (const job of CRON_JOBS) assert(dispatchSource.includes(`api/cron/${job.id}/route`), `In-process cron coverage: ${job.id}`);
  console.log("Cron registry, fallback coverage, failure classification, safe runner validation and urgent/bulk lane isolation passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
