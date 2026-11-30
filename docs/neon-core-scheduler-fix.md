# Neon scheduler and reporting load correction

Delivered 1 December 2026. Continues [the first polling reduction](neon-cost-reduction.md).

## Production evidence

An explicitly read-only inspection of the configured Neon database found 20 extra starts within the same job/minute over the preceding six-hour sample: appointments 8, performance 4, briefings 2, and one each for support mail, push, ingest status, release QC, finance and release emails. It also recorded four runtime gateway-finance starts in six hours although the registry interval is daily. Both the runtime and GitHub fallback were observed; a configured Vercel schedule is present in source, but the sample does not establish that Vercel is currently active. These are evidence of redundant scheduling, not evidence of duplicate financial effects: domain idempotency and overlapping-run leases already exist.

Production transactions were read-only with a four-second statement timeout and one diagnostic connection. No recipients, records, query payloads, credentials or environment contents are published. The second activity sample showed four idle connections and no idle-in-transaction connection. The first had one idle-in-transaction observation; the follow-up does not establish a persistent transaction leak. The pg_stat_statements view was unavailable (SQLSTATE 42P01); this patch does not install extensions or claim production query-time attribution.

## Core fix

Previously the cron lease expired immediately on completion. It excluded simultaneous execution but did not stop the next worker/fallback/restart from rerunning completed hourly/daily work immediately. The revised shared guard uses the existing lease row and existing finalization write. A running row has its opaque UUID and ten-minute safety lease; a completed row has `completed:<UUID>` and an eligibility time. Atomic PostgreSQL conflict updates allow one worker to acquire an eligible row. A completed future row blocks normal triggers across processes and restarts. A same-process due hint also eliminates repeated database checks before eligibility. Credential/config checks still run before either hint.

Normal successful runs still use four database calls in the isolated test: lease acquisition, start audit, finish audit and lease finalization. There is no extra per-run cadence table, read or write and no schema migration. Skipped duplicates do not append misleading successful-run audits. Health and the read-only audit tool recognize a future completed row as idle rather than running. Audit start failure still prevents business side effects; failed finalization leaves the original safety lease rather than releasing an uncertain claim.

Intervals are aligned to calendar periods (minute, quarter-hour, hour, UTC day), so a late restart does not suppress tomorrow's daily schedule. A bounded batch's existing continuation header can make it eligible earlier, with its existing 15-second minimum and job-period maximum. No job was removed or disabled; reminder, delivery and email interval values, retries, domain permissions, financial checks and provider gates are retained. It remains possible to run once immediately before a period boundary and once after it; this is per-period deduplication, not an absolute rolling-rate limiter.

Explicit authorized recovery bypasses completed cooldowns while retaining active-run exclusion. The owner/super-admin release-sync route passes manual mode after its existing permission/origin/audit checks. Scoped distribution recovery retains its existing version/ID validation. The CLI supports `--manual`; explicitly dispatched GitHub workflows set manual mode. Scheduled fallback and watchdog requests keep normal due guards. A manual override is not a bypass of payment, QC, identity, membership or provider evidence checks.

## Other avoidable work

- Weekly-report generation checks whether a report is due before querying members, and skips the event-key query when there are no members.
- Nightly-plan queuing computes eligible unique accounts once, reads existing event keys once and batches only missing rows with the original unique-key/skipDuplicates guarantee. An unchanged populated queue does no insert attempts. The previous loop attempted one insert per eligible account on every minute run in the nightly window.
- Worker-health lookup reads the latest matching audit row with ORDER BY/LIMIT instead of aggregating MAX across all matching history. Its response remains real-time and uncached.

## Validation

- `node --conditions=react-server scripts/verify-cron-cost-isolated.cjs`: actual loopback PostgreSQL, independent worker module instances, database-free local repeat, unchanged four-call normal run, scheduled cooldown across workers, eight-way concurrency/completion race, manual recovery, active-lease exclusion, continuation, domain failure, audit failure, finalization failure and scoped release recovery. Actual nightly queue eligibility, unique recipients, duplicate no-op and pending-only rows are checked without sending emails. A weekly report before its due window makes no DB read.
- `node --import tsx scripts/verify-cron-domain.ts`: registry/coverage, runner authentication/allowlist, retries/Retry-After, urgent/bulk separation, domain-failure handling, calendar boundaries, continuation bounds and manual headers.
- `node --import tsx scripts/verify-direnote-virtual.ts --cron-only`: existing isolated cron integration covers authorization, durable audits, overlapping/expired leases, partial/thrown failures, draft-notification deduplication, appeal protection, uncertain SMTP outcome and missing-heartbeat detection. Explicit lifecycle fixture requests now declare manual mode; a simulated active lease uses a plain run ID.
- All 16 core regression groups plus request/update/phone-feed boundaries passed. Existing Studio/Team stream-load regression passed. Scoped TypeScript and targeted lint passed. These server-side changes have not received a new full production build or a production mutation test.

The isolated fixture uses a fixed loopback-only datasource and remaps cron keys/audit entities into a random test namespace. It cleans only its own rows and its far-future nightly-plan fixtures. Production inspection is separate and enforces read-only transactions.

## Rollout and limits

No Neon compute setting was changed and no production business mutation was performed. Push/deployment status is reported separately. Compare equivalent daily CU-hours, latency and traffic after deployment before claiming invoice savings. Necessary minute-level work continues to prevent five-minute autosuspend during quiet periods; this patch removes waste without delaying operational processing, and cannot promise an idle-compute-free bill.

Rollback the code and deploy the previous version. Completed cooldown rows remain future timestamps until their next eligible period; old code will regard them as running. For an immediate operational rollback, an authorized maintenance transaction may expire only `cron-runtime:%` rows whose run_id begins `completed:`; never expire plain-UUID active leases. No rollback cleanup was run in production. Audit and business records must remain intact.

Read-only inspection: `node scripts/inspect-database-load.cjs --env=.env.hostinger --production-read-only`. It reads configured connection credentials locally and prints only aggregate diagnostics; its generated local output is excluded from the commit. Provider response payloads and customer data are not part of the report.

## Subsequent schedule optimization

The later [job schedule optimization](neon-job-schedule-optimization.md) replaces routine minute-level idle checks with aligned quarter-hour batches and productive-work continuations. Its cadence and idle-suspension discussion supersede the minute-level rollout limitation above.
