-- CampusLink Phase 3: real single-choice polls attached to social posts.
CREATE TABLE IF NOT EXISTS social_polls (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  ends_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT social_polls_question_length CHECK (char_length(question) BETWEEN 5 AND 240)
);

CREATE TABLE IF NOT EXISTS social_poll_options (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES social_polls(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT social_poll_options_label_length CHECK (char_length(label) BETWEEN 1 AND 80)
);

CREATE INDEX IF NOT EXISTS social_poll_options_position_idx
  ON social_poll_options (poll_id, position);

CREATE TABLE IF NOT EXISTS social_poll_votes (
  id TEXT PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES social_polls(id) ON DELETE CASCADE,
  option_id TEXT NOT NULL REFERENCES social_poll_options(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT social_poll_votes_poll_user_unique UNIQUE (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS social_poll_votes_option_idx
  ON social_poll_votes (poll_id, option_id);

-- Never discard existing reactions during a migration.
-- If historical duplicates exist, stop and require a reviewed, backed-up repair.
DO $
BEGIN
  IF EXISTS (
    SELECT 1
    FROM reactions
    GROUP BY post_id, user_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate reactions detected. Back up and resolve them explicitly before applying migration 0028.';
  END IF;
END $;

CREATE UNIQUE INDEX IF NOT EXISTS social_reactions_post_user_unique
  ON reactions (post_id, user_id);

CREATE INDEX IF NOT EXISTS posts_feed_created_idx
  ON posts (created_at, id);

CREATE INDEX IF NOT EXISTS comments_post_created_idx
  ON comments (post_id, created_at, id);
