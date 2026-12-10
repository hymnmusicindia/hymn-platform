# DireNote API v3.3 integration coverage

Reference checked: the supplied `DNM API v3.3` documentation, updated December 10, 2026. It lists 70 endpoints. The v3.3 change is the production/sandbox environment switch; API shapes are otherwise unchanged from v3.2.

## Implemented capabilities

- Audio ingest, job polling, release status, QC, smart links, release list, withdrawal, and tracked takedown workflows.
- Catalog identity lookups, catalog updates, artist/songwriter requests, claim requests, profile linking, OAC applications, and support request reconciliation.
- Revenue reports, all 25 royalty analytics operations, and cached/currency-checked reference lookups.
- Master-work collection requests with required v3.2 claim, duration, release artist/title, UPC, catalogue number, and label fields.
- Video ingestion/status with release/track identity binding, unique idempotency keys, genre/language rules, optional video credits, version and VEVO fields, and independent video identifiers.
- DNM signed event intake at `POST /api/webhooks/direnote`, raw-byte HMAC verification, five-minute timestamp limit, constant-time signature comparison, event-ID deduplication and conflict detection, and deferred reconciliation.
- Explicit `DIRENOTE_API_ENV=production|sandbox` selection. Sandbox mode routes standard production DNM endpoints to `api-sandbox.direnotemedia.com`; configured custom hosts remain available for internal fixtures.

## Video price

HYMN charges INR 999 once per music video submission. The server creates a Razorpay order from the fixed server-side price, records the release, request fingerprint and operation in the order snapshot, verifies the captured amount and payment signature, and only then creates the HYMN review request. Retrying the same operation reuses its order or request.

Public comparables checked December 11, 2026: [Amuse](https://www.amuse.io/en/resources/newsroom/amuse-opens-up-music-video-distribution-to-spotify-and-vevo-for-diy-artists) lists USD 34.99 per video/year; [Symphonic](https://symphonic.com/video-distribution/) lists USD 95 per delivery; [InterSpace](https://interspacemusic.com/music-video-distribution/) lists from USD 27 per video. INR 999 is positioned as a lower-cost one-off submission for HYMN's current workflow. Confirm the private DNM wholesale cost and applicable tax before treating this as a margin guarantee.

## Production configuration

Set `DNM_WEBHOOK_SECRET` in the production environment and register this exact URL with DNM:

`https://hymnmusic.fun/api/webhooks/direnote`

The signing secret is never stored in the repository. The admin integration page reports only whether it is configured. The endpoint durably stores each verified event and returns quickly; reconciliation runs after acknowledgment and on the existing cron worker. Internal retries follow 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours after failed processing, then raise an admin review task.
