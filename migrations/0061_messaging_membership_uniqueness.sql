-- Preserve the safest active membership and its per-user inbox state before deduplication.
WITH ranked AS (
  SELECT id, conversation_id, user_id,
    ROW_NUMBER() OVER (
      PARTITION BY conversation_id, user_id
      ORDER BY (deleted_at IS NULL) DESC, (member_role = 'ADMIN') DESC, joined_at DESC, id ASC
    ) AS rn
  FROM conversation_members
), merged AS (
  SELECT conversation_id, user_id,
    BOOL_OR(deleted_at IS NULL) AS has_active_membership,
    MAX(pinned_at) FILTER (WHERE deleted_at IS NULL) AS active_pinned_at,
    MAX(archived_at) FILTER (WHERE deleted_at IS NULL) AS active_archived_at,
    MAX(last_read_at) FILTER (WHERE deleted_at IS NULL) AS active_last_read_at,
    MAX(joined_at) FILTER (WHERE deleted_at IS NULL) AS active_joined_at,
    MAX(pinned_at) AS any_pinned_at,
    MAX(archived_at) AS any_archived_at,
    MAX(deleted_at) AS any_deleted_at,
    MAX(last_read_at) AS any_last_read_at,
    MAX(joined_at) AS any_joined_at
  FROM conversation_members
  GROUP BY conversation_id, user_id
)
UPDATE conversation_members keeper
SET pinned_at = CASE WHEN merged.has_active_membership THEN merged.active_pinned_at ELSE merged.any_pinned_at END,
    archived_at = CASE WHEN merged.has_active_membership THEN merged.active_archived_at ELSE merged.any_archived_at END,
    deleted_at = CASE WHEN merged.has_active_membership THEN NULL ELSE merged.any_deleted_at END,
    last_read_at = CASE WHEN merged.has_active_membership THEN merged.active_last_read_at ELSE merged.any_last_read_at END,
    joined_at = CASE WHEN merged.has_active_membership THEN merged.active_joined_at ELSE merged.any_joined_at END
FROM ranked
JOIN merged ON merged.conversation_id = ranked.conversation_id AND merged.user_id = ranked.user_id
WHERE ranked.rn = 1 AND keeper.id = ranked.id;

-- Preserve administrator role only from an active canonical membership row.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY conversation_id, user_id
    ORDER BY (deleted_at IS NULL) DESC, (member_role = 'ADMIN') DESC, joined_at DESC, id ASC
  ) AS rn
  FROM conversation_members
)
DELETE FROM conversation_members cm USING ranked r
WHERE cm.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS conversation_members_conversation_user_uq
  ON conversation_members (conversation_id, user_id);
CREATE INDEX IF NOT EXISTS conversation_members_user_inbox_idx
  ON conversation_members (user_id, archived_at, deleted_at, pinned_at);
