# Service-aware customer support

The customer support hub uses the supplied references for clear request status, named conversation entries, attachment access and direct contact actions. HYMN's typography, themes and existing support infrastructure are retained. No 24/7 coverage, response-time guarantee or email confirmation is invented.

## Customer journey

Active requests appear first, with completed/all filters and search. Eight service groups lead to specific issue choices: distribution, subscriptions/payments, royalties/payouts, Beat Store, Studio, agreements/artist services, account/security and general assistance. The request form supports a language preference, priority, private screenshots, contact email and optional callback.

Customers can select a release and a specific track, beat purchase, payout, checkout order or Studio project. Owned records come from a private context endpoint. Release/track names and project/order labels are resolved again on the server; submitted display labels are never trusted. Existing release, purchase, payout and checkout deep links continue to preselect their context. Record lists are bounded, and a request can still be sent if a reference is unavailable.

The conversation displays the original request and chronological customer/HYMN updates. Customers can reply, follow up, reopen a resolved request by replying, or explicitly confirm closure. Closed requests retain history and reject new messages. Customer replies are stored as RECEIVED in-app records, not queued email jobs. The floating chat's customer projection includes these customer updates while excluding unsent staff email drafts and diagnostics.

WhatsApp and mail actions use shared HYMN business details. The callback wording explains that unanswered WhatsApp calls will receive a callback or WhatsApp message at the same number as soon as possible. A WhatsApp link opens the conversation; it does not pretend to place or log a connected call. The public contact page uses the same email action and callback explanation.

## Admin experience

The support inbox has service/search filters and active, needs-reply, callback and email-review queues. A responsive inbox/detail layout keeps customer identity, exact release/track context, timeline and handling tools together. Tools include priority/status updates, refresh, a copyable case brief, preferred response language, customer/release links, reviewed email composition, reusable phrases, callback outcomes and ambiguous-email-delivery review.

Updates reject stale timestamps. Customer actions are account-scoped, rate-limited, same-origin and idempotent under a ticket row lock. Follow-up work is created in the same transaction as the message. Closing/resolving requests resolves related support tasks and cancels pending linked Team callback/calendar work. Recording customer contact also retires duplicate pending callbacks, including legacy tasks whose link was stored in follow-up context.

Existing private-asset authorization, support permissions, durable email outbox, explicit message review, provider-acceptance checks and reviewed retry safeguards remain in use. No automatic translation or external sharing of ticket contents is performed; language preference, editable templates and case copying support the representative's workflow.

## Validation and deployment

- Browser checks cover both themes at 1440, 390 and 320px: service/track selection, contact actions, failed-send retention, customer replies, follow-up, confirmation before closing, admin context, stale updates and overflow.
- Isolated PostgreSQL checks cover migration compatibility, screenshot privacy, callbacks, Team handoffs, outbox claims and retry, ownership/track validation, customer-message idempotency, no outbound email for customer messages, reopening and closure.
- Support permission regression, TypeScript and production compile checks accompany the change.

The database fixture first verifies the historical support migration, then aligns its disposable database with the current schema so newer Team contact logic can run. It never targets production. The feature uses existing JSON details and reply records and requires no production schema migration. Test email delivery is mocked.

## In-app conversations and feedback

Tickets now have an always-available message composer, distinct customer/support bubbles, private attachments in their corresponding message and automatic refresh every eight seconds while the tab is visible. The timeline follows new messages unless the reader has scrolled upward. Failed sends retain the message and attachment selection; stable request keys prevent duplicates. Staff use `staff-chat` for a direct in-app answer, stored as DELIVERED, never as an outbound email job. Reviewed email remains a separate secondary tool. The floating support history also includes delivered staff chat replies.

Initial requests and follow-up messages accept up to three PNG/JPG/WebP/PDF files, five MB each. The existing private asset category is retained for compatibility. File signatures, owner, MIME type and size are checked. Message-to-asset mappings live in ticket details, with an aggregate private asset index for support-reviewer authorization.

After a customer confirms closure, an optional one-to-five-star review and up to 2,000 characters of remarks appear. Reviews are owner-only, closed-ticket-only, write-once and safe to retry. Staff can read the feedback in the ticket. Messages and reviews use row locks, permission checks and rate limits. No new production migration is required.

The public contact/partner form now validates the configured public application origin using the shared origin guard, rather than comparing it to the reverse proxy's internal request URL. Missing, malformed and foreign origins are rejected. `node scripts/verify-contact-origin.cjs` covers the actual lead handler behind an internal proxy.
