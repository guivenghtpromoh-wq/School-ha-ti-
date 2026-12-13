-- Enforce one directed follow relationship per member pair.
--
-- P0' data-retention safeguard:
-- Preserve duplicate relationship rows before deduplication. The original migration
-- deleted these records irreversibly, losing their identifiers and timestamps.
-- This private archive is not exposed by application routes.
CREATE TABLE IF NOT EXISTS follows_duplicate_archive (
  id text PRIMARY KEY,
  organization_id text NOT NULL,
  follower_id text NOT NULL,
  following_id text NOT NULL,
  created_at timestamptz NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  archive_reason text NOT NULL DEFAULT 'duplicate_follow_relationship'
);

-- Keep the oldest relationship as the canonical active row and archive every
-- later duplicate before removing it from the active follows table.
WITH ranked_follows AS (
  SELECT
    id,
    organization_id,
    follower_id,
    following_id,
    created_at,
    row_number() OVER (
      PARTITION BY follower_id, following_id
      ORDER BY created_at ASC, id ASC
    ) AS duplicate_rank
  FROM follows
)
INSERT INTO follows_duplicate_archive (
  id,
  organization_id,
  follower_id,
  following_id,
  created_at
)
SELECT
  id,
  organization_id,
  follower_id,
  following_id,
  created_at
FROM ranked_follows
WHERE duplicate_rank > 1
ON CONFLICT (id) DO NOTHING;

-- Delete only rows that have been safely copied to the archive.
DELETE FROM follows older
USING follows newer
WHERE older.follower_id = newer.follower_id
  AND older.following_id = newer.following_id
  AND (older.created_at, older.id) > (newer.created_at, newer.id)
  AND EXISTS (
    SELECT 1
    FROM follows_duplicate_archive archived
    WHERE archived.id = older.id
  );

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
