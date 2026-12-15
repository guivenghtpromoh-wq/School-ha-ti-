-- The unique index below is the non-destructive guard: if duplicates exist,
-- PostgreSQL aborts the migration without deleting follow records.

CREATE UNIQUE INDEX IF NOT EXISTS follows_follower_following_unique
  ON follows (follower_id, following_id);
CREATE INDEX IF NOT EXISTS follows_following_idx
  ON follows (following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS follows_follower_idx
  ON follows (follower_id, created_at DESC);
