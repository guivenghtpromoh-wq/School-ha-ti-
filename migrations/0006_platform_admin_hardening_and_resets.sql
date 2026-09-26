-- Migration 0006: Platform Admin Hardening, Platform Identity decoupling, and Password Resets
-- 1. Make users.role nullable (Platform Admin has NO school role)
ALTER TABLE users ALTER COLUMN role DROP NOT NULL;

-- 2. Eradicate PLATFORM_ADMIN from users.role (Platform identity is exclusively via platform_identities)
UPDATE users SET role = NULL WHERE role = 'PLATFORM_ADMIN';

-- 3. Make password_resets.organization_id nullable (Platform Admin password reset has organization_id = NULL)
ALTER TABLE password_resets ALTER COLUMN organization_id DROP NOT NULL;

-- 4. Add platform_identity_id to password_resets
ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS platform_identity_id TEXT REFERENCES platform_identities(id) ON DELETE CASCADE;

-- 5. Add platform_identity_id to platform_permissions and backfill
ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS platform_identity_id TEXT REFERENCES platform_identities(id) ON DELETE CASCADE;
UPDATE platform_permissions pp
SET platform_identity_id = pi.id
FROM platform_identities pi
WHERE pp.user_id = pi.user_id AND pp.platform_identity_id IS NULL;

-- 6. Indexes for platform identity queries
CREATE INDEX IF NOT EXISTS idx_platform_permissions_pid ON platform_permissions(platform_identity_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_pid ON password_resets(platform_identity_id);

-- 7. Track migration in schema_migrations
INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0006', 'platform_admin_hardening_and_resets', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
