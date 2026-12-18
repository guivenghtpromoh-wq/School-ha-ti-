ALTER TABLE "discipline_incidents"
  ADD COLUMN "assigned_to_user_id" text REFERENCES "users"("id"),
  ADD COLUMN "incident_type" text NOT NULL DEFAULT 'BEHAVIOR',
  ADD COLUMN "resolution_note" text NOT NULL DEFAULT '',
  ADD COLUMN "resolved_at" timestamp,
  ADD COLUMN "resolved_by_user_id" text REFERENCES "users"("id"),
  ADD COLUMN "updated_at" timestamp NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE "discipline_incidents"
  ADD CONSTRAINT "discipline_incidents_type_check"
    CHECK ("incident_type" IN ('BEHAVIOR', 'ATTENDANCE', 'SAFETY', 'PROPERTY', 'ACADEMIC', 'OTHER')),
  ADD CONSTRAINT "discipline_incidents_severity_check"
    CHECK ("severity" IN ('MINOR', 'MODERATE', 'MAJOR', 'CRITICAL')),
  ADD CONSTRAINT "discipline_incidents_status_check"
    CHECK ("status" IN ('RECORDED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED')),
  ADD CONSTRAINT "discipline_incidents_resolution_check"
    CHECK (
      ("status" IN ('RECORDED', 'UNDER_REVIEW') AND "resolved_at" IS NULL AND "resolved_by_user_id" IS NULL)
      OR ("status" IN ('RESOLVED', 'DISMISSED') AND "resolved_at" IS NOT NULL AND "resolved_by_user_id" IS NOT NULL)
    );
--> statement-breakpoint
CREATE INDEX "discipline_incidents_org_status_date_idx"
  ON "discipline_incidents" ("organization_id", "status", "incident_date");
--> statement-breakpoint
CREATE INDEX "discipline_incidents_org_student_date_idx"
  ON "discipline_incidents" ("organization_id", "student_id", "incident_date");
--> statement-breakpoint
CREATE INDEX "discipline_incidents_org_assignee_idx"
  ON "discipline_incidents" ("organization_id", "assigned_to_user_id");
--> statement-breakpoint
CREATE TABLE "discipline_incident_events" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organizations"("id"),
  "incident_id" text NOT NULL REFERENCES "discipline_incidents"("id"),
  "event_type" text NOT NULL CHECK ("event_type" IN ('CREATED', 'STATUS_CHANGED')),
  "from_status" text,
  "to_status" text,
  "changed_fields" text[] NOT NULL DEFAULT ARRAY[]::text[],
  "performed_by_user_id" text NOT NULL REFERENCES "users"("id"),
  "created_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "discipline_incident_events_org_incident_created_idx"
  ON "discipline_incident_events" ("organization_id", "incident_id", "created_at");
