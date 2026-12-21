CREATE TABLE IF NOT EXISTS messaging_statuses (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  status_type TEXT NOT NULL DEFAULT 'TEXT' CHECK (status_type = 'TEXT'),
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS messaging_statuses_org_expiry_idx ON messaging_statuses(organization_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS messaging_statuses_author_idx ON messaging_statuses(author_id, created_at DESC);

CREATE TABLE IF NOT EXISTS messaging_status_recipients (
  id TEXT PRIMARY KEY,
  status_id TEXT NOT NULL REFERENCES messaging_statuses(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  recipient_id TEXT NOT NULL REFERENCES users(id),
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  sender_public_key TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(status_id, recipient_id)
);
CREATE INDEX IF NOT EXISTS messaging_status_recipients_inbox_idx ON messaging_status_recipients(organization_id, recipient_id, status_id);

CREATE TABLE IF NOT EXISTS messaging_status_views (
  id TEXT PRIMARY KEY,
  status_id TEXT NOT NULL REFERENCES messaging_statuses(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  viewer_id TEXT NOT NULL REFERENCES users(id),
  viewed_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(status_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS messaging_status_views_status_idx ON messaging_status_views(status_id, viewed_at DESC);
