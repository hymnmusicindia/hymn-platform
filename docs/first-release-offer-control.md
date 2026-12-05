# First-release offer control

Administrators with `system.manage` can pause or enable the offer at `/admin/promotions`. Read-only promotion viewers cannot change it. Changes are audited and preserve campaign dates, limits, prices, redemptions and payment records.

A pause blocks new free checkout reservations. A previously issued server-side checkout quote may complete only with its matching reserved redemption and release. Public offer banners, signed-out eligibility, pricing and resumed draft pricing respect availability. Re-enabling retains the existing eligibility rules.

For the initial production pause, run the explicit deployment script `npm run build:pause-first-release`. It builds first, verifies the canonical production database, pauses the existing promotion and verifies its persisted state. It does not run on application startup or subsequent normal `build` deployments. No credentials belong in this repository.

Verification: `node scripts/verify-first-release-toggle.cjs` covers pause/re-enable, new and existing reservations, redeemed history, auditing, permissions, origin checks, payload validation and safe errors. TypeScript, scoped ESLint and the 16 core regression groups also pass.

## Recovering an unpaid draft

`scripts/recover-paused-offer-draft.ts --release-id=<id>` previews standard pricing. The explicit `--apply` operation removes campaign tags, preserves uploads, excludes this draft from future offer claims, invalidates its review and writes an audit entry. It refuses drafts with orders, payments or promotion reservations. Run with the canonical production environment and `node --conditions=react-server --import tsx`.

The separate `--send` operation requires the recovery audit entry and sends a deduplicated HYMN apology/retry email to the draft owner's saved address. The message states that standard charges apply, without inventing prior release history. It does not charge a saved payment method or submit the release for the artist.

When SMTP credentials exist only on the host, use `--queue-email` instead. It uses the existing release outbox with a draft-status and recipient guard. The authenticated release-email cron can deliver that exact log ID with the host's credentials. Verify the stored `sent` status and provider reference before reporting delivery.

Older open pages detect a removed offer in the save response, refresh pricing and require another review before payment. Account cards verify availability before displaying an unpaid free-release badge. Submission start/failure events record a bounded phase, so diagnosis survives hosting log rotation without storing payment data or raw error text.

`node scripts/verify-release-offer-retry-browser.cjs` tests the actual review/confirmation flow at 390 and 1440 px: stale offers never reach payment; standard pricing reaches a mocked gateway at INR 149 with no promotion. No real payment is made.

Pre-payment validation can also require an Instagram profile when an artist cannot be uniquely matched. Review errors now appear inside the review dialog, rather than behind it. Structured artist names in validation errors open the existing artist-card editor directly. The browser regression covers this error and correction path at both widths. The artist must supply the correct link; the system does not invent artist identities or bypass validation. Use `--needs-instagram` with the support email operation when this requirement was verified.

Instagram is now mandatory for artist profile creation and before continuing from the first artist step, including older saved cards. New draft verification also enforces it server-side. Missing client or server required fields open a shared popup listing the exact problem and a fix action. This covers genre, language, artwork, rights, track metadata, dates and artist profiles; it never starts payment while information is missing. Existing submitted-release identities and paid historical corrections retain their previous rules. The browser regression covers first-step Instagram, multiple client-required fields and server-required language at both widths.
