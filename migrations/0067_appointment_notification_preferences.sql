-- Phase 9: allow users to manage appointment notification preferences.
ALTER TABLE notification_preferences
  DROP CONSTRAINT IF EXISTS notification_preferences_type_check;
--> statement-breakpoint
ALTER TABLE notification_preferences
  ADD CONSTRAINT notification_preferences_type_check
  CHECK (type IN ('GRADE', 'ATTENDANCE', 'MESSAGE', 'ASSIGNMENT', 'PAYMENT', 'ANNOUNCEMENT', 'APPOINTMENT'));
