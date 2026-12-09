ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "firebase_uid" text;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_firebase_uid_unique" UNIQUE ("firebase_uid");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
