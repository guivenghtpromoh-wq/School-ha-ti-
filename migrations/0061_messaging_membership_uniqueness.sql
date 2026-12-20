-- Preserve the most useful per-user inbox state on the canonical membership row before deduplication.
WITH ranked AS (
  SELECT id, conversation_id, user_id,
    ROW_NUMBER() OVER (
      PARTITION BY conversation_id, user_id
      ORDER BY (member_role = 'ADMIN') DESC, joined_at ASC, id ASC
    ) AS rn
  FROM conversation_members
), merged AS (
  SELECT conversation_id, user_id,
    MAX(pinned_at) AS pinned_at,
    MAX(archived_at) AS archived_at,
    MAX(deleted_at) AS deleted_at,
    MAX(last_read_at) AS last_read_at,
    MIN(joined_at) AS joined_at
  FROM conversation_members
  GROUP BY conversation_id, user_id
)
UPDATE conversation_members keeper
SET pinned_at = merged.pinned_at,
    archived_at = merged.archived_at,
    deleted_at = merged.deleted_at,
    last_read_at = merged.last_read_at,
    joined_at = merged.joined_at
FROM ranked
JOIN merged ON merged.conversation_id = ranked.conversation_id AND merged.user_id = ranked.user_id
WHERE ranked.rn = 1 AND keeper.id = ranked.id;

-- Preserve administrator membership when removing duplicate rows.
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
