# Cover artwork text caution

The distribution release form now compares readable cover wording with the actual release/album title, track titles and artist names (including featured artists and remixers). Extra wording opens a caution dialog showing the detected text and explaining that unnecessary cover wording can cause music-store rejection. The artist can review the cover or keep it for now; this is an advisory check, not an automatic rejection or a new submission rule.

The old check counted characters in a single English OCR result. That incorrectly treated long valid titles as excessive and silently ignored scan failures. The new check matches full metadata phrases, normalises case/punctuation, tolerates OCR spacing differences and lost Latin accents, and preserves Indic vowel marks. It does not whitelist arbitrary words from a title or artist name independently.

## Recognition

- Uses the existing Tesseract.js dependency and WebAssembly workers. No new API key, paid OCR service, database migration or package change is required.
- Reads artwork locally in the browser. The image is not sent to an OCR provider. Public runtime/model files download as needed; normal private artwork upload remains unchanged.
- Four bounded passes: original sparse-text layout, enhanced grayscale/contrast with automatic layout, and both quarter-turn orientations. Per-word confidence and repeated evidence distinguish possible extra text from noisy strokes. Rotation-only readings use a stricter confidence threshold, verified against observed Hindi letter-to-digit noise.
- English stays enabled alongside the selected model for promotional text, links and handles on multilingual covers. The default follows release language, with an editable cover-text language selector. Not every selectable model/script has been visually certified.
- Stops stale jobs when artwork/language changes or the form unmounts; cleans up workers/bitmaps and imposes a two-minute scan deadline. Scan failure, unreadable text and uncertain readings explicitly ask for retry/manual review rather than claiming approval.
- Metadata edits re-evaluate the captured OCR evidence without another recognition job. Artwork stays editable and upload/saving does not wait for OCR.
- Automatic popups defer while another release-review/confirmation dialog or submission is active, so late scan results do not interrupt payment or compete for modal focus. The inline caution remains available.

This checks text only. It does not certify images for nudity, violence, copyright, trademark or other non-text artwork rules. Very small, decorative, handwritten or mixed-script text can still be missed or misread. The popup makes those limits clear and never promises store acceptance.

## Validation

- `node --import tsx scripts/verify-artwork-text-policy.ts`: valid long titles, short extra wording, links/handles/prices, Unicode, spacing, confidence/noise, missing metadata and metadata updates.
- `node scripts/verify-artwork-text-browser.cjs`: real English OCR on generated cover files; title/artist-only acceptance; promotional/URL caution; keyboard dismissal; 360/390/768/1440px; unreadable artwork; cancellation while replacing a cover.
- `node scripts/verify-artwork-text-browser.cjs --hindi`: real English + Hindi model recognition of Devanagari title and artist names.
- `node scripts/verify-artwork-text-browser.cjs --ui-only`: deterministic OCR outage, visible failure, retry and metadata re-evaluation without rescanning. This is distinguished from the real-engine cases above.
- TypeScript no-emit check passed; scoped lint has no errors. The existing release form retains its pre-existing lint warnings.
- Core suite: all 16 groups and request/update boundary regressions passed.
- Existing release UX suite: missing, prefill, instrumental and existing-record cases passed at light/1440px. The suite then stops on its existing exact `YouTube Content ID` checkbox assertion. The same failure was reproduced using the committed pre-change release form with the same fixture adapters. It is not a green full-suite result. The standalone harness now leaves Next public font URLs external and stubs OCR (its network mock intercepts every URL); real OCR is covered separately.

Generated files, OCR evidence and logs stay in `artifacts/artwork-text*`. Selected popup previews: [mobile](previews/artwork-text/caution-390.webp), [desktop](previews/artwork-text/caution-1440.webp). These contain generated test artwork only.

Recognition APIs were checked against the installed types and [Tesseract.js API documentation](https://github.com/naptha/tesseract.js/blob/master/docs/api.md).
