-- Phase 4: controlled administrative lifecycle and immutable business events.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM students WHERE status NOT IN ('ENROLLED','ACTIVE','SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED','WITHDRAWN')) THEN
    RAISE EXCEPTION 'Student lifecycle migration blocked: unsupported legacy student statuses exist. Reconcile them before retrying.';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE students ADD CONSTRAINT students_lifecycle_status_check
  CHECK (status IN ('ENROLLED','ACTIVE','SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED','WITHDRAWN'));
--> statement-breakpoint
CREATE TABLE student_lifecycle_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('STATUS_CHANGED','SUSPENDED','REACTIVATED','TRANSFERRED','GRADUATED','ARCHIVED','REENROLLED')),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
);
--> statement-breakpoint
CREATE INDEX student_lifecycle_events_org_student_date_idx ON student_lifecycle_events (organization_id, student_id, effective_date DESC, recorded_at DESC);
--> statement-breakpoint
CREATE FUNCTION prevent_student_lifecycle_event_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Student lifecycle events are immutable.'; END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER student_lifecycle_events_immutable BEFORE UPDATE OR DELETE ON student_lifecycle_events
  FOR EACH ROW EXECUTE FUNCTION prevent_student_lifecycle_event_mutation();
