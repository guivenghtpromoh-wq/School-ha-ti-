-- Phase 3: family relationship details and traceable annual class enrollment.
-- Refuse ambiguous legacy duplicates; never silently merge family records.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM student_guardians
    GROUP BY organization_id, student_id, guardian_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Student family migration blocked: duplicate student/guardian links exist. Reconcile them before retrying; no records were changed.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM student_guardians
    WHERE is_primary = TRUE
    GROUP BY organization_id, student_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Student family migration blocked: multiple primary guardians exist for a student. Reconcile them before retrying; no records were changed.';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE student_guardians
  ADD COLUMN relationship TEXT NOT NULL DEFAULT 'Parent';
--> statement-breakpoint
UPDATE student_guardians sg
SET relationship = COALESCE(NULLIF(g.relationship, ''), 'Parent')
FROM guardians g
WHERE g.id = sg.guardian_id
  AND g.organization_id = sg.organization_id;
--> statement-breakpoint
CREATE UNIQUE INDEX student_guardians_org_student_guardian_uq
  ON student_guardians (organization_id, student_id, guardian_id);
--> statement-breakpoint
CREATE UNIQUE INDEX student_guardians_one_primary_per_student_uq
  ON student_guardians (organization_id, student_id)
  WHERE is_primary = TRUE;
--> statement-breakpoint
CREATE TABLE student_enrollments (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  class_id TEXT REFERENCES classes(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT student_enrollments_status_check CHECK (status IN ('ACTIVE', 'COMPLETED', 'WITHDRAWN'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX student_enrollments_org_student_year_uq
  ON student_enrollments (organization_id, student_id, academic_year_id);
--> statement-breakpoint
CREATE INDEX student_enrollments_org_year_class_idx
  ON student_enrollments (organization_id, academic_year_id, class_id);
--> statement-breakpoint
CREATE TABLE student_class_history (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  from_class_id TEXT REFERENCES classes(id),
  to_class_id TEXT REFERENCES classes(id),
  effective_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  changed_by_user_id TEXT NOT NULL REFERENCES users(id),
  recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
);
--> statement-breakpoint
CREATE INDEX student_class_history_org_student_date_idx
  ON student_class_history (organization_id, student_id, effective_date);
