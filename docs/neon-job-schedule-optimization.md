# Neon job schedule optimization

## Decision and evidence

Routine jobs share UTC quarter-hour windows so quiet periods can exceed Neon's five-minute suspension threshold. Actual activity inspected read-only on 1 December 2026 included two call bookings in seven days, 49 nightly-plan emails, five weekly reports and three appointment emails. No recent/queued support or outreach rows and no Studio orders updated during that week were found. These observations justify batching idle checks, not removing operational jobs. The existing push backlog (8,667 pending rows, no delivered rows in the sampled week) was not deleted or reconfigured.

| Work | Routine cadence | Safety behavior |
| --- | --- | --- |
| Appointments, briefings, outreach, push, reports, release QC, support mail, release emails, Team OS, distribution automation, ingestion status | 15 minutes | Productive delivery batches request a 60-second continuation; disabled or blocked queues stay quiet |
| Playlist reviews, Studio automation, release sync | Existing 15 minutes | Existing domain processing retained |
| Growth sync, draft reminders, engineer reminders | Six hours | Nonurgent maintenance remains enabled |
| Release status, referrals, storage cleanup, birthdays, revenue sync | Existing hourly | Financial and interrupted-upload processing retained |
| Existing daily maintenance/reconciliation | Daily | UTC windows aligned; no job removed |

Across all registered jobs, a simulated empty day produces **1,483 routine invocations versus 14,023 previously (89.4% fewer)**. This is not an invoice reduction estimate: user traffic, provider cooldowns, active batches, runtime and autoscaling affect CU-hours. No Neon compute setting was changed. Measure comparable daily CU-hours and response latency after deployment.

## Preserved behavior

- The in-process scheduler remains primary; GitHub and Vercel fallbacks share the durable cross-worker guard. GitHub schedules can be delayed and are not relied on for exact delivery.
- Empty jobs drain serially in the same window rather than one job per timer tick. Appointment/report urgent lanes remain independent. Normal runs keep the existing four database calls.
- Bookings, reschedules, calendar creation and handoff trigger immediate appointment processing. Scheduled reminders remain due 30 minutes before calls; batching normally delivers 15?30 minutes before the call, with the actual minutes remaining in staff notification text. Cancellation, reassignment, stale event and consent checks remain enforced.
- The 21:00 IST nightly reporting window remains available. Productive four-message batches drain promptly afterward. Weekly reporting remains idempotent.
- Provider Retry-After overrides a shorter continuation in both the local scheduler and durable lease. Long completed cooldowns remain healthy and expose next eligibility; actual failures remain attention states.
- Manual recovery requires existing credentials. Scoped release and email receipt/briefing operations bypass only completed cooldowns, never active leases.
- Pending SMTP-disabled work, queued outreach and manual-review-only ingestion do not trigger endless minute polling. Claimed push rows count as progress even when obsolete recipients produce zero sends, allowing valid work behind them to drain.

## Verification

Passed isolated tests include:

- A full virtual day: every registered job runs exactly its intended number of times, all regular windows align, no omitted jobs, and the nightly report window is preserved.
- Actual worker response tests: empty/disabled/blocked queues, briefings, QC, appointment progress, push backlog progress, report partial failure, distribution submission, manual-review-only ingestion and provider cooldown.
- Real loopback PostgreSQL cron tests: authentication, eight-way claim races, overlapping and expired leases, manual recovery, cooldown across workers, unchanged four-call run, domain/audit/finalization failure, long-backoff health and missing heartbeat.
- Real appointment/report integrations: no early or duplicate reminder, delayed batch notification accuracy, last-minute calls, cancellation, reassignment, revoked consent, report eligibility/idempotency and coordinator assignment boundaries.
- Existing provider lifecycle and cron integration suites, all 16 core regression groups and request/update/phone-feed boundaries, scoped TypeScript and targeted lint.

No production mutation, live email/push delivery, or new full production build was performed for this server-side scheduling patch. Raw inspection output and credentials remain local.

## Operations and rollback

Inspect aggregated usage with `node scripts/inspect-database-load.cjs --env=.env.hostinger --production-read-only --usage`. The script enforces a known production datasource, read-only transaction and statement timeout. Do not treat absent pg_stat_statements as query-level attribution; it was unavailable during inspection.

Rollback by redeploying the previous revision. Its shorter cadence may still respect already-persisted completed cooldown timestamps until they expire. Never clear an active lease to accelerate rollback. See [core scheduler guard](neon-core-scheduler-fix.md) for durable lease semantics.

## Research

- [Neon scale to zero](https://neon.com/docs/introduction/scale-to-zero): idle suspension and its five-minute default; recurring queries interrupt idle windows.
- [Neon autoscaling](https://neon.com/docs/introduction/autoscaling): compute demand and scaling also affect cost.
- [Neon compute lifecycle](https://github.com/neondatabase/website/blob/main/content/docs/introduction/compute-lifecycle.md): idle transactions prevent suspension.
- [GitHub Actions troubleshooting](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows): scheduled workflows can be delayed, particularly during high-load times.
