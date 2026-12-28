ALTER TABLE "attendance_sessions" ADD COLUMN "timetable_id" text;
--> statement-breakpoint
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_timetable_id_timetables_id_fk" FOREIGN KEY ("timetable_id") REFERENCES "public"."timetables"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
DROP INDEX IF EXISTS "attendance_sessions_org_class_date_subject_uq";
--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_sessions_org_class_date_subject_slot_uq"
ON "attendance_sessions" ("organization_id", "class_id", "date", COALESCE("subject_id", ''), COALESCE("timetable_id", ''));