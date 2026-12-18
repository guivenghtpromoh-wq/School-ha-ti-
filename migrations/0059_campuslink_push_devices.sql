-- CampusLink opt-in Web Push subscriptions. Endpoints are scoped to one School Haïti identity.
CREATE TABLE IF NOT EXISTS cl_push_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth_secret TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_cl_push_devices_user_active
  ON cl_push_devices (user_id, last_seen_at DESC) WHERE revoked_at IS NULL;
