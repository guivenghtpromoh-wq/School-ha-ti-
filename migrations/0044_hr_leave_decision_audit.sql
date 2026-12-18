-- Preserve authorship and decision metadata for leave requests.
-- Historical requests remain unattributed rather than receiving fabricated actors.
ALTER TABLE hr_leaves
  ADD COLUMN IF NOT EXISTS created_by_user_id TEXT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS decided_by_user_id TEXT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS decided_at TIMESTAMP;

CREATE INDEX IF NOT EXISTS hr_leaves_org_status_created_idx
  ON hr_leaves (organization_id, status, created_at DESC);
