-- Existing direct personnel grants must not become inherited Director privileges.
-- The only supported source of additional Director access is an approved request.
UPDATE personnel_permissions pp
SET revoked_at = now()
FROM personnel p
INNER JOIN users u
  ON u.id = p.user_id
 AND u.organization_id = p.organization_id
WHERE pp.personnel_id = p.id
  AND pp.organization_id = p.organization_id
  AND u.role = 'DIRECTION'
  AND pp.approved_by_user_id IS NULL
  AND pp.revoked_at IS NULL;
