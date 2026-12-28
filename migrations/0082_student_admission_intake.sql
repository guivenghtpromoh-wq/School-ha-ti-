-- Extend the existing admission record into a secure public intake and controlled enrollment workflow.
ALTER TABLE admissions ADD COLUMN tracking_code_hash TEXT;
--> statement-breakpoint
ALTER TABLE admissions ADD COLUMN converted_student_id TEXT REFERENCES students(id);
--> statement-breakpoint
ALTER TABLE admissions ADD COLUMN decision_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE admissions ADD COLUMN reviewed_by_user_id TEXT REFERENCES users(id);
--> statement-breakpoint
ALTER TABLE admissions ADD COLUMN reviewed_at TIMESTAMP;
--> statement-breakpoint
ALTER TABLE admissions ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE UNIQUE INDEX admissions_tracking_code_hash_uq ON admissions (tracking_code_hash) WHERE tracking_code_hash IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX admissions_converted_student_id_uq ON admissions (converted_student_id) WHERE converted_student_id IS NOT NULL;
