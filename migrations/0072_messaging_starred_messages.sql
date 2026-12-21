-- Per-user saved messages, scoped to the owning establishment.
CREATE TABLE IF NOT EXISTS messaging_starred_messages (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, message_id)
);
CREATE INDEX IF NOT EXISTS messaging_starred_messages_org_user_idx
  ON messaging_starred_messages (organization_id, user_id, created_at DESC);
