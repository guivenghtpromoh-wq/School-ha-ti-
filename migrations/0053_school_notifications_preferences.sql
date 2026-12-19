ALTER TABLE "notifications" ADD COLUMN "read_at" timestamp;
--> statement-breakpoint
UPDATE "notifications" SET "read_at" = "created_at" WHERE "is_read" = true AND "read_at" IS NULL;
--> statement-breakpoint
CREATE INDEX "notifications_org_user_read_created_idx" ON "notifications" ("organization_id", "user_id", "is_read", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organizations"("id"),
  "user_id" text NOT NULL REFERENCES "users"("id"),
  "type" text NOT NULL CHECK ("type" IN ('GRADE', 'ATTENDANCE', 'MESSAGE', 'ASSIGNMENT', 'PAYMENT', 'ANNOUNCEMENT')),
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "notification_preferences_org_user_type_uq" UNIQUE ("organization_id", "user_id", "type")
);
--> statement-breakpoint
CREATE INDEX "notification_preferences_org_user_idx" ON "notification_preferences" ("organization_id", "user_id");
