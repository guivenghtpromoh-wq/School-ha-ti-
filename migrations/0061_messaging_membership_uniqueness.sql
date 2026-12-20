-- Prevent duplicate membership rows, preserving administrator membership when duplicates exist.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY conversation_id, user_id
    ORDER BY (member_role = 'ADMIN') DESC, joined_at ASC, id ASC
  ) AS rn
  FROM conversation_members
)
DELETE FROM conversation_members cm USING ranked r
WHERE cm.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS conversation_members_conversation_user_uq
  ON conversation_members (conversation_id, user_id);
CREATE INDEX IF NOT EXISTS conversation_members_user_inbox_idx
  ON conversation_members (user_id, archived_at, deleted_at, pinned_at);
