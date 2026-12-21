CREATE TABLE IF NOT EXISTS messaging_user_blocks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  blocker_id TEXT NOT NULL REFERENCES users(id),
  blocked_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT messaging_user_blocks_not_self CHECK (blocker_id <> blocked_user_id),
  CONSTRAINT messaging_user_blocks_org_pair_uq UNIQUE (organization_id, blocker_id, blocked_user_id)
);
CREATE INDEX IF NOT EXISTS messaging_user_blocks_org_blocker_idx ON messaging_user_blocks(organization_id, blocker_id);

CREATE TABLE IF NOT EXISTS messaging_reports (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  reporter_id TEXT NOT NULL REFERENCES users(id),
  reported_user_id TEXT NOT NULL REFERENCES users(id),
  conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (reason IN ('SPAM', 'HARASSMENT', 'IMPERSONATION', 'INAPPROPRIATE', 'OTHER')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED')),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT messaging_reports_not_self CHECK (reporter_id <> reported_user_id)
);
CREATE INDEX IF NOT EXISTS messaging_reports_org_status_idx ON messaging_reports(organization_id, status, created_at);
CREATE INDEX IF NOT EXISTS messaging_reports_org_reporter_idx ON messaging_reports(organization_id, reporter_id, created_at);
