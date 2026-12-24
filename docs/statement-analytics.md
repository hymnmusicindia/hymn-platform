# Statement analytics

Both the dashboard Trends tab and `/analytics` use the authenticated `/api/analytics` read model. Imported royalty statement lines are the source for monthly performance, store revenue, territory and usage details. New successful imports appear without a separate analytics backfill. The existing revenue-sync cron continues to own ingestion, matching, deduplication and allocation.

Only imported statements without a rollback timestamp qualify. Customer catalogue access follows the manual owner when present, otherwise the uploader. Personal allocation queries always filter by the authenticated user, including for administrators. A catalogue owner does not receive visibility into another recipient's allocation.

Reports remain separated by statement currency. Reporting and sales months remain distinct. Unknown stream counts stay unknown; downloads and other quantities are not converted into streams. Negative adjustments retain their signs. Amounts preserve the ledger's six-decimal precision. No daily activity, unreported months or estimated listener data are generated.

Monthly bar charts and platform/country donut charts aggregate the same filtered statement lines as the table. Metric controls switch between streams, reported revenue and the user's allocated earnings. Keyboard focus, hover and tap expose values. Negative monthly totals draw below zero. Pie geometry uses positive net categories only, with negative adjustments kept in the legend, net total and detailed statement. When there are more than eight nonnegative categories, the remaining categories appear together; negative categories stay separate and the table retains every source line. Empty selections show an explanation instead of invented slices or months.

Reported revenue, the customer's gross allocation, the distribution partner's share, credited earnings and held earnings are separate fields. Historical credits are not a withdrawable balance. The payout view displays non-INR ledger balances in their original currency; the existing INR withdrawal operation rejects non-INR balances until an audited conversion is booked. This change does not convert currency, reallocate statements or credit balances again.

The legacy verified analytics table remains a fallback for accounts without imported statements. It is not combined with statement totals, which avoids counting the same report twice.

Validation: `verify-statement-analytics.ts`, `verify-statement-analytics-browser.cjs`, `verify-direnote-virtual.ts --reports-only`, and `verify-earnings.ts --isolated` cover the projection, UI interactions, import-to-view path, isolation, ownership changes, native balances and INR payout regressions.
