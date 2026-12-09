ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "firebase_uid" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_firebase_uid_unique" ON "users" USING btree ("firebase_uid");
