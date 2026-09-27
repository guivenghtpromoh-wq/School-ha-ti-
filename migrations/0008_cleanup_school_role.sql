-- Migration 0008: Cleanup School Role & Institutional IDs
-- Ensures Platform Admin is not represented as a school role and holds no school institutional ID.

ALTER TABLE users ALTER COLUMN role DROP NOT NULL;
ALTER TABLE users ALTER COLUMN institutional_id DROP NOT NULL;

-- Remove school role and school institutional ID from all platform administrators
UPDATE users
SET role = NULL,
    institutional_id = NULL,
    organization_id = NULL
WHERE id IN (SELECT user_id FROM platform_identities);

-- Ensure no school user has role 'PLATFORM_ADMIN'
UPDATE users
SET role = NULL
WHERE role = 'PLATFORM_ADMIN';
