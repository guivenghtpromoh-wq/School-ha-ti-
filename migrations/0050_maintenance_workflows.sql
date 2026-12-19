ALTER TABLE "maintenance_tickets"
  ADD COLUMN "asset_type" text DEFAULT 'EQUIPMENT' NOT NULL,
  ADD COLUMN "assigned_to_user_id" text,
  ADD COLUMN "due_date" text,
  ADD COLUMN "actual_cost" numeric(12,2) DEFAULT '0.00' NOT NULL,
  ADD COLUMN "reported_by_user_id" text,
  ADD COLUMN "completed_at" timestamp,
  ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;
--> statement-breakpoint
UPDATE "maintenance_tickets" SET "asset_type" = 'EQUIPMENT' WHERE "asset_type" IS NULL;
--> statement-breakpoint
ALTER TABLE "maintenance_tickets"
  ADD CONSTRAINT "maintenance_tickets_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action,
  ADD CONSTRAINT "maintenance_tickets_reported_by_user_id_users_id_fk" FOREIGN KEY ("reported_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "maintenance_tickets" DROP CONSTRAINT IF EXISTS "maintenance_tickets_status_check";
--> statement-breakpoint
ALTER TABLE "maintenance_tickets" ADD CONSTRAINT "maintenance_tickets_status_check" CHECK ("status" IN ('PENDING','IN_PROGRESS','SUSPENDED','COMPLETED','CANCELLED'));
--> statement-breakpoint
ALTER TABLE "maintenance_tickets" ADD CONSTRAINT "maintenance_tickets_asset_type_check" CHECK ("asset_type" IN ('EQUIPMENT','ROOM','BUILDING','OTHER'));
--> statement-breakpoint
ALTER TABLE "maintenance_tickets" ADD CONSTRAINT "maintenance_tickets_cost_check" CHECK ("cost" >= 0 AND "actual_cost" >= 0);
--> statement-breakpoint
CREATE INDEX "maintenance_tickets_org_status_idx" ON "maintenance_tickets" ("organization_id","status","created_at");
--> statement-breakpoint
CREATE INDEX "maintenance_tickets_org_assignee_idx" ON "maintenance_tickets" ("organization_id","assigned_to_user_id","status");
--> statement-breakpoint
CREATE TABLE "maintenance_ticket_events" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organizations"("id"),
  "ticket_id" text NOT NULL REFERENCES "maintenance_tickets"("id"),
  "event_type" text NOT NULL,
  "previous_status" text,
  "next_status" text,
  "note" text DEFAULT '' NOT NULL,
  "performed_by_user_id" text NOT NULL REFERENCES "users"("id"),
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "maintenance_ticket_events_org_ticket_idx" ON "maintenance_ticket_events" ("organization_id","ticket_id","created_at");
