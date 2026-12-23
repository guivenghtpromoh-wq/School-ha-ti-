-- Ensure every active Director account has a linked personnel profile.
-- Existing profiles are linked by the institutional matricule when possible.
UPDATE personnel p
SET
  user_id = u.id,
  email = COALESCE(NULLIF(p.email, ''), u.email, ''),
  phone = COALESCE(NULLIF(p.phone, ''), u.phone, ''),
  updated_at = now()
FROM users u
WHERE u.role = 'DIRECTION'
  AND u.organization_id IS NOT NULL
  AND u.is_active = true
  AND p.organization_id = u.organization_id
  AND p.matricule = u.institutional_id
  AND p.user_id IS NULL
  AND p.status = 'ACTIVE'
  AND NOT EXISTS (
    SELECT 1
    FROM personnel linked
    WHERE linked.organization_id = u.organization_id
      AND linked.user_id = u.id
  );

-- Backfill active Direction accounts that still have no linked personnel profile.
INSERT INTO personnel (
  id,
  organization_id,
  user_id,
  matricule,
  first_name,
  last_name,
  gender,
  email,
  phone,
  function_title,
  department_name,
  contract_type,
  status,
  created_at,
  updated_at
)
SELECT
  'per_' || md5(u.id || ':' || u.organization_id),
  u.organization_id,
  u.id,
  CASE
    WHEN NULLIF(u.institutional_id, '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM personnel existing
        WHERE existing.organization_id = u.organization_id
          AND existing.matricule = u.institutional_id
      )
    THEN u.institutional_id
    ELSE 'DIR-' || upper(substr(md5(u.id || ':' || u.organization_id), 1, 10))
  END,
  COALESCE(NULLIF(split_part(trim(u.full_name), ' ', 1), ''), 'Direction'),
  COALESCE(NULLIF(regexp_replace(trim(u.full_name), '^[^ ]+[[:space:]]*', ''), ''), 'Direction'),
  'N',
  COALESCE(u.email, ''),
  COALESCE(u.phone, ''),
  'Directeur',
  'Direction',
  'CDI',
  'ACTIVE',
  now(),
  now()
FROM users u
WHERE u.role = 'DIRECTION'
  AND u.organization_id IS NOT NULL
  AND u.is_active = true
  AND NOT EXISTS (
    SELECT 1
    FROM personnel linked
    WHERE linked.organization_id = u.organization_id
      AND linked.user_id = u.id
  );
