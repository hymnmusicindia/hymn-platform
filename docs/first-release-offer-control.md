# First-release offer control

Administrators with `system.manage` can pause or enable the offer at `/admin/promotions`. Read-only promotion viewers cannot change it. Changes are audited and preserve campaign dates, limits, prices, redemptions and payment records.

A pause blocks new free checkout reservations. A previously issued server-side checkout quote may complete only with its matching reserved redemption and release. Public offer banners, signed-out eligibility, pricing and resumed draft pricing respect availability. Re-enabling retains the existing eligibility rules.

For the initial production pause, run the explicit deployment script `npm run build:pause-first-release`. It builds first, verifies the canonical production database, pauses the existing promotion and verifies its persisted state. It does not run on application startup or subsequent normal `build` deployments. No credentials belong in this repository.

Verification: `node scripts/verify-first-release-toggle.cjs` covers pause/re-enable, new and existing reservations, redeemed history, auditing, permissions, origin checks, payload validation and safe errors. TypeScript, scoped ESLint and the 16 core regression groups also pass.
