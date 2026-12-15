-- The unique index below is the non-destructive guard: if duplicates exist,
-- PostgreSQL aborts the migration without deleting follow records.

-- Recreate the check constraint idempotently; no follow records are removed.
ALTER TABLE follows DROP CONSTRAINT IF EXISTS follows_not_self;
ALTER TABLE follows ADD CONSTRAINT follows_not_self CHECK (follower_id <> following_id);

CREATE UNIQUE INDEX IF NOT EXISTS follows_follower_following_unique
  ON follows (follower_id, following_id);
CREATE INDEX IF NOT EXISTS follows_following_idx
  ON follows (following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS follows_follower_idx
  ON follows (follower_id, created_at DESC);
