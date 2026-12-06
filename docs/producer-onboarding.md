# Shareable producer onboarding

Send producers `https://hymnmusic.fun/producer-onboarding`.

The page sits outside the public workspace layout: no sidebar, workspace search or analytics. Existing `/producer-login` links redirect here.

1. Google sign-in stays on the onboarding page. Account roles remain server-controlled.
2. Customers enter their producer name and sound, confirm ownership and age, and accept the marketplace terms through the existing enrollment endpoint.
3. Producers set up their storefront with the existing live preview. The saved name, profile image and cover determine readiness.
4. Upload beats during onboarding or choose Upload later. The uploader previews local audio and artwork, collects rights declarations and optional commercial terms, and returns to the saved store preview after each submission. Add another beat without leaving onboarding.

Reloading derives progress from the authenticated account, producer profile and saved beat statuses. Enrollment refreshes server data and remounts the flow using the authoritative account role. Suspended or disabled profiles show a support destination; administrators cannot convert their account here.

Saving a new storefront sets `pending_review` and creates an admin store-review task. Existing approved stores retain approval during profile edits. Admins approve a complete, unrestricted store in producer management through `POST /api/admin/producers/:id/approve`; store approval does not directly publish its beats. Automatic beat QC, manual beat approval, the public catalogue and transactional checkout all enforce store approval. Original beats can pass automatic QC after approval; sample evidence and authorizations require manual review. Suspended accounts cannot be approved.

Every beat requires an original/third-party-material declaration and an attestation. Any authorized source is supported; Splice and Looperman are examples, not an allowlist. Third-party material requires a relevant PDF licence/certificate and source/permission disclosure. Non-exclusive source material disables exclusive sale. Original material can require contributor or rights-holder authorization: producers must attest that authorization exists; attaching a PDF letter is optional and advised. Private evidence is frozen by asset ID at checkout and linked from both the agreement page and PDF. The links authenticate the licensed buyer and do not publish the documents.

Optional special terms apply to all paid licence tiers: a producer-set recording royalty or profit share, stream threshold, reporting schedule, capped permitted cost deductions, and an additional one-time/monthly/annual fee. The generated clauses define the recording-income base, prospective trigger, statements, payment dates, audit access and exclusions. Additional payments are disclosed before checkout and settled between buyer and producer; HYMN does not monitor external streams, collect them or automatically create distributor splits. Publishing splits remain separate. Checkout freezes the terms, clauses and evidence so later catalogue edits cannot change issued grants.

Apply `prisma/migrations/20261207120000_beat_special_terms/migration.sql` before running this version, and regenerate Prisma Client. It adds one nullable JSONB column to `beats` and preserves existing rows. Policy and licence versions are December 7, 2026; legacy issued agreements retain their terms.

Verification: `scripts/verify-producer-onboarding-upgrade.cjs` covers live identity preview, optional upload, source eligibility, commercial terms, authorization and repeated upload at 320px, 390px and 1440px. `scripts/verify-producer-commercial-terms.ts` validates the term model and clauses. Isolated producer workflow and licensing tests cover approval gates, the additive migration, frozen royalties, clickable PDF evidence, owner-only document access and revocation.
