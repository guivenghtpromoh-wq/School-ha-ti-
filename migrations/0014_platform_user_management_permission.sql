INSERT INTO platform_permissions (id, platform_identity_id, permission)
SELECT 'perm_mgmt_' || md5(pi.id || ':platform.users.manage'), pi.id, 'platform.users.manage'
FROM platform_identities pi
WHERE NOT EXISTS (
  SELECT 1 FROM platform_permissions pp
  WHERE pp.platform_identity_id = pi.id
    AND pp.permission = 'platform.users.manage'
);
