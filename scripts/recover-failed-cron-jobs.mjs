import { pathToFileURL } from "node:url";
import { runCronJobs } from "./run-cron-jobs.mjs";

const healthPath = "/api/cron/health";
// Only missed runs are recoverable by re-running. "attention" means the job ran
// and flagged something for a person (e.g. a payment mismatch); re-running it
// every 15 minutes cannot resolve that and repeats its side effects.
const repairable = new Set(["interrupted", "never_observed", "stale"]);

export async function recoverFailedCronJobs({ baseUrl, secret, fetcher = fetch, delay = wait, log = console.log, healthAttempts = 3 } = {}) {
  if (!secret?.trim()) throw new Error("CRON_SECRET is missing; no recovery jobs were invoked.");
  const origin = new URL(baseUrl || "https://hymnmusic.fun");
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/") throw new Error("An HTTPS origin without credentials or a path is required.");
  const headers = { authorization: `Bearer ${secret.trim()}`, "x-hymn-cron-source": "github-watchdog" };
  const health = async () => {
    let lastError;
    const maxAttempts = Math.max(1, Math.min(5, Number.isInteger(healthAttempts) ? healthAttempts : 3));
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetcher(new URL(healthPath, origin), { method: "GET", redirect: "error", headers, signal: AbortSignal.timeout(65000) });
        const body = await response.json();
        if (!Array.isArray(body.jobs)) throw new Error(`Cron health returned HTTP ${response.status} without a job list.`);
        return { response, body };
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts) await delay(Math.min(30_000, 1000 * 2 ** (attempt - 1)));
      }
    }
    const cause = lastError?.cause?.code ?? lastError?.cause?.message ?? lastError?.message ?? "unknown network error";
    throw new Error(`Cron health request failed after ${maxAttempts} attempts (${String(cause).slice(0, 120)}).`);
  };

  const before = await health();
  const failed = before.body.jobs.filter(job => repairable.has(job.status)).map(job => job.id);
  if (failed.length) {
    const results = await runCronJobs([...new Set(failed)], { baseUrl: origin.toString(), secret, fetcher, attempts: 3 });
    log(JSON.stringify({ recovery: results.map(({ job, status, healthy, attempts, reason }) => ({ job, status, healthy, attempts, reason })) }));
    if (results.some(result => !result.healthy)) return { healthy: false, recovered: results.length, failedJobs: results.filter(result => !result.healthy).map(result => result.job) };
  }

  const after = await health();
  const remaining = after.body.jobs.filter(job => repairable.has(job.status)).map(job => job.id);
  // Scheduler health is about missed runs. Items awaiting human review stay
  // visible as a warning on every run but do not fail the watchdog.
  const needsReview = after.body.jobs.filter(job => job.status === "attention").map(job => job.id);
  const review = Object.entries(after.body.review ?? {}).filter(([, count]) => Number(count) > 0).map(([key, count]) => `${key}=${count}`);
  if (needsReview.length || review.length) log(`::warning::Needs human review: ${[...needsReview, ...review].join(", ")}`);
  const healthy = remaining.length === 0;
  log(JSON.stringify({ healthy, recovered: failed.length, remaining, needsReview, review, scheduler: after.body.scheduler ?? null }));
  return { healthy, recovered: failed.length, remaining, needsReview };
}

async function main() {
  try {
    const result = await recoverFailedCronJobs({ baseUrl: process.env.BASE_URL, secret: process.env.CRON_SECRET });
    if (!result.healthy) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Cron recovery failed; credentials were not printed.");
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
