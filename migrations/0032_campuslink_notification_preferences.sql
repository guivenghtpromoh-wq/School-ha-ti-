-- Per-member notification preferences for CampusLink. No sample data is inserted.
CREATE TABLE IF NOT EXISTS campuslink_notification_preferences (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_types text NOT NULL DEFAULT '[]',
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT campuslink_notification_preferences_member_unique UNIQUE (organization_id, user_id)
);
