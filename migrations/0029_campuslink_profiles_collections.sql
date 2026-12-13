-- CampusLink profile collections. No demo records are inserted.
CREATE TABLE IF NOT EXISTS social_collections (
  id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organizations(id),
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  visibility text NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PRIVATE','PUBLIC')),
  created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS social_collections_owner_name_unique ON social_collections(owner_id,name);
CREATE INDEX IF NOT EXISTS social_collections_owner_idx ON social_collections(owner_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS social_collection_posts (
  id text PRIMARY KEY, collection_id text NOT NULL REFERENCES social_collections(id) ON DELETE CASCADE,
  post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE, added_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS social_collection_posts_unique ON social_collection_posts(collection_id,post_id);
CREATE INDEX IF NOT EXISTS social_collection_posts_order_idx ON social_collection_posts(collection_id,added_at DESC);
