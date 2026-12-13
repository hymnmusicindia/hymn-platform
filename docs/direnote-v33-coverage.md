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

HYMN charges INR 299 once per music video submission. The server creates a Razorpay order from the fixed server-side price, records the release, request fingerprint and operation in the order snapshot, verifies the captured amount and payment signature, and only then creates the HYMN review request. Retrying the same operation reuses its order or request.

Public comparables checked December 11, 2026: [Amuse](https://www.amuse.io/en/resources/newsroom/amuse-opens-up-music-video-distribution-to-spotify-and-vevo-for-diy-artists) lists USD 34.99 per video/year; [Symphonic](https://symphonic.com/video-distribution/) lists USD 95 per delivery; [InterSpace](https://interspacemusic.com/music-video-distribution/) lists from USD 27 per video. INR 299 is HYMN's India-focused one-off launch price. Confirm the private DNM wholesale cost and applicable tax before treating this as a margin guarantee.

## Production configuration

Set `DNM_WEBHOOK_SECRET` in the production environment and register this exact URL with DNM:

`https://hymnmusic.fun/api/webhooks/direnote`

The signing secret is never stored in the repository. The admin integration page reports only whether it is configured. The endpoint durably stores each verified event and returns quickly; reconciliation runs after acknowledgment and on the existing cron worker. Internal retries follow 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours after failed processing, then raise an admin review task.

## Artist-card and metadata verification ? December 13, 2026

Compared the December 10 v3.3 export with the official documentation at https://direnotemedia.com/dnm_api, which still advertises v3.3. No newer published version was found. The latest change adds the sandbox host; v3.2 introduced required master-work details. Existing code already implements both changes.

The saved-card editor now permits name edits. This is a local card change, not an automatic partner catalog update or a live-release artist replacement. Existing release identity snapshots are preserved before changing the card, and the cached partner artist ID is invalidated. Provider catalog edits continue through the explicit `update_artist` operation; live recording corrections continue through the tracked amendment workflow. A local card rename alone does not prove that stores have changed an existing release.

The v3.3 `update_artist` contract permits a name-only patch, preserves omitted links, disallows clearing `name` or `instagram_url`, and permits clearing Spotify, Apple and YouTube URLs. HYMN's partner request schema enforces these rules. Local optional social fields are separate from that partner patch schema. Ingestion resolves artists by Spotify, Apple, Instagram, then name; an unmatched artist requires Instagram. Duplicate local names therefore offer the saved card and its editor instead of manufacturing a second identity.

Track metadata badges now use the same validation issues as the form, excluding the separate audio issue. The exact missing metadata appears on the row, including incomplete songwriter/composer legal names and producer artist names. Required fields are not bypassed to make a badge green.

Reproducible checks:

- `npm run test:direnote-v33`: production/sandbox defaults and configured production URLs, POST authentication, asynchronous HTTP 202 and final job result, name-only updates, prohibited Instagram clears and permitted optional-link clears. HTTP is mocked; this does not certify live partner acceptance.
- `npm run test:direnote-contract` and `npm run test:direnote-fields`: payload, response/error handling and 534 field assertions. Older version names in these scripts identify the original contract baseline, not the maximum supported API version.
- `node scripts/verify-artist-card-edit-browser.cjs`: desktop/mobile rename, duplicate rejection, retry, protected correction names and name-only PATCH payloads without browser errors.
- `node --import tsx scripts/verify-artist-hub-isolated.ts`: disposable PostgreSQL duplicate-name, ownership, rename, profile preservation, cooldown and broader identity checks.
- `node --import tsx scripts/verify-acquisition-isolated.ts --distribution-services-only`: disposable PostgreSQL video, master-work, metadata-service, analytics and webhook checks.
- `node --import tsx scripts/verify-direnote-virtual.ts --lifecycle-only`: disposable database and local fake-provider lifecycle checks.

No live catalog mutation or test release submission is needed for these checks. Production webhook setup and live provider acceptance remain environment/account checks, not conclusions established by mocked contract tests.

The distribution-service regression fixtures now include the verified video order, the complete master-work creation/status fields and exactly one current submission per release. These match existing production requirements; the runtime gates were retained.
