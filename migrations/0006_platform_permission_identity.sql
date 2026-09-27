-- Migration 0006: Platform Permissions Identity Association
-- Links platform_permissions strictly to platform_identities(id) instead of user_id.

ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS platform_identity_id TEXT;

-- Migrate existing permissions if any
UPDATE platform_permissions
SET platform_identity_id = (
  SELECT id FROM platform_identities WHERE platform_identities.user_id = platform_permissions.user_id
)
WHERE platform_identity_id IS NULL;

-- Remove orphan permissions that do not correspond to an active platform identity
DELETE FROM platform_permissions WHERE platform_identity_id IS NULL;

-- Enforce foreign key and not-null constraints
ALTER TABLE platform_permissions ALTER COLUMN platform_identity_id SET NOT NULL;
ALTER TABLE platform_permissions DROP COLUMN IF EXISTS user_id;

CREATE INDEX IF NOT EXISTS idx_platform_permissions_identity ON platform_permissions(platform_identity_id);
