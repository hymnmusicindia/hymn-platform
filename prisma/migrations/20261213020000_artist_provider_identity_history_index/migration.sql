-- Callback and sync checks cover provider identities across archived/re-created cards.
CREATE INDEX IF NOT EXISTS release_artist_identities_provider_artist_id_idx
  ON release_artist_identities(provider_artist_id);
