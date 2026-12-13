# Artist profile archive and recreation

Archiving a card preserves its artist name, store links and historical recording references. New cards may reuse that name after archival. `artist_cards_active_user_id_artist_name_key` is a PostgreSQL partial unique index on `(user_id, artist_name)` for `archived_at IS NULL`; apply `20261213010000_artist_active_name_unique` when upgrading an existing database. Prisma's ordinary non-unique lookup index does not replace this migration.

Creation and name-based lookup share the existing artist-directory advisory lock. Lookups exclude archived cards and never reactivate or rewrite historical identities. An existing active card returns an actionable HTTP 409 instead of a database error.

Regression coverage: `verify-artist-archive-isolated.ts`, `verify-artist-archive-recreate.ts`, and `verify-artist-archive-browser.cjs`.
