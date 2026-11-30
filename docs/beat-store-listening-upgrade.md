# Beat-store listening and community replay waveform

## Customer experience

The panel uses a compact title/producer header with play/pause, auto-next and an accessible expand/collapse control. It collapses when playback pauses. Manual collapse preserves playback and remains collapsed while that track continues playing. The label YOUR LISTENING DESK and textual replay timestamps are removed. Suggestions use open rows rather than nested boxes, while licence comparison, producer following and the upcoming queue remain available.

The panel and bottom player share the existing real, source-specific waveform envelope. Shared replay colours are rendered directly on those waveform bars:

| Collective repeated listens to a section | Colour |
| --- | --- |
| None | Normal waveform |
| 1?2 | Light green |
| 3?7 | Medium green |
| 8+ | Dark green |

Clicking a highlighted part seeks to the start of its five-second section and resumes paused audio. Other waveform positions remain freely seekable. Keyboard range controls and mobile pointer scrubbing are retained. The panel shows current-session listening time separately from community replay counts. No historical community data is invented or backfilled from session-only observations; highlights build as the new feature receives real listening reports.

## Shared backend and safeguards

- Anonymous visitors use the existing signed beat-visitor cookie. Internally contributions are pseudonymous HMAC keys; public responses contain only aggregate bins and an opaque audio revision. The Privacy Policy explains the shared highlights.
- Source identity, eligibility and duration come from the existing waveform service, which checks publication, producer status, linked ownership and asset availability. Replacing the source gives it a different replay aggregate; old counts cannot colour a new recording.
- Existing indexed event storage holds one aggregate per media revision and one contribution record per browser/revision. The contribution record resets its cap each UTC day, rather than creating a new row each day or per playback sample. No schema migration or new scheduled job is required.
- Actual audible progress is sampled by the existing player. Seeking, paused/muted audio, stale source callbacks and implausible jumps do not count. Reports carry cumulative five-second sample totals and a session sequence number. A first full traversal is excluded; subsequent accumulated traversal time qualifies as repeats. Partial tail sections use their actual duration.
- Server transactions lock aggregate/contribution rows in a stable order. Parallel tabs/workers cannot lose increments or count duplicate sequences twice. Backward/truncated reports and reports exceeding elapsed time are rejected. Each browser contributes at most twenty repeats per section per UTC day and at most eight sessions per media/day. These controls limit anonymous metric abuse; they do not establish that every anonymous browser is a unique human.
- JSON requests are byte-limited and validated, writes require same-app origin plus a valid visitor cookie, and rate limits apply. Changed audio is rejected with 409 and stops stale reporting. Unpublished or inaccessible sources do not expose highlights.

## Database load and delivery limits

Only the selected source loads its shared highlights. Cumulative reports are batched at thirty-second intervals when actual listening changed, with best-effort exit/track-switch flushes. Paused/unchanged listening makes no periodic network requests. No new cron keeps Neon awake. Existing consent-controlled account analytics remain separate.

Reads use a bounded two-minute process cache. Other listeners see aggregate highlights on track selection and during their own successful batch responses; this is eventually consistent, not a per-second audience feed. A preparing waveform or transient read error can retry up to two additional times only when listening has advanced. Failed writes can be retried by a later cumulative batch without duplicate counting. Offline exits/in-flight shutdowns can lose the final partial batch; playback and purchasing never depend on replay telemetry succeeding.

## Validation

- `node --import tsx scripts/verify-direnote-virtual.ts --beat-replays-only`: real isolated PostgreSQL; first-listen exclusion, concurrent duplicate batches, additive independent listeners, elapsed-time rejection and rollback, source isolation, daily reset/cap, shortened-report rejection, signed visitor cookie and three colour levels. No production database or delivery provider used.
- `node scripts/verify-beat-replay-api.cjs`: actual route with isolated dependencies; origin, body byte limit, malformed bins, invalid source, stale revision, missing visitor, rate limit, private aggregate-only response and unavailable media.
- `node scripts/verify-beat-replay-batching.cjs`: actual client hook; thirty-second cumulative reporting, no idle requests, old-track cleanup isolation, per-track baseline, shared response and stale-media shutdown.
- `node scripts/verify-beat-listening-browser.cjs`: 1440px/390px rendering, real waveform bars with shared colours, manual collapse preserving playback, pause collapse, replay seek/resume, auto-next, follow sign-in, queue and overflow checks.
- Existing playback regression, waveform access checks, waveform loading/cache regression, listening policy and customer branding passed. Scoped TypeScript and targeted lint passed with image/location warnings. No new full production build, live follow/purchase, or production mutation test was run.

Research references retained from the initial experience: [Spotify queue](https://support.spotify.com/pg/article/play-queue/), [Spotify autoplay](https://support.spotify.com/ca-en/article/autoplay/), [YouTube replay graph](https://support.google.com/youtube/thread/164099151?hl=en).
