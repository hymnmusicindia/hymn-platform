# Beat Store reference sections

The public Beat Store has three sections based on the supplied references: photographic Popular Genres, a green benefits section and a blue producer Studio showcase. The previous sound rooms, mood/tempo/budget discovery panels and public "One beat. Your way." licence guide are removed. Existing beat cards, playback, licensing dialogs and checkout are retained.

Popular Genres uses genres in the published catalogue. Selecting a tile clears conflicting filters, selects that genre and focuses the catalogue. See more expands the list when more than six genres are present. Real performer photographs are hosted locally with sources and licences in `public/assets/beat-store/SOURCES.md`; the genre section includes visible photo credits. Mobile genres use a swipeable row.

The Studio illustration uses the HYMN logo, studio photography, artwork and a laptop with a keyboard and trackpad crossing the blue panel edge. It is labelled as an illustrative workspace, with no fabricated financial or activity statistics. Mobile uses Manage/Track/Grow feature selectors and a shorter landscape preview to keep the section compact. Space below the panel prevents overlap with following content.

Get started and Learn more send signed-in users to `/producer-onboarding`. Guests go to `/login?role=producer&next=%2Fproducer-onboarding`, using the existing validated return-path handling to continue after sign-in. The Beat Store server page supplies authentication state; it is not guessed from browser storage.

Validation: `node scripts/verify-beatstore-sections-browser.cjs` exercises the real BeatStoreExperience across eight light/dark viewport combinations, including genre filtering, expansion, keyboard operation, authentication links, image loading and overflow. Existing player/card regression coverage remains in `scripts/verify-beatstore-record-browser.cjs`.
