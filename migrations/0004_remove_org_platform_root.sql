-- Migration 0004: Eradicate org_platform_root fake school
-- Platform Admin is global and must have organization_id = NULL
-- No fake organization or root school should ever exist in the organizations table.

UPDATE users
SET organization_id = NULL
WHERE organization_id = 'org_platform_root';

UPDATE sessions
SET organization_id = NULL, scope = 'PLATFORM'
WHERE organization_id = 'org_platform_root';

UPDATE audit_logs
SET organization_id = NULL
WHERE organization_id = 'org_platform_root';

DELETE FROM organizations
WHERE id = 'org_platform_root';
