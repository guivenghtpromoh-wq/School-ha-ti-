-- Link HR employee records to the canonical personnel dossier without rewriting legacy data.
-- Unique indexes intentionally fail closed if legacy duplicate identities need manual reconciliation.
ALTER TABLE hr_employees
  ADD COLUMN IF NOT EXISTS personnel_id TEXT REFERENCES personnel(id);

-- A staff member can have an administrative dossier before receiving a login account.
ALTER TABLE hr_employees
  ALTER COLUMN user_id DROP NOT NULL;

-- One login account may identify at most one HR employee dossier per establishment.
CREATE UNIQUE INDEX IF NOT EXISTS hr_employees_org_user_uq
  ON hr_employees (organization_id, user_id)
  WHERE user_id IS NOT NULL;

-- Scalar assignment fails safely if one account matches multiple personnel dossiers.
UPDATE hr_employees he
SET personnel_id = (
  SELECT p.id
  FROM personnel p
  WHERE p.organization_id = he.organization_id
    AND p.user_id = he.user_id
)
WHERE he.personnel_id IS NULL
  AND he.user_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM personnel p
    WHERE p.organization_id = he.organization_id
      AND p.user_id = he.user_id
  );

-- One administrative personnel dossier may be linked to at most one HR dossier.
CREATE UNIQUE INDEX IF NOT EXISTS hr_employees_org_personnel_uq
  ON hr_employees (organization_id, personnel_id)
  WHERE personnel_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hr_employees_org_status_idx
  ON hr_employees (organization_id, status);
