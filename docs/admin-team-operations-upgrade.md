# Admin and Team operations upgrade

## Daily work and navigation

Admin opens on **Needs attention** and Team opens on **My day**. Existing query links still open the requested module or task. The queues combine authorized records with links to their specialist tools, waiting-party filters, recorded deadlines, aging and owner visibility. Counts describe a bounded snapshot, not a platform-wide total. Missing ownership is labelled as not recorded. Source failures retain the previous snapshot and report incomplete coverage.

Navigation has quieter categories, fewer repeated icons, optional pinned destinations and permission-filtered workflow help. Pins store module identifiers locally in the browser. Section navigation supports keyboard movement and shareable section links. Existing capacity, handoffs, CRM, saved views, ledger and task systems remain the underlying tools rather than parallel replacements.

## Creator enrollment

Completed producer storefronts activate through self-service. Engineer enrollment creates a workspace and listing without a manual application decision. An engineer starts **UNVERIFIED** with payout setup incomplete; enrollment does not award a verification badge, clear payout requirements or change the user's account role. Existing paused or restricted accounts remain restricted. Individual beat quality, rights, sample and publishing checks remain in place.

Retired approval mutation endpoints return HTTP 410 after authentication and authorization. Historical applications remain available as evidence. Team creator operations are now a searchable directory. Obsolete automatic application-review tasks are no longer generated. Engineer administration supports searchable active/paused listings and recoverable form saves.

Enrollment serializes concurrent requests and retries transaction conflicts. A repeated request returns the existing profile without reopening paused services or duplicating the welcome notification.

## QC evidence

Admin and assigned Team reviewers use the same saved-submission comparison and history reader. Team history access first validates the workspace, assigned task, permissions and self-review rules. It does not grant unrestricted catalogue access. Customer-facing explanations continue to use HYMN branding.

Correction fields are selectable and reusable private review snippets are available in both review paths. Switching Team reviews clears decision notes and fields. Older asynchronous responses cannot replace the currently selected review.

## Supporting operations

- Incidents use existing AdminTask records with impact, owner, investigation stage, resolution, follow-up and history. Writes are idempotent and reject stale versions. Resolving a case requires an outcome and cause.
- Email records support search, filters, exports, source links and recoverable retries. Retry feedback displays the returned delivery state rather than implying receipt.
- Payment-event inspection highlights failures and preserves verified-event requirements for replay.
- Royalty detail exposes statement identifiers, source line numbers, original currency, allocations, holds and commissions without changing earnings calculations. Allocation does not imply payout.
- Operational reporting shows recorded review decisions and measured elapsed review intervals. It excludes intervals without a recorded start, labels capped coverage and uses UTC days. These are elapsed clock hours, not business-hour SLA measurements or employee ratings.

## Deployment and verification

No schema migration is required. `scripts/retire-creator-approval.ts` defaults to a dry run; `--apply` writes a local backup before changes. The production dry run found zero eligible pending storefronts, pending engineer enrollments or obsolete approval tasks, so no production conversion was applied.

Validation includes TypeScript, the Next.js production compile mode, isolated PostgreSQL enrollment/producer/incident/royalty fixtures, permission and QC-history checks, and browser recovery/navigation checks in both themes at 1440px, 390px and 320px. Compile mode is not a full prerender build. Browser fixtures use synthetic records; they do not send live emails, approve real releases or change balances.

Primary verification scripts:

- `scripts/verify-operations-rollout.cjs`
- `scripts/verify-operations-rollout-browser.cjs`
- `scripts/verify-team-qc-review-state.cjs`
- `scripts/verify-acquisition-isolated.ts --creator-approvals-only`
- `scripts/verify-acquisition-isolated.ts --creator-onboarding-only`
- `scripts/verify-release-review-context-route.cjs`
- `scripts/verify-release-review-context.cjs`
- `scripts/verify-manual-qc-actions-browser.cjs`
- `scripts/verify-sidebar-and-studio-welcome.cjs`
- `scripts/verify-producer-onboarding-upgrade.cjs`
