# HYMN discovery patterns

Research: [Nielsen Norman Group: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/), [Apple: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Apple: Layout](https://developer.apple.com/design/human-interface-guidelines/layout).

Show the facts that decide a purchase on the card. Put secondary specifications, biographies and explanations behind an explicitly labelled detail control. Never hide price, billing cadence, primary eligibility limits, consent or the final payable amount. Do not replace every interaction with a modal: long forms stay in their workspace, and frequently used controls remain directly available.

- Engineer cards: actual photo or initials, name, verified status when applicable, actual standard/bulk price, estimated delivery and revisions. Details reveal biography, genres, deliverables, conditional beat-customer price and the existing full portfolio page. Selection can be made in place or from the detail sheet. No invented reviews, stock profile identities or experience claims.
- Beat selection: artwork, producer, preview and current format price first. Details expose format choice and musical metadata. Existing licence terms remain available at checkout, and changing a format updates the canonical selection.
- Service catalogue: image, one-line purpose, two decision facts and a direct next step. Details explain scope and qualifications. No guaranteed placement, streams or approval.
- Plans: price, cadence, artist capacity and a short core feature list. Full features and fees stay accessible on demand. Existing upgrade/downgrade and payment rules are preserved.
- Playlist discovery: cover, curator type, genre, fee and review action. Description, audience, language and mood move into a detail view. The submission form still confirms the track-specific fee, review scope and terms.
- Shared release assurance cards use one short summary and a detail sheet; existing FAQ accordions and subscription comparison disclosures remain appropriate.

`DetailPeek` uses the shared `CustomerDialog` and accessible focus lifecycle. Desktop detail views are centred; mobile detail views are bottom-aligned sheets with a close control and scrolling body. They have no fake drag handle. Escape, backdrop dismissal, keyboard focus containment and restoration must work. Avoid nested sheets; a detail sheet must close before a separate purchase task opens.

Validate both themes, 320–1440px layouts, missing/broken images, long identities, selected-state persistence, format changes, price stability, legal/fee visibility, popup cancellation and keyboard focus. Use isolated/mock payment checks; never charge customers for visual QA.
