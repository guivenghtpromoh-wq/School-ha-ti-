-- Conversation-scoped message pins; content remains E2EE ciphertext.
CREATE TABLE IF NOT EXISTS messaging_message_pins (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  pinned_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (conversation_id, message_id)
);
CREATE INDEX IF NOT EXISTS messaging_message_pins_org_conversation_idx
  ON messaging_message_pins (organization_id, conversation_id, created_at DESC);
