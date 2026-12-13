ALTER TABLE posts
  ADD COLUMN group_id text;

ALTER TABLE posts
  ADD CONSTRAINT posts_group_id_groups_id_fk
  FOREIGN KEY (group_id) REFERENCES groups(id);

CREATE INDEX posts_group_created_idx
  ON posts (group_id, created_at DESC)
  WHERE group_id IS NOT NULL;
