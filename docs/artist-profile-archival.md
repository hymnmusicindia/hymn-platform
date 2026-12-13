# Artist profile archive and recreation

Archiving a card preserves its artist name, store links and historical recording references. New cards may reuse that name after archival. `artist_cards_active_user_id_artist_name_key` is a PostgreSQL partial unique index on `(user_id, artist_name)` for `archived_at IS NULL`; apply `20261213010000_artist_active_name_unique` when upgrading an existing database. Prisma's ordinary non-unique lookup index does not replace this migration.

Creation and name-based lookup share the existing artist-directory advisory lock. Lookups exclude archived cards and never reactivate or rewrite historical identities. An existing active card returns an actionable HTTP 409 instead of a database error.

Archiving freezes the selected card's per-release identity snapshots before hiding it from the active directory. Delivery payloads use explicitly attached card IDs. Ingestion and status synchronization check a returned provider ID against historical mappings across all cards, including archived cards and other accounts. A conflicting identity is held for review; a compatible shared identity remains valid. The history lookup is indexed by `20261213020000_artist_provider_identity_history_index`.

Regression coverage: `verify-artist-archive-isolated.ts`, `verify-artist-archive-recreate.ts`, `verify-artist-archive-delivery.ts`, and `verify-artist-archive-browser.cjs`. Delivery tests use mocked provider responses and never contact the real distributor.
