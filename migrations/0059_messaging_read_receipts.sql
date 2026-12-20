-- Individual per-recipient read receipts, tenant and conversation scoped.
CREATE TABLE IF NOT EXISTS message_read_receipts (
  id text PRIMARY KEY,
  message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organizations(id),
  user_id text NOT NULL REFERENCES users(id),
  read_at timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT message_read_receipts_message_user_uq UNIQUE (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS message_read_receipts_conversation_user_idx
  ON message_read_receipts (organization_id, conversation_id, user_id, read_at);
