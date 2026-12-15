-- Private communities, membership requests, shared files and group events.
-- All schema operations are safe to retry after an interrupted migration.
ALTER TABLE groups
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'PUBLIC';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'groups_visibility_check'
      AND conrelid = 'groups'::regclass
  ) THEN
    ALTER TABLE groups
      ADD CONSTRAINT groups_visibility_check
      CHECK (visibility IN ('PUBLIC','PRIVATE'));
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS group_join_requests (
  id text PRIMARY KEY,
  group_id text NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  reviewed_by_user_id text REFERENCES users(id),
  reviewed_at timestamp,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT group_join_requests_group_user_unique UNIQUE(group_id,user_id)
);
CREATE INDEX IF NOT EXISTS group_join_requests_group_status_idx ON group_join_requests(group_id,status,created_at);

CREATE TABLE IF NOT EXISTS group_files (
  id text PRIMARY KEY,
  group_id text NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organizations(id),
  uploaded_by_user_id text NOT NULL REFERENCES users(id),
  file_name text NOT NULL,
  storage_key text NOT NULL,
  storage_type text NOT NULL CHECK(storage_type IN ('S3','LOCAL')),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 15728640),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','REMOVED')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS group_files_group_created_idx ON group_files(group_id,created_at DESC);

CREATE TABLE IF NOT EXISTS group_events (
  id text PRIMARY KEY,
  group_id text NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organizations(id),
  created_by_user_id text NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  timezone text NOT NULL DEFAULT 'America/Port-au-Prince',
  starts_at timestamp NOT NULL,
  ends_at timestamp NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','CANCELLED')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS group_events_group_starts_idx ON group_events(group_id,starts_at);

CREATE TABLE IF NOT EXISTS group_event_rsvps (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES group_events(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK(status IN ('GOING','INTERESTED','NOT_GOING')),
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT group_event_rsvps_event_user_unique UNIQUE(event_id,user_id)
);
