# Hostinger operations and support

The live account is Hostinger Business v5. Its existing plan accepted a MySQL database assigned to hymnmusic.fun, with a reported 3,072 MB database limit. No hosting upgrade or separate database subscription was purchased. This is a MySQL operations store, not a replacement for the PostgreSQL Prisma datasource.

## Storage boundary

- Hostinger MySQL: conversion observations, verified-payment **observations** (not payment decisions), shared security rate limits, scheduler exclusion/cooldowns and latest health records, support automation queue, free AI request counters, assistant pause control.
- Neon PostgreSQL: accounts and revocable login sessions, releases, rights, purchases, captured payments, royalties, referrals, balances, support conversations, email delivery evidence and business audit logs.
- Hostinger persistent private storage: existing uploads and an `operations.env` file, mode 0600, outside the repository, public directory and deployment tree. Runtime environment variables take precedence. Credentials are never returned by the status API.

`DATABASE_URL` must remain PostgreSQL. Separate `HOSTINGER_OPERATIONS_*` variables configure the small MySQL pool. `operationsConfigured()` loads the private configuration before checking it. A configured operations-store failure does **not** silently fall back to Neon or bypass a security limiter. Telemetry responds unavailable and security limits fail closed. Without configured MySQL, existing PostgreSQL behavior remains available for development/other installations.

Scheduler cutover has a durable 12-minute bridge: new workers acquire both the existing PostgreSQL lease and the Hostinger lease. This covers older deployments' 10-minute leases and transfers running/cooldown exclusion before removing the PostgreSQL scheduler lock traffic. If rolling back to an older build, pause schedulers and wait for active leases to expire first; an old build does not understand MySQL-only leases.

## Support behavior

New ticket creation and customer replies enqueue just a ticket ID and conversation version after their existing transaction commits. There is no backlog scan. The once-per-minute authenticated job reads MySQL first; an empty or paused queue makes zero support queries to Neon. An enqueue failure leaves the existing human task intact.

Exact approved FAQ intents need no AI call. Other eligible general questions may use Groq's `openai/gpt-oss-20b` to select a help article. The model returns a constrained article identifier, never customer-facing generated prose, recipients or executable actions. Only approved article text can be sent. No tools, attachment retrieval, account records or financial data are given to the model. Common email addresses, phone/numeric references and URLs are removed from the shortened question. This reduces exposure; it is not a guarantee that arbitrary user prose contains no personal data. Public privacy disclosure describes the processor and permits asking for a human.

Money, rights, corrections, personal account investigations, attachments, callbacks and customer follow-ups stay with the team. Initial requests receive a clear acknowledgement when no approved answer applies; that handoff remains in the needs-reply queue. Follow-ups do not receive repeated automated acknowledgements. Administrator accounts can test tickets through the same support form. The assistant never closes a ticket, changes release status, grants a refund or touches a balance. It replies under its assistant identity in the ticket and queues a transactional email to the verified account email, never a message-supplied recipient. Queued assistant text is visible in the chat independently of email delivery. Customer follow-ups are handed to a human rather than repeating an article.

The worker claims jobs atomically, checks for a prior reply by deterministic request key, and rechecks the conversation version and latest reply inside a locked PostgreSQL transaction. Closed/changed/already answered requests are skipped. A crash recovers the existing email outbox item. Ambiguous SMTP delivery remains held for inspection by the existing mail system; it is not blindly resent. Assistant mail is cancelled if the conversation changed before sending. Unprocessed jobs older than a day are handed to the team. Terminal queue identifiers expire after 30 days.

Free-account configuration is required at Groq. The app caps classifications at 80/day and 2/minute with a fixed model, bounded input/output and a timeout. Provider 429s and unavailable approved answers hand off to the team. There is no paid-provider/model fallback, billing upgrade or retry loop around inference. A key alone cannot enforce the account's billing tier: keep the provider account on its Free plan. Existing SMTP sending limits still apply.

Admin → Support → Support assistant exposes current configuration, queue outcomes, recent case links, manual refresh and pause/resume. Only administrators with `services.manage` can change the setting. Authorized support staff can inspect it. No automatic status polling is added.

## Migration and verification

Run with the real server environment and React server condition:

```
node --conditions=react-server --import tsx scripts/migrate-hostinger-operations.ts --from-start
node --conditions=react-server --import tsx scripts/verify-hostinger-operations.ts
```

The migration copies conversion history in bounded batches with idempotent keys and a durable cursor, and copies active security rate windows without overwriting an active target window. It never deletes source records. Use `--from-start` for the final copy after switching writers: source IDs are UUIDs, so a predeployment scan's cursor alone cannot capture concurrent earlier-sorting IDs. The report explicitly waits for a completed history-copy marker; it does not display a misleading empty report during connection/migration problems. Confirm source/target counts after the final copy. Other growth/campaign events stay on their existing path.

Local checks:

```
node --conditions=react-server scripts/verify-support-automation.cjs
node --conditions=react-server scripts/verify-conversion-api.cjs
node --import tsx scripts/verify-cron-domain.ts
node --max-old-space-size=6144 node_modules/typescript/bin/tsc --noEmit --pretty false
```

The real MySQL probe writes isolated fixture keys and removes exactly those keys in `finally`. It verifies ordered funnels, payment deduplication, device filtering, competing rate-limit/cron claims, cooldown/manual-recovery exclusion and one synthetic Groq question. It sends no customer email and never changes transactional or financial rows. Production smoke tests must also verify unauthorized automation/config/cron access is denied.

This reduces avoidable Neon writes and scheduler overhead. It does not promise zero Neon costs: real account actions, domain jobs, reports and financial workflows still use it. Migrating those requires separate schema and transaction design, backup/restore verification and an explicit cutover.

Sources: [Hostinger database support](https://www.hostinger.com/support/which-databases-and-data-tools-are-supported-at-hostinger/), [Node.js MySQL connections](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/), [Groq rate limits](https://console.groq.com/docs/rate-limits), [structured outputs](https://console.groq.com/docs/structured-outputs), [provider data handling](https://console.groq.com/docs/your-data).
