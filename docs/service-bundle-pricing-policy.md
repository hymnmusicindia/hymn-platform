# HYMN service bundle launch policy

The initial `/bundles` launch is a team-quoted discovery and callback flow. It does
not create orders, apply discounts or grant distribution/review credits. The
customer's selection is enquiry context, never payment or entitlement authority.

## Commercial target

HYMN's selected minimum retained contribution target is **30% of the package
price**, after producer payouts, fulfilment costs, payment fees, applicable tax
liabilities and refund/referral reserves. This is a pricing target, not a claim
about current profitability, and is not yet enforced by a bundle checkout.

Do not invent fulfilment costs. Verify and record the actual all-in cost of each
included distribution slot and HYMN editorial review before offering a discount.
Preserve the producer's current 70% share of the full selected beat licence price;
do not fund a benefit by reducing the producer's payout. Independent curator fees
remain separate and payable in full.

For each written quote, calculate in integer paise with liabilities rounded up:

    retained = collected package price - producer payout - fulfilment costs
               - payment fees - tax liabilities - refund/referral reserves
    required retained contribution = ceil(package price * 30 / 100)

Accept a quote only if all costs are known and retained contribution meets the
target. If it does not, increase the package price, remove an included benefit or
decline the offer. A low-priced beat does not automatically qualify for a free
service. Do not describe the 30% beat commission as HYMN's net profit.

## Customer terms

- Confirm the beat, licence, final payable price and exact included benefits in
  writing before purchase. Do not promise unapproved discounts or invented savings.
- An included distribution benefit covers one single's base fee only. QC, rights
  and store acceptance still apply; optional extras are separately priced.
- An included review means one HYMN editorial review. Never guarantee placement,
  streams or audience growth. It does not cover independent curator fees.
- Check subscription and first-release eligibility to avoid redundant benefits.
- Agree benefit expiry, cancellation and refund terms before accepting a bundle
  payment. No bundle payment or redemption mechanism is part of this launch.

## Automatic checkout activation requirements

Before enabling automatic bundle sales, implement a server-owned, verified cost
policy; margin validation on every quote; immutable paid order snapshots;
idempotent captured-payment fulfilment; owner-bound, single-use benefit grants;
safe concurrent redemption; and refund/dispute revocation with treatment of used
benefits. Test tampering, payment replay, double redemption, stale prices,
subscription/promotion stacking, optional add-ons and payout preservation in an
isolated database before activation. Browser callback tests do not verify these
future financial features.
