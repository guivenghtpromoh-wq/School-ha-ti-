-- Link HR employee records to the canonical personnel dossier without rewriting legacy data.
-- Ambiguous legacy links are rejected so an operator can reconcile them explicitly.
ALTER TABLE hr_employees
  ADD COLUMN IF NOT EXISTS personnel_id TEXT REFERENCES personnel(id);

-- A staff member can have an administrative dossier before receiving a login account.
ALTER TABLE hr_employees
  ALTER COLUMN user_id DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM hr_employees he
    JOIN personnel p
      ON p.organization_id = he.organization_id
     AND p.user_id = he.user_id
    WHERE he.personnel_id IS NULL
    GROUP BY he.id
    HAVING COUNT(p.id) > 1
  ) THEN
    RAISE EXCEPTION 'HR personnel link migration blocked: multiple personnel dossiers match an HR employee account. Reconcile duplicate links before retrying.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM personnel p
    JOIN hr_employees he
      ON he.organization_id = p.organization_id
     AND he.user_id = p.user_id
    WHERE he.personnel_id IS NULL
    GROUP BY p.organization_id, p.id
    HAVING COUNT(he.id) > 1
  ) THEN
    RAISE EXCEPTION 'HR personnel link migration blocked: one personnel dossier is linked to multiple HR employee records.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM hr_employees
    WHERE user_id IS NOT NULL
    GROUP BY organization_id, user_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'HR personnel link migration blocked: one login account is assigned to multiple HR employee records.';
  END IF;
END $;

UPDATE hr_employees he
SET personnel_id = p.id
FROM personnel p
WHERE he.organization_id = p.organization_id
  AND he.user_id = p.user_id
  AND he.personnel_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hr_employees_org_personnel_uq
  ON hr_employees (organization_id, personnel_id)
  WHERE personnel_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hr_employees_org_user_uq
  ON hr_employees (organization_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hr_employees_org_status_idx
  ON hr_employees (organization_id, status);
