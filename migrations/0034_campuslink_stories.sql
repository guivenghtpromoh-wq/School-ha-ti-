-- CampusLink Stories: tenant-scoped, expiring media and deduplicated view tracking.
CREATE TABLE IF NOT EXISTS campuslink_stories (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('PHOTO','VIDEO')),
  storage_key text NOT NULL,
  storage_type text NOT NULL CHECK (storage_type IN ('S3','LOCAL')),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp','video/mp4','video/webm')),
  caption text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT 'SCHOOL' CHECK (audience IN ('SCHOOL','PRIVATE')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REMOVED')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamp NOT NULL,
  CHECK (expires_at > created_at),
  CHECK ((media_type = 'PHOTO' AND content_type LIKE 'image/%') OR (media_type = 'VIDEO' AND content_type LIKE 'video/%'))
);
CREATE INDEX IF NOT EXISTS campuslink_stories_org_expiry_idx ON campuslink_stories(organization_id, expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS campuslink_stories_author_idx ON campuslink_stories(author_id, created_at DESC);
CREATE TABLE IF NOT EXISTS campuslink_story_views (
  id text PRIMARY KEY,
  story_id text NOT NULL REFERENCES campuslink_stories(id) ON DELETE CASCADE,
  viewer_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT campuslink_story_views_story_viewer_unique UNIQUE(story_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS campuslink_story_views_story_viewed_idx ON campuslink_story_views(story_id, viewed_at DESC);
