-- Per-user inbox state and read position for school messaging.
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS pinned_at timestamptz;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS last_read_at timestamptz;

CREATE INDEX IF NOT EXISTS conversation_members_user_inbox_idx
  ON conversation_members (user_id, archived_at, deleted_at, pinned_at);
