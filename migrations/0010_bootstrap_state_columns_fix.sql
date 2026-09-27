-- Migration 0010: Ensure bootstrap_state has revoked_at and attempt_count
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP;
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS attempt_count INTEGER DEFAULT 0 NOT NULL;
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT DEFAULT '';
ALTER TABLE bootstrap_state ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE bootstrap_state ALTER COLUMN email DROP NOT NULL;

INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0010', 'bootstrap_state_columns_fix', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
