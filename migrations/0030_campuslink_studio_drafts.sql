-- CampusLink Studio private text drafts. One current composer draft per member.
-- No seed/demo content is inserted.
CREATE TABLE IF NOT EXISTS campuslink_studio_drafts (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  owner_id text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  content text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campuslink_studio_drafts_updated_idx
  ON campuslink_studio_drafts(updated_at DESC);
