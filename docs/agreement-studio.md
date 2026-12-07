# HYMN Agreement Studio

Public entry: `/agreements`. Admin workroom: `/admin/agreements` (`services.manage`). Links appear in public navigation, creator tools, Studio business navigation, the app launcher, and the footer. The public studio is available without an account and uses a compact editor/preview layout with a mobile Edit/Preview switch. The existing HYMN PNG appears in the workspaces, preview, recovery page, email and generated PDF.

The product promise is music-specific paperwork with visible terms and source-rights evidence in one document. Four starting points cover a beat licence, producer–artist agreement, two-party split sheet and session musician release. These are document-preparation services, not legal representation, copyright clearance, signatures, notarization or stamping.

## Pricing and purchase

- Standard: INR 100 (`10000` paise), one filled template document.
- Custom: INR 500 total (`50000` paise), one submitted brief, an optional callback and one consolidated revision after the first delivery.
- Music licence fees and additional producer royalties are separate obligations between the named parties.
- Further scope or inquiries about existing agreements require an additional quoted fee accepted separately. Included callbacks/revisions and access, payment and delivery support remain included.

Prices are selected on the server and constrained in the database. A request preserves its input, accepted service version and template document before checkout. Standard fulfilment uses this saved document, rather than regenerating its commercial terms from a later template. Checkout retries reuse the saved Razorpay order. Unlocking requires signature verification plus an API-verified captured payment for the exact order, INR currency and amount. The existing signed webhook endpoint handles confirmation/recovery, refunds and disputes for this product. Duplicate confirmations do not create extra documents or send duplicate notices. Refunds/disputes suspend document downloads for review.

## Identity and evidence

An unguessable, HTTP-only guest cookie is stored only as a hash on each guest request. A guessed UUID grants no access. Guests can retrieve their workroom in the same browser; logged-in users have account access. A guest may attach a request to an active account only when its email matches the purchase contact email. Signed-in purchases use the account email.

Email contains a private one-use recovery link, valid for 30 days. Its GET page requires a confirmation POST so mail scanners cannot consume it. Recovery links are hashed in the request record; their email payload is retained in private operational email logs. A sent or uncertain notice is never automatically replayed. Disabled mail configuration leaves an explicit retry state; uncertain SMTP acceptance requires delivery review. Guests should sign in for account backups and download their documents.

Licensed third-party material requires source-specific disclosure, an attestation and relevant PDFs from any authorized source. Splice and Looperman are examples, not an allowlist. Non-exclusive source material cannot be offered as exclusive. Other necessary contributor authorizations must be attested; attaching those letters is optional and recommended. Uploads are limited to three valid, unencrypted PDFs of 2 MB and 30 pages each, with a 7 MB request limit. Evidence is stored separately as private database bytes, never under `public/`. The selected document and evidence are preflight-rendered before checkout.

PDFs embed the evidence as framed appendices with internal links and return links. Appending embeds page content rather than copying interactive source actions. Original evidence can be downloaded only by the purchaser/guest capability or an authorized admin. Live previews and generated PDFs include the facilitator clause and clickable HYMN Agreement Studio, contact and email links. The facilitator and final promotion/contact clauses are restored server-side even if an admin removes them from a submitted draft.

## Custom lifecycle

`DRAFT → AWAITING_PAYMENT → AWAITING_BRIEF → QUEUED → DRAFTING → DELIVERED → COMPLETED`

The admin sees paid briefs, source evidence, callback preferences and revision requests. Admin edits remain private; saving does not expose an unfinished document to the customer. Delivery validates PDF rendering, freezes a new document version and queues/sends the private notice. Optimistic request versions reject stale saves or deliveries.

A paid custom customer may request one callback; preferred times are not confirmed appointments. The admin records completion. One consolidated revision changes the state to `REVISION_REQUESTED` and increments `revisionUsed` atomically. Concurrent submissions cannot consume more than one revision. The revision remains available after marking a document complete if it has not been used. Admin redelivery freezes version 2; earlier delivered versions remain accessible. A second revision requires a separate accepted scope/quote and is not automatically charged.

## Deployment and verification

Apply `prisma/migrations/20261207150000_agreement_studio/migration.sql` and regenerate Prisma Client before running this version. It adds three tables; it does not change existing marketplace order tables. No production payment, callback, document or email is created by the verification scripts.

Required runtime configuration: the existing database, Razorpay credentials/webhook secret, a JWT signing secret, canonical public app URL and transactional SMTP configuration. Email failures preserve workroom/download access and surface an explicit state.

Run:

```text
node --import tsx scripts/verify-direnote-virtual.ts --agreement-studio-only --port=55446
node scripts/verify-agreement-studio-browser.cjs
```

The isolated integration suite applies the actual migration and exercises authorization, captured prices, idempotency, callbacks, draft privacy, mandatory clauses, clickable PDF links, evidence, revision concurrency, version history and revoked access. Browser fixtures exercise the actual customer/admin components at 320px, 390px and 1440px in light and dark themes. TypeScript and targeted ESLint checks are required before release.


## Paid custom workrooms and signing

The INR 500 entry is separate from the INR 100 template selector. Checkout needs contact email and service consent, not a prefilled music licence or fabricated rights warranty. Once captured, the customer submits a freeform brief and may request a callback. Account callbacks update User.mobile and the associated team client card; guest callbacks create an unlinked contact without overwriting a registered account by unverified email. Draft delivery requires confirmed signing parties/emails and replacement of drafting placeholders.

Apply the additive `20261207180000_agreement_signatures` migration and regenerate Prisma. The sender must sign in to invite; each signatory must sign up/sign in with the exact invited email. Private tokens alone cannot reveal or sign the document. Drawn, typed and uploaded marks require placement and explicit consent. The server records the signatory account, name, immutable mark, consent version, database timestamp and document/evidence hash. Recorded signatures appear in the live document and PDF, with India time and timezone. These are recorded electronic marks, not certified DSC/Aadhaar eSign.

Signing locks the version against revision. Row locks prevent duplicate/replayed signing; changed, expired, superseded or refunded documents cannot be signed. Invitations expose no token to the purchaser. Uncertain SMTP delivery requires review rather than automatic resending.

Run `node --import tsx scripts/verify-direnote-virtual.ts --agreement-signatures-only --port=55446` for isolated account gating, callback persistence, custom pay-first briefing, typed/drawn/uploaded marks, timestamp, PDF, hash binding and concurrency checks.
