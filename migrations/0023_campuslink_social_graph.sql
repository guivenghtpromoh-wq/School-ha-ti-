-- Enforce one directed follow relationship per member pair.
DELETE FROM follows older
USING follows newer
WHERE older.follower_id = newer.follower_id
  AND older.following_id = newer.following_id
  AND (older.created_at, older.id) < (newer.created_at, newer.id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'follows_not_self'
      AND conrelid = 'follows'::regclass
  ) THEN
    ALTER TABLE follows
      ADD CONSTRAINT follows_not_self CHECK (follower_id <> following_id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS follows_follower_following_unique
  ON follows (follower_id, following_id);
CREATE INDEX IF NOT EXISTS follows_following_idx
  ON follows (following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS follows_follower_idx
  ON follows (follower_id, created_at DESC);
