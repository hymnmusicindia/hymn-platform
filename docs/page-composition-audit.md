# HYMN page composition review

This review preserves HYMN's palette, authentication, permissions, API payloads, payment calculations and distribution requirements. It starts with `/studio?view=projects` and extends to the shared customer and administrative interfaces. This is a bounded, evidence-based audit: a rendered route is not proof that every account state, dialog or transaction on it has been tested.

## Discovery and evidence

- 122 page entrypoints, including 21 dynamic route patterns.
- 76 literal query destinations discovered in application/component source. These include aliases, login return links and partial URL prefixes; they are not 76 independent working screens.
- 52 components contain dialog, drawer or quick-view entrypoints. Their inventory explicitly records that route screenshots alone do not verify them.
- The initial local production pass attempted 230 viewport checks across 115 URL/view targets. Seven were interrupted by client redirects. Some first-login screenshots contain the contact-number prompt; these are not treated as unobstructed page reviews.
- Expanded follow-up coverage includes Studio tabs, producer tabs, Admin modules, Team owner modules, public article/policy records and fixture project detail records. Exact outcomes are recorded in [the machine-readable inventory](page-composition-inventory.json).
- The broad follow-up production sweep captured 248 URL/view targets at seven widths: 1,736 checks, no horizontal overflow and no detected application error pages. Admin navigation keys with dedicated routes are recorded as probes, not additional supported query views. Producer tabs that require storefront setup show that prerequisite, not a verified populated catalogue.

The actual Next application runs at loopback against disposable PostgreSQL databases. Browser navigation is checked to remain on the local origin. Email and cron are disabled. Development users, memberships and projects exist only in the fixture database. No production customers, records, payments or messages are changed.

## Confirmed defects and implementation

| Interface | Before classification | Confirmed problem | Implemented composition |
| --- | --- | --- | --- |
| Studio Projects, empty | Incomplete visual composition | Text-only panel, repeated heading, weak discovery action | Compact Projects heading; original studio equipment drawing; engineer discovery and recording-readiness actions; concise preparation sequence |
| Studio Projects, populated | Significant layout improvement required | Undifferentiated linked cards; no search or status grouping | Responsive project library; All/Active/Needs you/Closed filters; project/engineer search; actual status, due date, deliveries and revisions; contextual order link |
| Studio home, new customer | Significant layout improvement required | Four zero statistics and an empty release pipeline compete with getting started | Hide zero-only customer statistics/pipeline until work exists; relevant original release illustration |
| Studio home, returning customer/producer | Significant layout improvement required | Promotional panel remains above actual work | Suppress introductory promotion when catalogue or active projects exist; continue-projects records link directly to workspaces |
| Studio home, refresh | Significant layout improvement required | Personal actions and configurable layout siblings reuse the same React key, causing duplicate next-action panels during asynchronous updates | Give siblings distinct account-scoped keys; repeated-rerender browser regression asserts exactly one actions region |
| Studio releases | Incomplete visual composition | Empty text block with no creation action | Record collection drawing; explicit Create a release action; distinct search recovery |
| Library | Significant layout improvement required | Generic folder icon and long explanation; failed loads can also show first-use invitation | Collection illustration and contextual action; one embedded page heading; hide redundant zero-only statistics; remove nested empty-state borders; display 0 KB accurately; distinguish failed relevant datasets from first use |
| Engineer discovery | Minor refinement required | No-match wording even when the roster is empty; error and filters share a generic panel | Distinct no-roster, filter-no-match and unavailable copy/actions; contextual studio/search drawing |
| Admin inquiries, payout profiles and managed-service review | Incomplete visual composition | Header-only pages when no records exist | Restrained, context-specific queue states; original review controls and disclosures remain intact |
| Shared record artwork | Minor refinement required | Failed image can leave an empty/broken thumbnail | Shared resized artwork component with decorative icon fallback and source-change recovery |
| Admin filled actions | Critical redesign required (control visibility) | Admin content overrides action foreground with page-text color, hiding labels against the filled background in both themes | Use the existing contrasting action-foreground token; no palette change |

Projects use the existing order route and actual database fields. No completion percentage, engagement figure, forecast, fake record or audio waveform is introduced. The small decorative bars in project thumbnails are an abstract equipment motif, marked `aria-hidden`; they are not audio samples or progress data. Existing project delivery/revision/audio workspaces remain responsible for playback and business actions.

## Visual assets and reusable components

`WorkspaceEmptyState` provides a split composition without imposing a marketing hero on populated workspaces. `WorkspaceIllustration` contains four original inline SVG drawings: studio equipment, record collection, file collection and search. They have no external requests, attribution dependencies or third-party photography licensing requirements. The SVGs use current theme tokens and scale without raster downloads.

`MediaArtwork` uses the existing HYMN artwork preview endpoint at a small requested size, lazy loading and async decoding. Existing customer artwork is retained. Failed artwork produces an icon fallback. No new external image host is introduced. Existing Lucide icons retain the repository's installed package/license.

The project library moves out of the home dashboard component while retaining its previous exports for existing imports. `StudioProjectSummary` adds optional presentation fields from existing columns; database models and API request bodies are unchanged.

## Reference research

The composition choices are informed by [Apple's collection guidance](https://developer.apple.com/design/human-interface-guidelines/collections), which distinguishes visual collections from textual tables, and [Spotify's desktop library redesign](https://newsroom.spotify.com/2023-06-20/spotify-desktop-experience-redesign-your-library-now-playing-views-customize/), which puts collection-specific search and filters beside the user's content. [Linear's interface refresh](https://linear.app/changelog/2026-03-12-ui-refresh) supplies a useful reference for scanability. [Stripe's payout transaction views](https://support.stripe.com/questions/find-what-transactions-were-included-in-or-impacted-a-payout-amount) support keeping financial summaries tied to real transaction detail. No reference assets or complete proprietary layouts are copied.

## Validation

- Final Next production build: compilation, TypeScript and generation of all 401 static entries completed against isolated PostgreSQL; the resulting build served the real-app verification runs. PowerShell reported a wrapper exit of 1 from Node's experimental JSON-module warning on stderr; the build log has no build/type error and ends with the completed route listing. The final build includes all presentation refinements.
- Core suite: all 16 regression groups plus request/update boundary regressions passed.
- Studio lifecycle integration: passed idempotent quote/payment, acceptance, two included revisions, paid revision, delivery, settlement, release handoff, participant/file guards and trust actions. The runner requires its dedicated `studio_fixture` database; an initial attempt against `visual_audit` was rejected by that guard, then rerun successfully in `studio_fixture`.
- Library end-to-end suite: passed at 1440, 390 and 320px, covering merged views, search, pagination, purchase/licence links, private downloads and no audio until preview.
- Composition browser suite: 154 cases across 360, 390, 768, 1024, 1280, 1440 and 1920px, light/dark, reduced motion; zero exceptions or horizontal overflow. Empty/one/nine projects, long titles/names, missing artwork, broken image requests, Library failure and search recovery are covered.
- Action contrast regression: shared Admin filled button tested in both themes against the WCAG 4.5:1 text threshold.
- Dashboard refresh regression: six parent rerenders retain exactly one next-actions region.
- Final database-backed production checks: 112 checks on 16 refined views; 70 on 10 populated customer/engineer views; 182 on 26 Studio lifecycle record views; 28 on four Team member views; 35 on five signed-out views. Together with the broad sweep, 2,163 post-change viewport checks completed without horizontal overflow or detected application error boundaries. Expected unavailable/prerequisite states remain separately recorded.
- Full source lint: 2,026 files, six existing errors and 211 warnings. Errors are the Next `no-assign-module-variable` rule in unrelated verification scripts: `verify-admin-desktop-api.ts`, `verify-admin-desktop-feed.ts`, `verify-creator-entry-routes.ts`, `verify-desktop-route-boundary.ts`, `verify-desktop-workspaces.ts`, and `verify-support-chat-api.ts`. Changed files have no errors; the artwork component retains a native-img optimization warning because it uses the existing resized preview URL and runtime fallback.

## Coverage limits and remaining work

Do not interpret this delivery as proof that every interface is design-complete. The follow-up integration pass now covers actual fixture purchases, producer delivery views, sample licences, release details, customer/admin project records, the enabled engineer workspace and a published client share card. Release QC records show their no-detailed-report state. The two public licence routes correctly remain unavailable: these lifecycle fixtures use simplified snapshots with version `fixture` and no buyer artist name or frozen identity, so they do not satisfy the existing public issued-grant guard. No guard was relaxed. Issued public agreements, populated QC evidence, referral, invitation/activation and performance variations still need suitable fixtures.

All 52 dialog-bearing components have been discovered, but not every dialog, drawer, role restriction, subscription state and feature flag has been visually exercised. Existing dedicated regression suites cover some workflows, not the full requested matrix. Team member and signed-out checks supplement the owner/customer/admin captures; they do not certify every permission combination.

The initial fixture showed an error boundary for `/admin/growth/reward-policy` because its required singleton configuration row was absent. The fixture runner now seeds that row using schema defaults; the application and reward calculations are unchanged. Sign-in/alias destinations and the prerequisite-dependent not-found state for `/studio/start` are recorded as unavailable/incomplete workflow inspection, not successful normal-page reviews.

Unmodified pages retain their existing designs unless a specific confirmed shared-control defect applies. Legal/financial disclosures, operational instructions and provider validation remain visible. Public informational, financial, creator onboarding and Team pages have not received speculative imagery or a blanket dashboard template.

Before/after evidence and per-route outcomes accompany this document. Reproducible runners are `scripts/verify-page-composition-live.cjs` and `scripts/verify-page-composition-components.cjs`. The component runner uses local mock routing/API responses; the live runner serves the real production build and database-backed fixture accounts. Their results are deliberately distinguished.

## Reviewable previews

| Composition | Before | Final component preview |
| --- | --- | --- |
| Projects, desktop | [Before](previews/page-composition/before-_studio_view_projects-1440.webp) | [After](previews/page-composition/after-projects-empty-dark-1440.webp) |
| Projects, mobile | [Before](previews/page-composition/before-_studio_view_projects-390.webp) | [After](previews/page-composition/after-projects-empty-dark-390.webp) |
| Populated project library | Existing cards | [Nine project/status fixture](previews/page-composition/after-projects-populated-dark-1440.webp) |
| Library | [Before](previews/page-composition/before-_library-1440.webp) | [After](previews/page-composition/after-library-embedded-dark-1440.webp) |
| Empty release collection | [Before](previews/page-composition/before-_studio_tab_releases-1440.webp) | [After](previews/page-composition/after-releases-dark-1440.webp) |
| Admin filled action | [Before page](previews/page-composition/before-_admin_audit_logs-1440.webp) | [Contrast fixture](previews/page-composition/after-admin-action-dark-1440.webp) |

The before Library capture includes the first-login prompt. The component previews isolate the changed composition in both themes; they are not screenshots of production customer data. Final real-app captures use the `refined-`, `populated-` and `integration-` prefixes. The 21 `overview-*.webp` sheets show the top of broad-sweep desktop captures for scanning; use individual captures and inventory outcomes for page-specific evidence. Run `node scripts/export-page-composition-previews.cjs` after the capture scripts to regenerate optimized previews.
