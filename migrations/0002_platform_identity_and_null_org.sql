-- Migration 0002: Platform Identity Separation & Nullable Org for Platform Admin
-- Ensures platform admins are global entities not anchored to any school/organization

ALTER TABLE users ALTER COLUMN organization_id DROP NOT NULL;
ALTER TABLE sessions ALTER COLUMN organization_id DROP NOT NULL;
ALTER TABLE audit_logs ALTER COLUMN organization_id DROP NOT NULL;

-- Ensure platform_identities table exists
CREATE TABLE IF NOT EXISTS platform_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  status TEXT DEFAULT 'ACTIVE' NOT NULL,
  mfa_enabled BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
  last_login_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_identities_user ON platform_identities(user_id);
CREATE INDEX IF NOT EXISTS idx_platform_identities_status ON platform_identities(status);
