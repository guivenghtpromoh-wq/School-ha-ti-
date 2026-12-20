-- Persist user-scoped messaging preferences across authenticated devices.
CREATE TABLE IF NOT EXISTS messaging_user_preferences (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS messaging_user_preferences_user_uq
  ON messaging_user_preferences (user_id);

CREATE INDEX IF NOT EXISTS messaging_user_preferences_org_user_idx
  ON messaging_user_preferences (organization_id, user_id);
