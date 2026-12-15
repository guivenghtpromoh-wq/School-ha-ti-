-- Never discard existing social relationships during a migration.
-- If historical duplicates exist, stop and require a reviewed, backed-up repair.
DO $
BEGIN
  IF EXISTS (
    SELECT 1
    FROM follows
    GROUP BY follower_id, following_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate follow relationships detected. Back up and resolve them explicitly before applying migration 0023.';
  END IF;
END $;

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
