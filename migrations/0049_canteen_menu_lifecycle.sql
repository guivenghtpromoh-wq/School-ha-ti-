-- Phase 5 N02: explicit publication lifecycle for school canteen menus.
ALTER TABLE canteen_menus
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'DRAFT';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM canteen_menus
    GROUP BY organization_id, week_date, day_of_week
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate canteen menu entries exist for the same school, week and weekday; resolve duplicates before applying migration 0049.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS canteen_menus_org_week_day_uq
  ON canteen_menus (organization_id, week_date, day_of_week);

CREATE INDEX IF NOT EXISTS canteen_menus_org_status_week_idx
  ON canteen_menus (organization_id, status, week_date);

CREATE INDEX IF NOT EXISTS canteen_subscriptions_org_student_status_idx
  ON canteen_subscriptions (organization_id, student_id, status);
