# Marketplace promotions and connected discovery

## Entry points

- Sellers: `/marketplace/promote`, linked from Producer dashboard and Engineer Studio.
- Operations: `/admin/marketplace-promotions`, linked from admin navigation and promotion redemptions. Requires `services.manage`; issuing refunds additionally requires `wallets.adjust`.
- Buyers: `/beat-store` defaults to recommended / “For your sound”; `/studio?view=engineers` combines genre fit with labelled sponsored slots.

## Commercial rules

Daily pricing starts at **₹40**, caps at **₹80**, and updates once per Indian calendar day. The server measures the previous 28 days of deduplicated marketplace visitor-days, sponsored impressions and sponsored clicks. It adds ₹1 for each 25 average daily visitors, plus at most ₹5 from click/impression engagement once there are at least 500 impressions. The combined increase is capped at ₹40. These are operational browser counts, not independently verified human reach.

Campaigns last 1, 3, 7, 14 or 30 continuous 24-hour periods. Daily price and total are saved before payment; an active campaign never reprices. The UI requires explicit agreement to labelled placement opportunities, no performance guarantees, no auto-renewal, and a clock that continues during a voluntary pause. Acceptance and the quote are audited.

Promotion buys discovery opportunities, not guaranteed views, sales, orders, verification, publication approval or payout rights. Existing beat licences, engineer pricing, creator revenue shares and withdrawal holds are unchanged.

## Discovery and disclosure

- Organic beat ranking matches genre, tempo (including half/double time), mood and musical key. Catalogue releases carry more weight than purchases, and meaningful listening contributes only when the existing artist analytics preference is enabled. Signals are account-scoped. Scores and short reasons are passed to the browser; the underlying private catalogue and listening records are not.
- Cold-start results use recency. Explicit price, BPM and newest sorting remain respected. The full supported 40–300 BPM range is visible by default; the old implicit 60–180 filter no longer hides outlying beats.
- Sponsored results rotate hourly among eligible matches. The first organic result stays first; the next result can be sponsored. There is at most one promoted slot per five results, with one slot permitted in shorter lists of at least two items. A single-result list has no order to boost.
- Filtering happens before placement. Personalised sponsored beats require a strong sound match unless the artist explicitly chooses the matching genre. Engineer availability, ownership, publication state and capacity are rechecked before displaying paid placements.
- Beat cards show **AD before the title** and a lightning icon after the producer’s name. Engineer cards show lightning plus **Sponsored** after the name. These identify paid promotion separately from verification.
- Impressions require the badge to remain at least half-visible for one second. Impressions and clicks deduplicate a browser per campaign per UTC day. Metrics are operational discovery counts; clicks are not sales.

## Service bridges

The Beat Store and engineer discovery include an account-scoped next-step section:

1. A licensed beat opens engineer discovery with the purchase and genre attached.
2. An existing Studio project opens that workspace rather than encouraging a duplicate purchase. An approved master points back to the project’s distribution handoff.
3. A review/live release opens playlist options with its release ID. Otherwise the artist can prepare a release.

Existing licence creation, beat-to-Studio attachment and approved-master handoff remain the source of truth. These links never create a release, purchase a service or submit a pitch automatically.

## Payment, recovery and finance

- Only active accounts can purchase promotion for their own published, enabled beats or available mixing/mastering listings. One active/pending campaign per target prevents stacking boosts.
- Checkout uses a durable campaign and request key. A lost order-creation response enters payment review; recovery searches for the original provider receipt rather than creating another charge.
- Activation requires provider-verified captured amount, currency and order binding. Browser confirmation additionally verifies the checkout signature. The webhook uses the existing verified-signature entry point.
- Payment replay cannot extend campaign duration or reactivate refunded/stopped campaigns. A late capture after cancellation goes to finance review, not live placement.
- Pausing, resuming and ending are audited. Eligibility is checked again on resume and while serving results. Expired, hidden, suspended or unavailable targets do not buy visibility.
- Refunds stop campaigns, use finance permissions and an audited reason, and remain pending on ambiguous outcomes. Recovery reads the provider’s cumulative refunded amount; it does not blindly issue another refund. Disputes conservatively suspend delivery for review.
- Existing Studio automation recovers a bounded batch of campaign payments/refunds and marks elapsed campaigns expired. Merchant webhook retries and seller “Check payment” provide additional recovery paths. Existing cron scheduling must continue running.
- Revenue appears under **Marketplace promotions**, wholly HYMN-owned, net of recorded refunds. Payments needing review/refund resolution are shown as awaiting allocation. No creator wallet is credited for buying an advertisement.
- Public or previously promoted beats are archived on removal so campaign/payment references and delivery files survive.

## Schema and rollout

`20261230010000_marketplace_promotions` adds the campaign table, foreign keys, unique payment/retry identifiers, target checks, daily-price/total checks and paid-activation constraints. `20261229193000_split_earning_precision` widens existing split amounts to six decimals. Both were applied successfully on **30 December 2026** through the repository’s canonical-owner migration workflow. No customer balances, charges or payouts were changed by deployment.

Do not use `prisma db push` on production. Existing payment webhooks and revenue loading tolerate the campaign table being absent during a staged application rollout; seller checkout stays unavailable until its schema is ready.

## Verification

- `verify-marketplace-isolated.ts`: real disposable PostgreSQL, baseline-to-migration SQL, price floor/cap, taste privacy, sponsored rotation, target ownership/publication, bound captured payments, duplicate checkout/payment events, pause/resume, hidden/expired listings, late cancellation captures, full/refund recovery, ambiguous order recovery, revenue reversal and database price constraints. Provider calls mocked; no live payment or email.
- `verify-marketplace-promotions-browser.cjs`: dark/light, 1440/390 px, terms/price review, duplicate-click protection, payment confirmation, pause/resume, AD/lightning labels and overflow checks.
- Existing revenue report/domain and revenue-ledger browser tests pass, as do Beat Store card/audio-control tests at 1440/768/390/320 px. The Beat Store fixture was updated to provide the existing `usePathname` navigation mock.
- TypeScript and Next.js webpack production compile-mode checks pass. Compile mode does not certify full prerendering or a live gateway purchase.

The design canvas contains screenshots of the working seller UI. Campaign dates and activity in preview fixtures are examples, not production reach claims. No live campaign was purchased during verification.
