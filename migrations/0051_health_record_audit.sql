ALTER TABLE "health_records"
  ADD COLUMN "created_by_user_id" text,
  ADD COLUMN "updated_by_user_id" text,
  ADD COLUMN "reviewed_at" timestamp,
  ADD COLUMN "reviewed_by_user_id" text;
--> statement-breakpoint
ALTER TABLE "health_records"
  ADD CONSTRAINT "health_records_created_by_user_id_users_id_fk"
    FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id"),
  ADD CONSTRAINT "health_records_updated_by_user_id_users_id_fk"
    FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id"),
  ADD CONSTRAINT "health_records_reviewed_by_user_id_users_id_fk"
    FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "health_records"
    GROUP BY "organization_id", "student_id"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one health record per student: duplicate organization/student records require manual reconciliation.';
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX "health_records_org_student_unique"
  ON "health_records" ("organization_id", "student_id");
--> statement-breakpoint
CREATE INDEX "health_records_org_updated_idx"
  ON "health_records" ("organization_id", "updated_at");
--> statement-breakpoint
CREATE TABLE "health_record_events" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organizations"("id"),
  "health_record_id" text NOT NULL REFERENCES "health_records"("id"),
  "student_id" text NOT NULL REFERENCES "students"("id"),
  "event_type" text NOT NULL CHECK ("event_type" IN ('CREATED', 'UPDATED', 'REVIEWED')),
  "changed_fields" text[] NOT NULL DEFAULT ARRAY[]::text[],
  "performed_by_user_id" text NOT NULL REFERENCES "users"("id"),
  "created_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "health_record_events_org_record_created_idx"
  ON "health_record_events" ("organization_id", "health_record_id", "created_at");
