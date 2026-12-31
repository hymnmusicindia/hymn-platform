# Purchase journeys and conversion measurement

## Customer experience

- The Studio entry uses the account's HYMN Music profile image and first name, with an initials fallback. HYMN Music branding stays separate from the STUDIO wordmark. The introduction appears on entry, can be skipped or dismissed with Escape, and automatically exits after 2.8 seconds plus a 720ms transition. Reduced-motion preferences remove the slide and fade. Background interaction and focus are restored when it closes.
- Artist Studio gives corrections priority over drafts. A saved draft links directly to its existing release; the next task uses persisted audio, artwork and metadata completion values. This checklist does not replace QC or promise acceptance.
- Post-purchase recommendations show one contextual next action. Other services sit behind a disclosure. Beat purchase details carry the purchase ID into engineer discovery, preserving the existing licence/credit handoff. Distribution submission links to release progress before another purchase.
- Checkout displays the quoted total in the payment button, preserves selected items on failure, shows the order/subscription reference after confirmation, links to purchase files or subscription status, and exposes refund terms and payment help beside the action. Subscription authorisation remains distinct from verified capture.
- Consultation actions explain the next step. The existing A&R quote remains ₹600 for the first hour and ₹400 for each additional hour.
- Subscription badges describe usage rather than claiming unsupported popularity. Priority support is presented without an unverified 24/7 availability promise. Yearly+ feature copy describes eligible special prices and the six-release term limit without revealing internal commission accounting. Per-track checkout eligibility/pricing remains authoritative.
- Existing licence details, engineer portfolios/reviews, catalogue selection, login return paths and draft saving remain the source of evidence and context. No fabricated review counts or results were introduced.

## Admin Growth

`/admin/growth` now includes eight service funnels: beats, mixing/mastering, distribution, playlist reviews, consultation, agreements, subscriptions and creator promotion. Existing `audit.read` permission protects the page.

The ordered stages are Viewed → Selected → Checkout → Payment → Paid. The report counts unique browser sessions per service and viewport category, using events in chronological order inside the selected 7/30/90-day window. Repeated clicks and retries do not create extra sessions. Earlier cross-service CTAs do not invalidate a later ordered journey.

“Selected” includes explicit service actions and viewing an existing payment/quote control. “Checkout” includes a visible quote/payment control or opening the gateway. “Payment” means requesting/opening payment. Errors and dismissals count sessions, separately from the ordered funnel. These are workflow indicators, not claims about a person's intent to abandon a purchase.

Payments are recorded only by server-side confirmation functions, with a unique service/payment key. A matching authenticated service payment attempt from the previous 30 minutes supplies the session and viewport category. Unmatched confirmed payments still appear in verified gross receipts under unknown device; they do not invent earlier funnel steps. The device filter therefore excludes unknown-device receipts unless All devices is selected. Credits-only/no-charge orders are not cash purchases. Renewal captures can appear as unmatched verified receipts.

INR totals are gross captured receipts, not HYMN profit, commission, royalties or refund-adjusted revenue. This report does not replace the financial ledger. Historical sessions before rollout are unavailable; data is not backfilled or estimated. SQL uses explicit UTC filtering independently of the database host's timezone.

## Data and availability

Uses the existing `growth_events` table; no migration or additional analytics vendor is required. The new funnel is independent of the legacy campaign analytics feature flag. Browser payloads allow only a random session/event UUID, service, stage, viewport category and an enumerated failure category. The server can associate an authenticated account reference with confirmed payments. It does not accept browser payment amounts or success claims, URLs, search terms, message text, filenames or payment credentials.

The endpoint checks the configured public origin, request size and rate limit. Staff sessions are excluded. Browser measurement honours Do Not Track, Global Privacy Control and the browser-specific opt-out on the Privacy/Cookie policy pages. Logout and switches between accounts clear the measurement session ID. A guest-to-sign-in handoff preserves the anonymous journey so login does not artificially split the funnel. Detailed consented listening/personalisation remains a separate preference. Opting out of browser measurement does not delete required business payment records.

Measurement failures never change payment or fulfilment decisions. Browser reports can be incomplete because of privacy controls, navigation or connectivity. Confirmed events are idempotent. Errors already handled inside a workflow remain customer-facing there; provider failure events are also observed without changing existing gateway callbacks.

## Royalty policy discrepancy — deliberately unresolved

The owner explicitly chose to retain current rates and review policy separately. One-time release rates (10%), six-month rates (5%), annual/Yearly+ rates (0%) and saved release agreements are unchanged. The subscription comparison uses “Plan royalty deduction” rather than incorrectly attributing the legacy rates to the distribution partner. Reconcile the zero-additional-commission project instruction with the configured terms/accounting in a separate policy review before changing rates or reclassifying deductions.

## Verification

- `node scripts/verify-conversion-ui.cjs`: 1440/390/320px, both themes, image fallback, dismissal/re-entry, focus and inert restoration, reduced motion, contextual purchase links, draft task, payment callbacks, failure/cancel telemetry and opt-out.
- `node scripts/verify-conversion-report-ui.cjs`: eight services, device links, responsive admin report and honest empty states. Screenshots use clearly marked fixture data.
- `node --import tsx scripts/verify-conversion-isolated.ts`: guarded localhost PostgreSQL fixture, schema/payload privacy, rejected success spoofing, chronological retries, payment deduplication, matched/unmatched receipts, gross amount and date/device filtering. On a space-constrained Windows workspace, set `HYMN_TEST_TMP` to a temporary directory on a disk with space. The fixture never uses production credentials or sends emails.
- `node scripts/verify-sidebar-and-studio-welcome.cjs`: existing shell, keyboard, reflow and introduction regressions.
