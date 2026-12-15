-- Group posts: make every DDL operation safe to retry after interrupted startup.
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS group_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'posts_group_id_groups_id_fk'
      AND conrelid = 'posts'::regclass
  ) THEN
    ALTER TABLE posts
      ADD CONSTRAINT posts_group_id_groups_id_fk
      FOREIGN KEY (group_id) REFERENCES groups(id);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS posts_group_created_idx
  ON posts (group_id, created_at DESC)
  WHERE group_id IS NOT NULL;
