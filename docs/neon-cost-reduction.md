# Neon cost reduction - 1 December 2026

The supplied bill shows 238.16 CU-hours / $25.21 compute, $0.30 root storage and $0.04 snapshot storage. Earlier supplied usage includes 32.79 GB transfer, without a stated charge or billing window. Compute is the demonstrated cost priority. Billing period, branch-level usage, actual min/max CU settings, autosuspend and query statistics are not available to this audit. No Neon account setting or production data was changed.

## Implemented

- Studio SSE: initial latest 100 messages, then an account/participant-authorized stream-local ID cursor with ascending batches of at most 100 new messages. The client already merges by message ID. Reconnects reload the latest 100; older history still uses the existing pagination. Idle reads back off from 3 to 6, 12 and 15 seconds; new messages or project state changes reset the delay. A 50-second deadline bounds stream lifetime. Abort/cancel removes timers and listeners. No shared private response cache.
- Team SSE: keep same-worker event delivery at 100 ms, with idle cross-worker catch-up and fresh permission checks backing off from 5 to 10 and 15 seconds. The existing 50-second deadline remains. Another worker's updates or permission revocation may take up to approximately 15 seconds plus query time to be detected while idle.
- Studio full-workspace reconciliation: once per minute while connected, instead of every 15 seconds. Disconnected fallback: every 10 seconds instead of every second. Explicit operations still refresh immediately; hidden tabs retain their existing stream/poll suspension. Existing callback metadata edits are picked up by full reconciliation (up to approximately one minute), local action refresh or reconnection.
- Team chat disconnected HTTP fallback: 10 seconds instead of 3 seconds, retaining visibility guards.
- Admin navigation badges and desktop staff inbox: periodic refresh once per minute rather than 30 seconds, with no periodic requests while hidden, overlapping scheduled reads prevented, and visibility restoration refreshing immediately. Opening the staff inbox retains its explicit refresh.

These changes reduce queries and repeated message transfer. They are not an assertion of an equivalent percentage reduction in the invoice. No reminder, email, payment, delivery or financial automation cadence was changed.

## Verification

`node scripts/verify-database-stream-load.cjs` executes bundled real route handlers against isolated mocks and a virtual clock: message ordering/cursor, five authorized idle snapshots over 50 seconds, adaptive reset, fresh revocation, event-triggered Team delivery, deadlines and cancellation. No production database/network access. The previous Studio stream did an initial snapshot plus 30 fixed-interval snapshots before reconnecting.

`node scripts/test-team-chat-stream.cjs` verifies real in-process event delivery, conversation isolation, fresh revocation, directory updates and cleanup. `node scripts/verify-desktop-staff-browser.cjs` checks staff inbox interactions at 390/900/1440 pixels in both themes. Scoped TypeScript includes the existing global Razorpay declaration; targeted ESLint has no errors and only pre-existing image warnings. This patch has not been measured against production billing and is not a new full-platform build certification.

## Remaining account-level checks

1. Confirm invoice dates and per-branch compute usage in Neon, then inspect the production compute minimum/maximum and scale-to-zero setting. Remove unused running development computes only after confirming ownership and dependencies; this audit deletes none.
2. Compare CPU/memory graphs with traffic and top queries. Lower an oversized minimum only if memory and latency allow it, then monitor before lowering the maximum. An arbitrary cap can make a busy database slower.
3. Minute-level jobs in `lib/cron/jobs.json` include appointments, delivery/ingest processing, email outboxes and push. Even with no visitors, repeated database access can prevent the default five-minute idle suspension. Autosuspend alone cannot fix this. Allowing overnight sleep requires an explicit operational decision about delayed processing, or a separately designed event-driven queue with correct durable retries and revocation handling.
4. Check for duplicate active schedulers across runtime, GitHub fallback and hosting schedules. Existing leases prevent duplicate business effects, but duplicate requests and lease checks still use compute. Confirm which fallback is needed before disabling anything.
5. Compare CU-hours/day and transfer/day over equivalent traffic windows after deployment. Keep response time, connection count and error rate beside costs; fewer queries without lower active CU may improve capacity but leave the baseline compute bill largely unchanged.

If the period is 30 days, 238.16 CU-hours averages about 0.331 CU continuously. As an illustration only, an always-awake 0.25-CU minimum consumes 180 CU-hours in 30 days. This is why actual min/max settings and idle operation matter as much as query counts. The current invoice is not enough to establish that those are the actual settings.

Official references: [compute lifecycle](https://neon.com/docs/introduction/compute-lifecycle), [scale to zero](https://neon.com/docs/introduction/scale-to-zero), [autoscaling](https://neon.com/docs/introduction/autoscaling), [consumption metrics](https://neon.com/docs/guides/consumption-metrics). Consumption API requests do not wake a suspended compute; database queries do.

The subsequent [core scheduler correction](neon-core-scheduler-fix.md) includes a read-only production inspection and shared cross-worker/restart due guards.
