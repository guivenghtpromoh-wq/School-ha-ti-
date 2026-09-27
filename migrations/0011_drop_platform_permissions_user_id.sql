-- Migration 0011: Permanently drop platform_permissions.user_id
ALTER TABLE platform_permissions DROP COLUMN IF EXISTS user_id;

INSERT INTO schema_migrations (version, name, applied_at)
VALUES ('0011', 'drop_platform_permissions_user_id', CURRENT_TIMESTAMP)
ON CONFLICT (version) DO NOTHING;
