CREATE TABLE "academic_calendar_events" (
  "id" text PRIMARY KEY NOT NULL,
  "scope" text NOT NULL,
  "organization_id" text,
  "academic_year" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "category" text NOT NULL,
  "start_date" text NOT NULL,
  "end_date" text NOT NULL,
  "source_reference" text DEFAULT '' NOT NULL,
  "created_by_user_id" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "academic_calendar_scope_org_check" CHECK (
    ("scope" = 'MENFP' AND "organization_id" IS NULL) OR
    ("scope" = 'SCHOOL' AND "organization_id" IS NOT NULL)
  ),
  CONSTRAINT "academic_calendar_scope_check" CHECK ("scope" IN ('MENFP', 'SCHOOL')),
  CONSTRAINT "academic_calendar_dates_check" CHECK ("start_date" <= "end_date")
);
--> statement-breakpoint
ALTER TABLE "academic_calendar_events" ADD CONSTRAINT "academic_calendar_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "academic_calendar_events" ADD CONSTRAINT "academic_calendar_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "academic_calendar_scope_year_idx" ON "academic_calendar_events" USING btree ("scope","academic_year");
--> statement-breakpoint
CREATE INDEX "academic_calendar_org_year_idx" ON "academic_calendar_events" USING btree ("organization_id","academic_year");
--> statement-breakpoint
CREATE FUNCTION "prevent_menfp_calendar_mutation"() RETURNS trigger AS $$
BEGIN
  IF OLD."scope" = 'MENFP' THEN
    RAISE EXCEPTION 'MENFP calendar events are immutable';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "academic_calendar_menfp_immutable"
BEFORE UPDATE OR DELETE ON "academic_calendar_events"
FOR EACH ROW EXECUTE FUNCTION "prevent_menfp_calendar_mutation"();
--> statement-breakpoint
