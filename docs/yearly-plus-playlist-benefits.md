# Yearly+ playlist benefit and curator fees

New independent playlist reviews allocate 20% of the standard fee to HYMN and 80% to the curator. Active Yearly+ members can use one discounted pitch per owned HYMN catalogue release, for six distinct releases per subscription term. HYMN reviews are half price. Independent reviews waive the full HYMN 20% share, preserving the curator's original 80% payout. External tracks remain full price.

Examples: a Rs50 HYMN review becomes Rs25. A Rs125 independent review becomes Rs100; the curator receives Rs100 in both cases. Standard prices and member prices are displayed separately before payment. Selection, streams and placement are never guaranteed.

A user-scoped advisory lock and subscription row lock serialize allowance reservations across playlists. The term identity is subscription ID plus current-period start (purchase date for manual subscriptions). Quotes record standard, discount, curator amount, HYMN amount and term in the existing immutable checkout audit. Pending checkouts reserve allowance until cancelled; fully refunded reviews restore it. An unpaid cancellation uses the existing REFUND_PENDING state without a payment ID, displayed as cancelled/no payment taken. Late captured payments are attached to that record and queued for a full refund, never a review. The reconciliation scanner checks these cancelled orders too.

Curator settlement batches, income history, income totals and the HYMN revenue ledger use the recorded allocation. Old reviews without a split snapshot retain the original full curator payout. Completed reviews recognize HYMN revenue; unresolved, waiting and disputed reviews do not recognize earned HYMN commission. Full refunds net to zero. Current terms are versioned; no prior checkout is repriced. No production schema migration is required.

Quick-release copy across plan cards, comparisons and the subscription selector states a typical 2–7 days after approval, subject to store processing and holiday closures. It is not a guarantee or a bypass of QC or blackout dates.

## Additional benefits to consider (not advertised or enabled)

- Self-service release launch kits: pitch templates, rollout checklists and reusable assets. Low marginal delivery cost.
- One group strategy clinic per month, with capacity limits. More efficient than unlimited individual A&R sessions.
- One capped Studio voucher per term with a minimum booking amount and a commission floor. Helps cross-service conversion without discount stacking.
- Label-level catalogue exports and saved reporting views. Useful for the existing multi-artist audience with low recurring labour.

Yearly+ is Rs1999 versus Annual Rs1099: Rs900 incremental subscription revenue. Six HYMN discounts for catalogue reviews forgo Rs150, leaving Rs750 before support, infrastructure, processing and other costs. Independent review prices can reach Rs10000: six full 20% waivers could forgo Rs12000 of commission, plus payment-processing expense. The currently requested full waiver is implemented without an undisclosed cap. A future clearly disclosed per-pitch discount ceiling or eligible-fee range should be considered before marketing this as guaranteed profitable. Never promise fabricated savings or unimplemented perks.

Validation: isolated PostgreSQL integration with all gateway calls mocked; Yearly+ desktop/mobile checkout previews; TypeScript; playlist-only route authorization and revenue-report regressions; Next production compile. The separate historical recommendation-mail fixture can fail in its existing concurrent email-log scenario; pricing-only mode isolates this feature's database suite without changing that workflow.
