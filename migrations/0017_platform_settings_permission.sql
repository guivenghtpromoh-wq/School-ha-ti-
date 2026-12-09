INSERT INTO platform_permissions (id, platform_identity_id, permission)
SELECT 'perm_settings_' || md5(pi.id || ':platform.settings.manage'), pi.id, 'platform.settings.manage'
FROM platform_identities pi
WHERE NOT EXISTS (
  SELECT 1 FROM platform_permissions pp
  WHERE pp.platform_identity_id = pi.id
    AND pp.permission = 'platform.settings.manage'
);
