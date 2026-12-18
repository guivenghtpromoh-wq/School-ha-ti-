-- Enforce tenant-consistent links between HR records and canonical personnel dossiers.
-- Existing cross-tenant or orphaned links must be reconciled before this migration can pass.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM hr_employees he
    LEFT JOIN personnel p ON p.id = he.personnel_id
    WHERE he.personnel_id IS NOT NULL
      AND (p.id IS NULL OR p.organization_id <> he.organization_id)
  ) THEN
    RAISE EXCEPTION 'HR personnel links contain missing or cross-tenant personnel records; reconcile them before applying migration 0057.';
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS personnel_org_id_id_uq
  ON personnel (organization_id, id);

ALTER TABLE hr_employees
  DROP CONSTRAINT IF EXISTS hr_employees_personnel_id_fkey;

ALTER TABLE hr_employees
  ADD CONSTRAINT hr_employees_org_personnel_fk
  FOREIGN KEY (organization_id, personnel_id)
  REFERENCES personnel (organization_id, id)
  ON UPDATE RESTRICT
  ON DELETE RESTRICT;
