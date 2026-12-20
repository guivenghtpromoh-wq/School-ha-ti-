-- Durable cleanup queue: attachment metadata is deleted transactionally,
-- while external object deletion is retried independently after commit.
CREATE TABLE IF NOT EXISTS messaging_attachment_deletion_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  storage_url TEXT NOT NULL,
  storage_type TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_at TIMESTAMP,
  last_error TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS messaging_attachment_deletion_jobs_created_idx
  ON messaging_attachment_deletion_jobs (created_at);
CREATE INDEX IF NOT EXISTS messaging_attachment_deletion_jobs_lock_idx
  ON messaging_attachment_deletion_jobs (locked_at, created_at);
