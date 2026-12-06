# Distribution status and scheduled-job reliability

The scheduler is an in-process Hostinger worker with durable database leases and independent GitHub fallback triggers. Inspect `CRON_RUN_STARTED` / `CRON_RUN_FINISHED` and `direNoteSyncRun` results; a worker heartbeat alone does not demonstrate successful domain work.

Informational resubmission/delay remarks may describe a previous rejection. They must not reopen customer corrections or veto a verified current approval. Explicit blocking statuses and actual edit instructions still apply. Approved/live rows' general review notes require actionable instructions before they become correction fields. Current UPC, unique complete track matching, submission identity and concurrent-revision guards remain required.

The provider allowance is shared between status reads, identity enrichment, royalties and ingestion. Stable live releases poll every six hours; correction decisions and missing-identifier processing poll hourly; changing processing/partial-live states poll every 15 minutes. First checks remain immediate. A cached live provider status with a stale local projection remains eligible at 15 minutes. Background identity enrichment is bounded to two artists and one songwriter per run. Failed identities rotate out for an hour without advancing successful freshness; mismatched identities create deduplicated administrator tasks and retain the existing names/links.

An accepted attempt awaiting delivery of a customer-corrected replacement must not poll the old package. The reconciliation job records its bounded check so it cannot monopolise the next batch. Worker exceptions propagate to the durable run outcome. Release-email sub-service exceptions retain deferral but also report an error count, so health monitoring detects them.

Royalty responses support both `YYYY-MM` and first-of-month `YYYY-MM-01`, and both `revenue` and `net_revenue`. Invalid dates, conflicting amount aliases, malformed values, recording mismatches and currency conflicts still fail. Both response formats produce the same economic fingerprint, preventing duplicate credits across format changes.

Verification commands (disposable local PostgreSQL, no production mail/provider calls):

```sh
npm test
node --conditions=react-server --import tsx scripts/verify-direnote-corrections.ts
node --import tsx scripts/verify-cron-domain.ts
node scripts/verify-cron-economy.cjs
node --import tsx scripts/verify-direnote-virtual.ts --cron-only
node --import tsx scripts/verify-direnote-virtual.ts --release-email-only
node --import tsx scripts/verify-direnote-virtual.ts --reconciliation-cron-only
node --import tsx scripts/verify-direnote-virtual.ts --reports-only
node --import tsx scripts/verify-direnote-virtual.ts
```

Run fixtures serially on their default port. On Windows, set `TEMP` and `TMP` to a writable workspace directory. The reconciliation fixture uses authenticated manual mode to exercise repeated runs without weakening production cadence or overlap protection.
