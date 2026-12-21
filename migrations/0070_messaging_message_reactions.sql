-- Durable per-user reactions for encrypted messages. The emoji is metadata only;
-- message ciphertext remains untouched and is never exposed by this feature.
CREATE TABLE IF NOT EXISTS messaging_message_reactions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  emoji TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT messaging_message_reactions_emoji_check CHECK (emoji IN ('👍','❤️','😂','😮','😢','🙏'))
);
CREATE UNIQUE INDEX IF NOT EXISTS messaging_message_reactions_message_user_uq
  ON messaging_message_reactions (message_id, user_id);
CREATE INDEX IF NOT EXISTS messaging_message_reactions_org_conversation_idx
  ON messaging_message_reactions (organization_id, conversation_id, message_id);
