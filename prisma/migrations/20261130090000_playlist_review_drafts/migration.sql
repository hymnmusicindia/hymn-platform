CREATE TABLE IF NOT EXISTS "playlist_review_drafts" (
 "id" SERIAL PRIMARY KEY, "review_id" INTEGER NOT NULL REFERENCES "playlist_review_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "actor_id" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "version" INTEGER NOT NULL DEFAULT 1, "decision" TEXT NOT NULL DEFAULT 'NOT_A_FIT',
 "remark" TEXT NOT NULL DEFAULT '', "next_step" TEXT NOT NULL DEFAULT '', "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "playlist_review_drafts_review_id_actor_id_key" UNIQUE("review_id","actor_id")
);
CREATE INDEX IF NOT EXISTS "playlist_review_drafts_actor_id_updated_at_idx" ON "playlist_review_drafts"("actor_id","updated_at");
