-- Private, tenant-scoped attachments for School Haïti messaging.
CREATE TABLE IF NOT EXISTS messaging_attachments (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id text REFERENCES messages(id) ON DELETE SET NULL,
  uploaded_by text NOT NULL REFERENCES users(id),
  file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size integer NOT NULL,
  storage_url text NOT NULL,
  storage_type text NOT NULL DEFAULT 'LOCAL',
  created_at timestamptz NOT NULL DEFAULT NOW()
);
ALTER TABLE messaging_attachments ADD COLUMN IF NOT EXISTS storage_type text NOT NULL DEFAULT 'LOCAL';
CREATE INDEX IF NOT EXISTS messaging_attachments_conversation_idx ON messaging_attachments (organization_id, conversation_id, created_at);
CREATE INDEX IF NOT EXISTS messaging_attachments_message_idx ON messaging_attachments (message_id);
