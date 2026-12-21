CREATE TABLE IF NOT EXISTS messaging_communities (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS messaging_communities_org_created_idx ON messaging_communities(organization_id, created_at);
CREATE TABLE IF NOT EXISTS messaging_community_conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  community_id TEXT NOT NULL REFERENCES messaging_communities(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT messaging_community_conversations_uq UNIQUE(community_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS messaging_class_channels (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  class_id TEXT NOT NULL UNIQUE REFERENCES classes(id),
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS messaging_class_channels_org_idx ON messaging_class_channels(organization_id);
ALTER TABLE messaging_reports ADD COLUMN IF NOT EXISTS reviewed_by TEXT REFERENCES users(id);
ALTER TABLE messaging_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP;
ALTER TABLE messaging_reports ADD COLUMN IF NOT EXISTS resolution TEXT NOT NULL DEFAULT '';
