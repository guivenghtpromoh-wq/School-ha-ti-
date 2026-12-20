-- Query-path indexes for the School Haïti messaging inbox and unread notifications.
-- Keep tenant and recipient columns first to prevent broad cross-school scans.
CREATE INDEX IF NOT EXISTS messages_conversation_created_at_idx
  ON messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_messaging_unread_idx
  ON notifications (organization_id, user_id, created_at DESC)
  WHERE is_read = false AND type = 'MESSAGE';
