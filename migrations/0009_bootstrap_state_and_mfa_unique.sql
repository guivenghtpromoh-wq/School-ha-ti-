-- Migration 0009: Dedicated bootstrap_state table and Single Source MFA Invariant
CREATE TABLE IF NOT EXISTS bootstrap_state (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  mfa_secret_encrypted TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  revoked_at TIMESTAMP,
  attempt_count INTEGER DEFAULT 0 NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP;
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS attempt_count INTEGER DEFAULT 0 NOT NULL;
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT DEFAULT '';

ALTER TABLE platform_bootstrap_tokens ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT DEFAULT '';

-- Track in schema_migrations
INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0009', 'bootstrap_state_and_mfa_unique', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
