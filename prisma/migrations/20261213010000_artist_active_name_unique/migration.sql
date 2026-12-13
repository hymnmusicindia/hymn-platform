-- Archived cards keep their identity and historical references without reserving an active name.
DO $$
BEGIN
  ALTER TABLE artist_cards DROP CONSTRAINT IF EXISTS artist_cards_user_id_artist_name_key;
  DROP INDEX IF EXISTS artist_cards_user_id_artist_name_key;
  CREATE UNIQUE INDEX IF NOT EXISTS artist_cards_active_user_id_artist_name_key
    ON artist_cards(user_id, artist_name) WHERE archived_at IS NULL;
  CREATE INDEX IF NOT EXISTS artist_cards_user_id_artist_name_idx ON artist_cards(user_id, artist_name);
END $$;
