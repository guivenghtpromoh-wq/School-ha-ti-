-- Keep periodic cleanup of abandoned, unlinked uploads efficient.
CREATE INDEX IF NOT EXISTS messaging_attachments_pending_cleanup_idx
  ON messaging_attachments (created_at)
  WHERE message_id IS NULL;
