# Beat Store discovery

The public Beat Store keeps its existing hero, producer cards, beat cards, listening desk, player and checkout. A new discovery section offers genre rooms, mood collections, tempo ranges, new arrivals and a collection starting at INR 500 or less.

Collections use the published storefront catalogue. Counts are calculated from that catalogue, not demo content or promotional metrics. Empty collections are hidden. Choosing a collection replaces conflicting search, producer, key, budget and tempo filters, resets pagination, then focuses the catalogue. New arrivals and budget collections use explicit newest/price sorting; existing paid-placement rules remain in force.

Creator-facing discovery and promotion explanations live in the producer dashboard overview and authenticated Engineer Studio as a collapsible note. The public Beat Store retains AD/lightning placement labels but has no seller promotion paragraph or CTA.

Design inspiration: [BeatStars](https://www.beatstars.com/) makes genre browsing and marketplace exploration prominent. HYMN uses its own styling and catalogue; no BeatStars assets or audio were imported.

Validation: `node scripts/verify-beat-discovery-browser.cjs` checks eight theme/viewport combinations, collection actions, keyboard operation and the empty state. `node scripts/verify-beat-discovery-integration.cjs` exercises the real BeatStoreExperience filter/sort/focus wiring. `node scripts/verify-beatstore-record-browser.cjs` covers existing playback, cards, licences and cart behaviour.
