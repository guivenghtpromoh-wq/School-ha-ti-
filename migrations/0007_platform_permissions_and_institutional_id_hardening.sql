-- Migration 0007: Drop platform_permissions.user_id, decouple institutional_id from Platform Admin, unify MFA on platform_identities
-- 0. Ensure user_id column exists before querying to guarantee idempotency
ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS user_id TEXT;

-- 1. Ensure platform_identity_id is populated from user_id if any rows exist without platform_identity_id
UPDATE platform_permissions pp
SET platform_identity_id = pi.id
FROM platform_identities pi
WHERE pp.platform_identity_id IS NULL AND pp.user_id = pi.user_id;

-- 2. Remove any orphaned permissions that have no valid platform_identity_id
DELETE FROM platform_permissions WHERE platform_identity_id IS NULL;

-- 3. Set platform_identity_id NOT NULL
ALTER TABLE platform_permissions ALTER COLUMN platform_identity_id SET NOT NULL;

-- 4. Drop legacy user_id column from platform_permissions
ALTER TABLE platform_permissions DROP COLUMN IF EXISTS user_id;

-- 5. Add unique index on (platform_identity_id, permission)
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_permissions_pid_perm ON platform_permissions(platform_identity_id, permission);

-- 6. Allow institutional_id to be nullable for Platform Admin (global identity has no school matricule)
ALTER TABLE users ALTER COLUMN institutional_id DROP NOT NULL;

-- 7. Eradicate legacy 'ADM-ROOT' placeholder from Platform Admin accounts
UPDATE users SET institutional_id = NULL WHERE organization_id IS NULL AND institutional_id = 'ADM-ROOT';

-- 8. Add MFA and security tracking fields to platform_identities
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS mfa_secret TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS recovery_codes_hash TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS last_mfa_code TEXT DEFAULT '';
ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS last_mfa_verified_at TIMESTAMP;

-- 9. Backfill mfa_secret onto platform_identities from users
UPDATE platform_identities pi
SET mfa_secret = u.mfa_secret
FROM users u
WHERE pi.user_id = u.id AND (pi.mfa_secret IS NULL OR pi.mfa_secret = '') AND u.mfa_secret IS NOT NULL;

-- 10. Record migration in schema_migrations
INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0007', 'platform_permissions_and_institutional_id_hardening', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
