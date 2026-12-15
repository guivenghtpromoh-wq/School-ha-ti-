CREATE TABLE IF NOT EXISTS campuslink_friend_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT campuslink_friend_requests_not_self CHECK (requester_id <> recipient_id),
  CONSTRAINT campuslink_friend_requests_pair_unique UNIQUE (requester_id, recipient_id)
);
CREATE INDEX IF NOT EXISTS campuslink_friend_requests_inbox_idx
  ON campuslink_friend_requests (recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS campuslink_friend_requests_outbox_idx
  ON campuslink_friend_requests (requester_id, status, created_at DESC);
