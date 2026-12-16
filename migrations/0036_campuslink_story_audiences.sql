-- Allow stories to be shared across CampusLink while retaining school-only and private audiences.
ALTER TABLE campuslink_stories
  ALTER COLUMN audience SET DEFAULT 'CAMPUSLINK';

ALTER TABLE campuslink_stories
  DROP CONSTRAINT IF EXISTS campuslink_stories_audience_check;

ALTER TABLE campuslink_stories
  ADD CONSTRAINT campuslink_stories_audience_check
  CHECK (audience IN ('CAMPUSLINK','SCHOOL','PRIVATE'));
