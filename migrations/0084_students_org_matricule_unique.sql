-- Matricules must be unique inside each establishment. Do not rewrite or discard legacy records.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM students
    GROUP BY organization_id, matricule
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Student matricule migration blocked: duplicate matricules exist within an establishment. Reconcile duplicate records before retrying; no student data was changed.';
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX students_org_matricule_uq
  ON students (organization_id, matricule);
