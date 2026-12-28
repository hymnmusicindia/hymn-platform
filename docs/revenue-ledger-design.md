# Customer-first revenue workspace

The ledger is the primary working surface. A compact four-part summary stays above it; source/monthly charts and settlement/transfer tools are progressively disclosed below. Existing revenue calculations, gateway tools and funding filters are retained.

## Record structure

Each clickable row shows profile photo (with initials fallback), account name and email, collected amount, service/purchase, evidence status and date. The entire row is a native keyboard-operable button. Transaction references, currency, funding and commission details move into a focus-contained detail drawer. Narrow panels use a compact layout based on container width, including when a desktop sidebar is open.

The ledger supports search by customer/service/reference, entry-type filters, sorting, pagination and filtered CSV export. Export values use the shared CSV escaping policy. The previous wide table's generic display controls and selection checkboxes are unnecessary for this read-only ledger.

The drawer starts with a persistent at-a-glance strip for recorded lifetime payments, live releases and drafts, followed by Transaction and Customer overview sections.

## Detail hierarchy

1. **Customer identity:** photo, name, email, current account state and joined date.
2. **This transaction:** amount collected, evidence, service, purchase/project, recorded date, HYMN share, funding, redeemed credits, copyable reference and related-record link.
3. **Customer overview:** recorded lifetime receipts by currency, count of paid transactions, first/latest payment, INR service breakdown, current subscription entitlement, catalogue counts and recent releases, support/project counts and customer-workspace link when permitted.

Customer totals use stable stored account IDs. Names and emails are never used to guess account links. Lifetime totals use the full loaded ledger rather than the visible search, period, source or funding filter. They describe recorded receipts, include manual confirmations, add no cash for credit/covered/commission-only entries and are not a net customer balance. Refunds are reflected only where present in the source ledger. Mixed currencies are never added together. Existing INR-only overview charts retain their currency exclusion notice.

Profile identity is enriched in a batched server read. Studio payments resolve to their customer through the stored order relation. Current customer context is loaded on demand, read-only, with private/no-store responses. Finance permission is required; release counts and support/project data retain their separate permission gates. Ownership includes explicitly assigned manual releases and excludes unassigned manual records. An expired subscription is not considered entitled merely because its stored status is active.

Loading, retry, unavailable-account and unlinked-account states are explicit. Profile failures preserve the transaction and recorded totals. Request cancellation prevents older customer requests from replacing newer selections. Native dialogs provide Escape, focus containment and return focus to the originating row.

## Validation

- `scripts/verify-revenue-report.ts`: revenue arithmetic, currencies, funding labels and customer ID isolation.
- `scripts/verify-revenue-customer-context.cjs`: finance authorization, permission gates, ownership, entitlement expiry, bounded recent releases, controlled errors and enrichment preserving receipt amounts.
- `scripts/verify-revenue-ledger-browser.cjs`: both themes at 1440, 1024, 390 and 320px; narrowed desktop containers, search, pagination, covered/credit labels, keyboard drawer, retry, lifetime totals, links, charts and overflow.
- TypeScript and Next.js production compile mode.

Browser screenshots use synthetic customer records. No schema migration, live payment mutation or customer email is needed.
