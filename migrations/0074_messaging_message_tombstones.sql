ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_by TEXT REFERENCES users(id);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;
CREATE INDEX IF NOT EXISTS messages_conversation_deleted_idx ON messages(conversation_id, deleted_at, created_at);
