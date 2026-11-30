# Beat-store listening upgrade

The player now advances automatically through the queue supplied by the current catalogue selection. Auto-next can be disabled in the listening desk or player menu. Sequential playback stops at the last track; manual next/previous retains wraparound behavior, shuffle excludes the current track when alternatives exist, and repeat keeps the current preview looping. Duplicate and unavailable queue entries are excluded. No media is prefetched for suggestions.

The listening desk shows upcoming previews, listening duration for the current beat, listening-intensity sections (five-second samples grouped on longer previews), and a clickable replay highlight once a section has more than seven seconds of evidenced listening. Cards show cumulative listening time for the session. Time is accumulated only from plausible forward playback movement while audible, ready and not seeking. Seeking, muted playback, stale audio events and source-switch races do not manufacture listening time. A replay highlight describes this listener's session, never a fabricated audience statistic. Records are memory-only, bounded to 200 tracks, and reset on reload. Existing consent-controlled account analytics remain separate and unchanged. No schema change or frequent database writes were added.

Suggestions are selected from the current filtered catalogue and ranked by genre, nearby tempo (within 12 BPM), musical key and producer. Each suggestion explains its match. Selecting one starts a new small queue. The desk also exposes existing licence comparison and real producer follow endpoints, with sign-in guidance and retriable errors. Purchase, pricing and rights policies remain unchanged.

Validation:
- `node --import tsx scripts/verify-beat-listening.ts`: seek and invalid-sample rejection, bin boundaries, genuine replay evidence, ranking and self exclusion.
- `node scripts/verify-beat-preview-playback.cjs`: desktop/mobile rapid switching, stale-event isolation, audio fallback, exhausted-source retry, blocked autoplay, storage denial, default audible volume, queue deduplication, unavailable entries, automatic advancement, end-of-queue stop, auto-next disabled, actual sampling and exclusion of seek/mute time.
- `node scripts/verify-beat-listening-browser.cjs`: actual provider and desk at 1440px/390px; upcoming tracks, suggestions, follow sign-in response, controlled autoplay checkbox and horizontal overflow. Isolated media/network fixtures, no real purchases/follows.
- Scoped TypeScript passed. Targeted lint had no errors; existing image/location warnings remain. No new full production build or live transaction test was performed.

Research informed the visible queue and user-controlled autoplay, and replay-intensity presentation. These are adapted to beat licensing rather than copied as popularity claims:
- [Spotify Play Queue](https://support.spotify.com/pg/article/play-queue/)
- [Spotify autoplay](https://support.spotify.com/ca-en/article/autoplay/)
- [YouTube replay graph announcement](https://support.google.com/youtube/thread/164099151?hl=en)
