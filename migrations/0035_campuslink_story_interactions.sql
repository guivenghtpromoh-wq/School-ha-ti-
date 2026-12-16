-- Story reactions and private replies.
CREATE TABLE IF NOT EXISTS campuslink_story_reactions (
  id text PRIMARY KEY,
  story_id text NOT NULL REFERENCES campuslink_stories(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('LIKE','LOVE','APPLAUD')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT campuslink_story_reactions_story_user_unique UNIQUE(story_id,user_id)
);
CREATE INDEX IF NOT EXISTS campuslink_story_reactions_story_idx ON campuslink_story_reactions(story_id,reaction_type);
CREATE TABLE IF NOT EXISTS campuslink_story_replies (
  id text PRIMARY KEY,
  story_id text NOT NULL REFERENCES campuslink_stories(id) ON DELETE CASCADE,
  sender_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 500),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_read boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS campuslink_story_replies_story_idx ON campuslink_story_replies(story_id,created_at DESC);
CREATE INDEX IF NOT EXISTS campuslink_story_replies_sender_idx ON campuslink_story_replies(sender_id,created_at DESC);
