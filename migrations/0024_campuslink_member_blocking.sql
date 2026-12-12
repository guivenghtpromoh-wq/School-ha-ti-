CREATE TABLE IF NOT EXISTS social_blocks (
  id TEXT PRIMARY KEY,
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_blocks_not_self CHECK (blocker_id <> blocked_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS social_blocks_blocker_blocked_unique
  ON social_blocks (blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS social_blocks_blocker_idx
  ON social_blocks (blocker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS social_blocks_blocked_idx
  ON social_blocks (blocked_id, created_at DESC);
