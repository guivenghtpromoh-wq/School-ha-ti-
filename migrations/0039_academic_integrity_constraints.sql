-- Enforce one grade per student/evaluation, one attendance mark per session,
-- one daily attendance session per class/subject, and one report card per student/term.
-- Fail closed if legacy duplicate rows exist; never discard academic records automatically.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM grades GROUP BY assessment_id, student_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Academic integrity migration blocked: duplicate grades exist for an assessment/student pair. Reconcile records before retrying.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance_records GROUP BY session_id, student_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Academic integrity migration blocked: duplicate attendance records exist for a session/student pair. Reconcile records before retrying.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM attendance_sessions
    GROUP BY organization_id, class_id, date, COALESCE(subject_id, '')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Academic integrity migration blocked: duplicate attendance sessions exist for a class/date/subject. Reconcile records before retrying.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM report_cards GROUP BY organization_id, student_id, term_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Academic integrity migration blocked: duplicate report cards exist for a student/term. Reconcile records before retrying.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS grades_assessment_student_uq
  ON grades (assessment_id, student_id);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_records_session_student_uq
  ON attendance_records (session_id, student_id);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_sessions_org_class_date_subject_uq
  ON attendance_sessions (organization_id, class_id, date, COALESCE(subject_id, ''));

CREATE UNIQUE INDEX IF NOT EXISTS report_cards_org_student_term_uq
  ON report_cards (organization_id, student_id, term_id);
