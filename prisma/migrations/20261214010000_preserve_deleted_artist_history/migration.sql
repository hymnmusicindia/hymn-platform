-- Release identities are immutable historical evidence, independent of library cards.
ALTER TABLE "release_artist_identities" DROP CONSTRAINT IF EXISTS "release_artist_identities_artist_card_id_fkey";
