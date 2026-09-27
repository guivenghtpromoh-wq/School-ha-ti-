-- Migration 0008: Definitive Removal of platform_permissions.user_id & Strict Platform Identity Binding
-- 0. Ensure column exists before querying to guarantee idempotency across migrations
ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS user_id TEXT;

-- 1. Ensure any permission that has user_id but lacks platform_identity_id is migrated to platform_identity_id
UPDATE platform_permissions pp
SET platform_identity_id = pi.id
FROM platform_identities pi
WHERE pp.platform_identity_id IS NULL AND pp.user_id = pi.user_id;

-- 2. Delete any legacy orphaned permissions that cannot be mapped to an active platform_identity
DELETE FROM platform_permissions WHERE platform_identity_id IS NULL;

-- 3. Enforce NOT NULL constraint on platform_identity_id
ALTER TABLE platform_permissions ALTER COLUMN platform_identity_id SET NOT NULL;

-- 4. Drop legacy user_id column from platform_permissions
ALTER TABLE platform_permissions DROP COLUMN IF EXISTS user_id;

-- 5. Drop any legacy indexes referencing user_id on platform_permissions
DROP INDEX IF EXISTS idx_platform_permissions_user;
DROP INDEX IF EXISTS idx_platform_permissions_user_id;

-- 6. Ensure clean unique constraint on (platform_identity_id, permission)
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_permissions_pid_perm ON platform_permissions(platform_identity_id, permission);
CREATE INDEX IF NOT EXISTS idx_platform_permissions_pid ON platform_permissions(platform_identity_id);

-- 7. Ensure users.institutional_id is strictly nullable for global platform identities
ALTER TABLE users ALTER COLUMN institutional_id DROP NOT NULL;

-- 8. Ensure platform_identities has all required MFA columns with proper defaults
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS mfa_secret TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS recovery_codes_hash TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS last_mfa_code TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS last_mfa_verified_at TIMESTAMP;

-- 9. Track migration in schema_migrations
INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0008', 'remove_platform_permissions_user_id', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
