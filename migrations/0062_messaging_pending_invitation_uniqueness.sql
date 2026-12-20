-- Retain the oldest pending invitation when legacy duplicates exist.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY conversation_id, invitee_id
    ORDER BY created_at ASC, id ASC
  ) AS rn
  FROM conversation_invitations
  WHERE status = 'PENDING'
)
DELETE FROM conversation_invitations ci USING ranked r
WHERE ci.id = r.id AND r.rn > 1;

-- A recipient can have only one pending invitation to a group.
CREATE UNIQUE INDEX IF NOT EXISTS conversation_invitations_pending_uq
  ON conversation_invitations (conversation_id, invitee_id)
  WHERE status = 'PENDING';
