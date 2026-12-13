-- CampusLink Studio saved drafts library. No sample content is inserted.
CREATE TABLE IF NOT EXISTS campuslink_studio_saved_drafts (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  media_kind text NOT NULL DEFAULT 'TEXT',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campuslink_studio_saved_owner_updated_idx
  ON campuslink_studio_saved_drafts(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS campuslink_studio_saved_org_idx
  ON campuslink_studio_saved_drafts(organization_id);
