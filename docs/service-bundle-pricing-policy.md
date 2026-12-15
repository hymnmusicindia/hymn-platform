# HYMN music plan and bulk checkout policy

`/bundles` is a four-step preference wizard with real catalogue selection, an itemised estimate and direct service checkouts. Callback is optional. Beat, Studio, distribution and playlist review orders retain their own payment and fulfilment contracts; the estimate is not a single combined payment.

## Offers and funding

All new offer arithmetic uses integer paise, server-owned prices and quantities from 1 to 20. Automatic non-exclusive beat offers are 5% for 3–4 different beats, 8% for 5–9 and 10% for 10–20. Producer payouts retain 70% of each original licence price, rounded up per item. Exclusive licences and self-purchases do not qualify. HYMN3, HYMN5 and HYMN10 are minimum-quantity aliases for the same best eligible offer, never additional discounts. Existing administrator-created coupons retain precedence; another coupon replaces rather than stacks with the automatic offer.

Approved Studio listings receive 3%, 4% and 5% off at the same quantity thresholds. The engineer retains 80% of the original project price. A bulk Studio order is one project covering the selected number of tracks, with revisions and the conservative delivery estimate scaled to that scope. An existing beat-customer price is available only for one track with a valid owned source purchase and does not stack with bulk pricing. Both delivery approvals remain necessary before settlement.

Offer quotes reserve 8% of original gross price for payment, refund and referral liabilities. Beat credits are further capped so collected cash covers producer payouts, that reserve and an 8% contribution floor. Remaining credit stays in the account. Cash revenue is allocated exactly across beats; redeemed credit is not reported as cash commission. Credit redemption uses whole rupees and leaves at least INR 1 for any nonzero provider payment. Studio bulk offers do not redeem checkout credits.

These are contribution safeguards, not a guarantee of net profit or verified all-in costs. At maximum Studio discount, 15% of original gross remains before the 8% reserve and actual operating/tax liabilities. Monitor actual costs and change approved prices or offer policy when required. Do not fund discounts by reducing supplier shares or invent savings, guaranteed placements or free entitlements.

## Distribution and adjacent services

The explicit beat-linked package costs INR 120 for one single with one track. It requires an owned, active licensed purchase linked to the draft, and is not described as a discount from the standard INR 99 standalone single. Existing linked drafts keep their existing selection. Subscription coverage and eligible first-release base-fee offers retain precedence. Optional UGC and Content ID fees, rights checks, metadata, audio, review, QC and store acceptance remain applicable. HYMN's release-level lifetime royalty share is based on the selected plan and shown before submission.

Protected package metadata is carried by the server, not accepted from draft autosave. Checkout and final submission revalidate the licence, ownership, track count and frozen payment quote. Payment capture, amount, currency and signature must verify before fulfilment. Credits and recovered orders use the canonical quote amount.

Adjacent service prompts are optional. HYMN editorial review and independent curator fees remain separate; review never guarantees playlist placement. There is no speculative free distribution/review grant or automatic reward issuance.

## Retry, cancellation and refunds

Reuse the saved Studio request key and frozen project scope when retrying. A changed title, track count or source purchase requires a new project. Paid checkout reopening in the wizard leads to purchased work instead of silently purchasing again. Starting the same beat release concurrently reuses one owned draft.

Existing refund and dispute processing revokes access and reverses supplier/referral entries. Only a completed full cash refund restores the actual credits redeemed on a new bulk beat order, as account credit, once through a unique ledger key. Partial refunds do not restore all credits; disputes do not automatically grant them back. No credit is refunded as cash.

## Validation

Run the offer matrix, responsive browser and hydration tests, scoped TypeScript check, distribution pricing/enforcement checks, checkout persistence/error checks and isolated PostgreSQL/payment-SDK integration suite before deployment. The isolated suite exercises real route handlers and signed local test-provider responses without live charges or customer emails. Production verification is read-only. These checks cover named scenarios and are not a claim that every possible failure has been eliminated.
