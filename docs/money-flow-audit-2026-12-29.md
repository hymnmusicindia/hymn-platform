# Money-flow audit — 29 December 2026

Rollout update, **30 December 2026**: the precision-widening migration described below was subsequently applied successfully through the verified production migration workflow. Existing values were preserved; no historical balances were repaired. The findings and deployment-pending statements below describe the original audit snapshot.

## Result and scope

The audit found accounting defects; the system should not be described as universally correct. This change fixes the confirmed defects below and adds regression coverage. Tests use disposable PostgreSQL databases and simulated payment providers. The production check used an explicitly read-only, repeatable-read transaction and returned aggregate counts only. No customer balances, payouts, charges, refunds or emails were changed by the audit.

Reviewed flows: royalty ingestion and reconciliation, split allocations, held-earning release, wallet currencies, payout reservation and beneficiary verification, Beat Store producer revenue and refund reversals, Studio settlement and dispute/refund recovery, recurring subscriptions, customer referral commissions and network allocation, and Yearly+ playlist/curator settlement.

## Confirmed defects and changes

| Severity | Defect | Change |
| --- | --- | --- |
| Critical | A single-currency wallet could receive INR service credits while already holding USD royalties. | Shared transaction-scoped currency guard serializes writers and rejects incompatible credits/reversals. Applied to royalty, split, beat, Studio and manual-adjustment writers. |
| Critical | Verifying a split recipient could count already-booked held earnings a second time and leave the pending balance unchanged. | Transfer booked pending funds to available, move the allocation from held to allocated, leave lifetime earnings unchanged, and write a zero-value release event. Legacy unbooked earnings retain their original credit path. |
| High | Negative royalty adjustments ignored splits; track rows could miss release-wide splits. | Apply effective, active/locked, accepted-recipient agreements to both signs, with track-specific agreements taking precedence over release-wide agreements. |
| High | Split earning rows stored two decimal places while the royalty ledger stored six. | Widen gross/net split amounts to DECIMAL(18,6), and distribute manual splits at six-decimal precision with conservation of the total. |
| High | Payout verification could change between eligibility checks, reservation and approval. | Lock the user, recheck the profile in the transaction, snapshot its version, and require a currently verified, unchanged beneficiary before approval/processing/payment. |
| High | Standalone split reversal could change only the display earning while leaving its booked allocation or pending funds intact. | Reject standalone reversal of booked allocations and require a reviewed financial adjustment. Legacy credited reversals also check currency and available funds. |
| High | USD royalty totals were labeled or added as INR in income/payout summaries. | Preserve native currency in source details/history; exclude foreign-currency totals from INR charts and INR withdrawal balances. No exchange conversion is invented. |
| Medium | Producer dashboard availability and lifetime payouts included unrelated wallet sources. | Read the producer source from the common income calculation. |
| Medium | Beat credits/reversals derived balance-after from the last ledger row, which could represent a held balance. | Use the persisted available balance under the currency lock. |
| Medium | Completed import jobs with intentionally ignored duplicate rows were flagged as incomplete. | Include ignored rows in the reconciliation count. |

The regular finance reconciliation now also flags cross-currency wallet entries and duplicate held-release credits, so these are visible beyond this one-time audit.

## Live read-only findings

Snapshot: **2026-12-29 14:34:06 UTC**. Source: `scripts/audit-money-readonly.ts`; aggregate output is retained locally in `.cache/money-audit-readonly.json` and is not committed.

| Check | Count |
| --- | ---: |
| Wallets checked | 2 |
| Nonzero wallet entries in another currency | 0 |
| Wallet balance versus signed ledger mismatches | 0 |
| Duplicate held-release credits | 0 |
| Completed import row-count mismatches | 0 |
| Imported royalty-line allocation mismatches | 0 |
| Approved/processing payouts without a verified profile | 0 |
| Negative wallet balances | 0 |
| Unmatched royalty rows | **5** |
| Referral revenue-evidence records needing reconciliation/adjustment review | **1** |

The five unmatched rows need catalogue matching and reviewed allocation. The referral evidence record needs recorded net-revenue/cost reconciliation before affected rewards can clear. These are unresolved operational items, not amounts automatically credited by this patch. Zero anomaly counts are evidence for the queries and snapshot above, not proof of completeness against external bank or provider statements.

Both live split-earning amount columns still had scale **2** at the snapshot. The new migration is prepared and tested locally, **not applied to production during this audit**.

## Validation

- `verify-money-flows-isolated.ts`: migration from a two-decimal baseline; signed/release-wide splits; micro-royalty precision; held-to-available conservation and replay; blocked unsafe standalone reversal; ignored duplicate imports; suspended/changed payout beneficiaries; cross-currency rejection and reconciliation signal; native currency reporting and producer source separation. Also executes the existing royalty-ledger, payout-KYC and income database integration suites.
- `verify-referrals-isolated.ts --payments`: migration/domain/lifetime/network/outbox/net-network/money-audit and payment-webhook integration suites. Includes self/duplicate/circular referral rejection, policy snapshots, recurring renewals, cumulative partial/full refunds, dispute ordering, stale evidence, holds/minima, payout reservation and replay. Old beat fixtures now create active producer profiles and declare sample rights, matching current checkout requirements.
- `verify-gateway-finance-isolated.ts`: settlement matching/import replay, wallet reservations, held transfers, provider settlement, timeout recovery, reversals and cancellation.
- `verify-studio-services-isolated.ts`: lifecycle, captured-payment idempotency, revisions, settlement, managed uploads, earning reversals, dispute holds, pending/failed refunds, ambiguous retry and late capture. Providers simulated.
- `verify-playlist-reviews-isolated.ts --pricing-only`: six-release allowance/concurrency, renewal/cancellation, captured amount checks, 80/20 curator split, grandfathered quotes, disputes, expiry and refund replay. Providers simulated.
- Subscription mapping, recurrence, exact plan-price validation and checkout-boundary tests pass. Recurrence test requires `--conditions=react-server`.
- Referral financial policy checks cover **58,824** rounding/cap cases and refund-event permutations.
- Income explorer browser tests pass at **1440, 390 and 320 px**, including mixed-currency exclusion, history, holds, fee review, duplicate clicks and uncertain-write behavior.
- Employee acquisition financial-domain tests pass: attribution, net-revenue evidence, partial refunds, historical rate preservation and concurrent payout reservation. The broader `verify-acquisition-isolated.ts` runner subsequently fails its unrelated CRM workflow fixture at line 31: it expects `2026-12-02T10:00:00.000Z`, while current scheduling produces `2026-12-29T20:15:00.000Z`. That wrapper is **not** reported as passing; the daily-work suite after it was not reached.
- TypeScript `tsc --noEmit` passes. Next.js webpack **compile-mode** production build passes; this does not claim a full prerender/deployment test.

Expected unique-constraint/serialization errors appear in concurrency test logs; assess the final assertions and suite result rather than interpreting every rejected duplicate as a defect. Windows PowerShell can report redirected stderr as a native command error; fixture runners explicitly propagate the Node exit code.

## Deployment and remaining limits

1. Deploy `20261229193000_split_earning_precision` before relying on micro-royalty persistence. It widens two columns; it cannot reconstruct fractions already rounded away. Any historical correction requires original statement evidence and a reviewed adjustment.
2. The wallet remains one currency per user. Conflicting new credits fail closed and need finance reconciliation/retry. Concurrent multi-currency balances and currency conversion are not implemented by this patch.
3. Existing payouts without a beneficiary-version snapshot still require current verification, but cannot gain a historical version snapshot retroactively. Review legacy requests before release.
4. Negative adjustments follow the applicable agreement for the statement period. Historical sales-period ownership disputes still need source evidence and finance review.
5. This is code, database-invariant and simulated-provider coverage. It does not certify external bank balances, real gateway transfers, tax liability, every historical export, or previously rounded source data. No live payout was sent to test the system.

Run read-only inspection with `node --conditions=react-server --import tsx scripts/audit-money-readonly.ts` using securely configured database access. Never substitute a production URL into isolated test runners.
