-- Migration 0003: Session Scope & Platform Identity Reference
-- Explicitly separates 'SCHOOL' vs 'PLATFORM' authentication scopes on sessions

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS scope TEXT DEFAULT 'SCHOOL' NOT NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS platform_identity_id TEXT REFERENCES platform_identities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_scope ON sessions(scope);
CREATE INDEX IF NOT EXISTS idx_sessions_platform_id ON sessions(platform_identity_id);
