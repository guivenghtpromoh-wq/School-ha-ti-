-- Separate inbox hiding from group membership removal.
ALTER TABLE conversation_members
  ADD COLUMN IF NOT EXISTS removed_at timestamptz;

-- Older group removals used deleted_at and cleared last_read_at.
-- Preserve ordinary hidden conversations (which set last_read_at) as active memberships.
UPDATE conversation_members cm
SET removed_at = cm.deleted_at,
    deleted_at = NULL
FROM conversations c
WHERE c.id = cm.conversation_id
  AND c.is_group = true
  AND cm.deleted_at IS NOT NULL
  AND cm.last_read_at IS NULL
  AND cm.archived_at IS NULL;

CREATE INDEX IF NOT EXISTS conversation_members_active_idx
  ON conversation_members (conversation_id, removed_at, user_id);
