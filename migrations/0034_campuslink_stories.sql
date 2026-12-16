-- CampusLink Stories: short-lived, institution-scoped media. Expiration is enforced at read time.
CREATE TABLE IF NOT EXISTS campuslink_stories (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_key text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'VIDEO')),
  content_type text NOT NULL,
  caption text NOT NULL DEFAULT '',
  expires_at timestamp NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campuslink_stories_org_expiry_idx ON campuslink_stories(organization_id, expires_at);
CREATE INDEX IF NOT EXISTS campuslink_stories_author_created_idx ON campuslink_stories(author_id, created_at DESC);
