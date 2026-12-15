-- Group messaging, encrypted attachments and call records.
-- The migration runner may retry a file after an interrupted startup.
ALTER TABLE social_conversations
  ADD COLUMN IF NOT EXISTS conversation_type text NOT NULL DEFAULT 'DIRECT',
  ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_user_id text REFERENCES users(id);

ALTER TABLE social_conversation_members
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN IF NOT EXISTS left_at timestamp;

ALTER TABLE social_messages
  ADD COLUMN IF NOT EXISTS encrypted_payloads text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS encryption_version text NOT NULL DEFAULT 'E2EE_V1';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_conversations_type_check'
      AND conrelid = 'social_conversations'::regclass
  ) THEN
    ALTER TABLE social_conversations
      ADD CONSTRAINT social_conversations_type_check
      CHECK (conversation_type IN ('DIRECT','GROUP'));
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_conversation_members_role_check'
      AND conrelid = 'social_conversation_members'::regclass
  ) THEN
    ALTER TABLE social_conversation_members
      ADD CONSTRAINT social_conversation_members_role_check
      CHECK (role IN ('OWNER','ADMIN','MEMBER'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS social_conversation_members_user_active_idx
  ON social_conversation_members(user_id, conversation_id) WHERE left_at IS NULL;
CREATE INDEX IF NOT EXISTS social_messages_conversation_created_idx
  ON social_messages(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS social_message_attachments (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES social_conversations(id) ON DELETE CASCADE,
  message_id text REFERENCES social_messages(id) ON DELETE SET NULL,
  uploaded_by_user_id text NOT NULL REFERENCES users(id),
  storage_key text NOT NULL,
  storage_type text NOT NULL CHECK(storage_type IN ('S3','LOCAL')),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 1572864),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','REMOVED')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS social_message_attachments_conversation_idx
  ON social_message_attachments(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS social_calls (
  id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES social_conversations(id) ON DELETE CASCADE,
  caller_id text NOT NULL REFERENCES users(id),
  callee_id text NOT NULL REFERENCES users(id),
  call_type text NOT NULL CHECK(call_type IN ('AUDIO','VIDEO')),
  status text NOT NULL DEFAULT 'INITIATED' CHECK(status IN ('INITIATED','RINGING','ACCEPTED','REJECTED','ENDED','MISSED')),
  started_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at timestamp
);
CREATE INDEX IF NOT EXISTS social_calls_conversation_started_idx
  ON social_calls(conversation_id, started_at DESC);
