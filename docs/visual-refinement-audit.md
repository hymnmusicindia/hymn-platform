# HYMN visual refinement audit

Audit started: 2 December 2026. Palette: unchanged. Scope: presentation and interaction only.

## Evidence and coverage

[Route inventory](visual-refinement-routes.json) lists 122 page entrypoints discovered in the repository. Inventory is not proof of visual inspection of each route.

The local Next.js server was started with an isolated, unavailable database URL and email disabled. Its instrumentation compilation did not finish serving the requested routes during the baseline attempt. No production database was used. The initial before/after comparisons are **isolated component previews**, using real client components, compiled Tailwind and CSS Modules, mock navigation and mock API responses. A later completed production build was also served locally against disposable PostgreSQL, with the actual-route results recorded separately below. Neither dataset contains production-account records.

Preview surfaces: homepage hero and creator section, curator application, playlist marketplace, producer setup, admin dashboard, Team workspace, and artist home. The artist preview initially failed because its mock response omitted personal-workspace arrays; production code was not changed to conceal the fixture failure. Dynamic Next.js components are adapted only in the preview runner.

Widths: 360, 390, 768, 1024, 1280, 1440 and 1920 pixels; light and dark themes. This checks representative shared surfaces, not all 122 routes or all authorized workflows. Real-data long-name, expired-session, checkout, audio playback, drag-and-drop, owner permission and live database checks remain outside this visual fixture's coverage.

## Defect inventory

| Area / component | Evidence | Correction | Regression risk |
| --- | --- | --- | --- |
| Hero / VisitorReleaseHero | Preview showed both the release headline and a second large WORLDWIDE title | Keep one dominant headline and genuine live-count context | Low; links and count source unchanged |
| Homepage | Source renders two adjacent release-artwork showcases, plus a repeated release-promotion block | Keep released music in its existing showcase; remove the duplicate ArtistFeatureShowcase placement; make the lower block a concise pricing summary | Medium; section ordering changes, actual records and price source retained |
| Hero motion | Source declares autoplay, repeated cover rails, Earth rotation and animated signals | Manual service selection; remove duplicate decorative release DOM; stop continuous hero motion | Medium; deliberate change to hero navigation, shared hook keeps autoplay by default elsewhere |
| Shared fonts | Dashboard, Team and creator styles used Manrope while Studio used Inter | Use the repository's licensed variable Inter asset through one shared font token | Low; font metrics change, needs responsive regression |
| Operational typography | Dashboard system used 13 px base, 14 px component headings and 650 weight | 14 px base, 16 px component headings, 20 px sections and 600 weight | Medium; dense tables and dialogs still need real-data inspection |
| Creator section | Preview showed a planner panel nested in a large promotional card, with 9?10 px secondary text | Collapsible planner, clearer single heading, larger supporting text, no patterned panel background or card shadow | Low; planner and commercial disclosure remain available |
| Public rail | Ambiguous visible New action and mixed first-person action copy in source | New release, Contact HYMN and Find your starting point; same destinations | Low; route compatibility and accessible name preserved |
| Shared cards and controls | Finishing layer gave ordinary cards 22 px radii and shadows | Named 10 / 16 / 24 px radius scale; standard 44 px controls; quiet shared cards | Medium; shared presentation changes need real workflow review |
| Body font inheritance | Source reset included body after declaring its font | Keep inheritance on controls, declare body font explicitly in foundation | Low; prevents root font from being reset |

No oversized admin heading defect was inferred: its existing heading was already approximately 28 px. Contrast or container problems on unaudited routes are not claimed as confirmed defects.

## Design contract

Colour and semantic status definitions remain in theme-tokens.css without modification (verified against the Git diff). No brand accent, theme background, foreground or semantic colour value was changed.

The existing premium-foundation.css now owns the font face, font family, caption / label / body / component / section / page type sizes, weights, line heights, spacing scale, radii, gutter and transition durations. Existing styles consume the shared font token instead of hardcoding a separate family. No new dependency or paid service was added.

Marketing and operational type remain distinct. The hero retains expressive typography; operational headings use the compact shared scale. Ordinary text groups do not gain decorative containers. Financial tables use tabular numerals. Existing focus colours, semantic statuses and role-aware navigation remain in place.

## Before and after previews

- [Before, desktop](previews/visual-refinement/before-home-dark-1440.png)
- [After, desktop](previews/visual-refinement/after-home-dark-1440.png)
- [Before, mobile](previews/visual-refinement/before-home-dark-390.png)
- [After, mobile](previews/visual-refinement/after-home-dark-390.png)

The preview composes the hero and creator section directly. It does not reproduce the entire server-rendered homepage or its live release catalogue.

## Verification

- Core suite: all 16 groups and request/update boundary regressions passed.
- Theme colour and surface contract: passed.
- Sidebar and role-aware navigation policy checks: passed.
- Header theme browser harness: blocked by its existing esbuild treatment of absolute /fonts/ URLs; not reported as a pass.
- Full ESLint invocation: blocked while traversing a restricted untracked temporary tools directory. Source-scoped lint attempted separately.
- TypeScript and responsive-preview outcomes are recorded below. The full production build passed against disposable local PostgreSQL, including compilation, TypeScript, all 401 static entries and final traces.

No backend source, database schema, API route, financial calculation, authentication or authorization policy was modified. Existing unrelated changes in package files, tsconfig and beat-card styling are excluded from the commit. A source push does not establish a verified deployment.

### Verified results

- TypeScript: passed with a 6 GB Node heap; no type errors.
- Responsive component previews: 98 / 98 rendered, zero overflow, zero browser exceptions across seven surfaces, seven widths and both themes.
- Interaction checks: all four manual hero destinations and the Add your playlist shortcut / application focus passed.
- Changed-file ESLint: zero errors; the unused Folder import was removed and its final lint check has zero warnings.
- Automated contrast compliance, production performance budgets, complete audio / payment E2E and live role-account coverage are not claimed.

### Remaining inspection work

The complete 122-route, populated real-account audit is not finished. Detailed beat/engineer/release records, pricing and package-builder interactions, complete release wizard states, royalties, payment checkout, account settings and owner-only operations still need valid role-account and real-data workflow review. Public pricing, package builder, Studio and authenticated empty-state pages were subsequently served and checked; that does not establish complete interaction coverage. Shared style improvements apply to those consumers, but that does not establish per-page visual verification. The report does not mark them as passed.

- Source-scoped ESLint completed across 1,460 files: zero errors, 198 repository warnings.
- Full production Next.js build passed with a disposable PostgreSQL database. The earlier sitemap failure was a missing database prerequisite, resolved by the isolated fixture; no production database or schema was used.

## Served production-page results

The final production build completed successfully with disposable PostgreSQL. All 401 static entries generated, including the sitemap. Email and scheduled workers were disabled. The fixture database and local server were stopped afterward.

An initial server check followed the application's canonical-host redirect to the existing deployed site. Those public screenshots are labelled **live-before** and are baseline evidence, not evidence that the new source was deployed. The final local check supplied reverse-proxy headers and asserted that every completed capture stayed at http://127.0.0.1:3044.

The corrected built-app check attempted 100 distinct route URLs at 390 and 1440 pixels: 200 samples. 195 samples completed without detected horizontal overflow. Five navigation transitions interrupted capture: audio-library at 390, checkout at 390, dashboard/studio at both widths, and promotion/youtube-oac at 390. They are not recorded as passes or confirmed application defects. The inventory records each result, origin and final destination.

36 completed samples ended at an alias, sign-in or onboarding destination rather than the requested path. Customer, curator and most admin empty-state pages did render on the local build with fixture sessions. Team membership, owner-only operations, wallet adjustments and populated detail records still require separate valid role/data fixtures. Public pricing, package builder, services, Beatstore, Studio, playlists, first-release, consultation, authentication and informational pages rendered in their initial states. No commercial records were invented for detail pages.

- [Existing deployed homepage, desktop baseline](previews/visual-refinement/live-before-_-1440.png)
- [Existing deployed homepage, mobile baseline](previews/visual-refinement/live-before-_-390.png)
- [Actual local homepage after changes, desktop](previews/visual-refinement/live-after-_-1440.png)
- [Actual local homepage after changes, mobile](previews/visual-refinement/live-after-_-390.png)
- [Actual local pricing, desktop](previews/visual-refinement/live-after-_pricing-1440.png)
- [Actual local pricing, mobile](previews/visual-refinement/live-after-_pricing-390.png)

Baseline public screenshots contain the existing live catalogue; local after screenshots use the disposable fixture database. They demonstrate interface changes, not equivalent business datasets.

## Changed files

- `app/(public)/homepage.css`
- `app/(public)/join/[role]/page.css`
- `app/(public)/page.tsx`
- `app/(public)/partnerships/activate/[token]/partnership.module.css`
- `app/globals.css`
- `app/styles/dashboard-design-system.css`
- `app/styles/home-editorial.css`
- `app/styles/premium-foundation.css`
- `app/styles/producer-onboarding.css`
- `components/distribution/save-indicator.module.css`
- `components/home-creator-invitation.module.css`
- `components/home-creator-invitation.tsx`
- `components/hymn-studio.module.css`
- `components/landing-workspace.tsx`
- `components/music-lifecycle-banner.module.css`
- `components/release-form-polish.css`
- `components/release-review-confirmation.module.css`
- `components/team/join.module.css`
- `components/team/workspace.module.css`
- `components/use-showcase-rotation.ts`
- `components/visitor-release-hero.module.css`
- `components/visitor-release-hero.tsx`
- `docs/previews/visual-refinement/after-home-dark-1440.png`
- `docs/previews/visual-refinement/after-home-dark-390.png`
- `docs/previews/visual-refinement/before-home-dark-1440.png`
- `docs/previews/visual-refinement/before-home-dark-390.png`
- `docs/previews/visual-refinement/live-after-_-1440.png`
- `docs/previews/visual-refinement/live-after-_-390.png`
- `docs/previews/visual-refinement/live-after-_pricing-1440.png`
- `docs/previews/visual-refinement/live-after-_pricing-390.png`
- `docs/previews/visual-refinement/live-before-_-1440.png`
- `docs/previews/visual-refinement/live-before-_-390.png`
- `docs/previews/visual-refinement/live-before-_pricing-1440.png`
- `docs/previews/visual-refinement/live-before-_pricing-390.png`
- `docs/visual-refinement-audit.md`
- `docs/visual-refinement-routes.json`
- `scripts/verify-visual-refinement-build.cjs`
- `scripts/verify-visual-refinement-live.cjs`
- `scripts/verify-visual-refinement.cjs`

## Reproducing the checks

- `node scripts/verify-visual-refinement.cjs --after` runs isolated component previews.
- `node scripts/verify-visual-refinement.cjs --after --interactions-only` checks manual hero navigation and curator shortcut focus.
- `node scripts/verify-visual-refinement-build.cjs` creates a disposable local PostgreSQL database, builds the app, runs local served-route checks, and stops the fixture. Windows must permit the PostgreSQL process to initialise. It does not use production records.
