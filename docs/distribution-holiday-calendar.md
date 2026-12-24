# Distribution holiday calendar

Customer release-date selection and submission share `lib/release-holidays.ts`.

- Every year, 20 December through 4 January is unavailable, inclusive.
- Listed major Indian festivals block the preceding day, festival day and following day. Overlapping windows combine naturally.
- Lead times use India time. ASAP starts at three days and advances to the next available day; scheduled releases retain the twenty-day minimum and advance past closures.
- The customer calendar disables those dates and shows holiday reasons. Audio submission, paid corrections, changed amendment dates and video requests enforce the same restrictions on the server.
- Unchanged dates in existing-release amendments and historical original-release dates remain valid. No existing releases are migrated, rescheduled or cancelled by this change. Draft saving remains available.

The 2027 calendar was reviewed against the [Government of India published holiday list](https://surveyofindia.gov.in/documents/circulars/document-12720-SoIPP-List%20of%20Holidays-2027.pdf). This is HYMN's release scheduling policy, not a claim that every store closes on those days. Regional and lunar observances may change; update the versioned list when an official correction is published.

Only confirmed years should be offered: extend the dated festival list and `RELEASE_HOLIDAY_CALENDAR_THROUGH` together when the next year's dates are published. Later years currently remain unavailable instead of silently bypassing festival checks. The annual New Year rule remains independent of the dated festival list.

Checks: `scripts/verify-release-holidays.ts` and `scripts/verify-release-holidays-browser.cjs` exercise boundaries, overlapping holidays, India midnight, ASAP/minimum dates, forged API dates, retained history, disabled cells and desktop/mobile layout.
