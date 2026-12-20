-- A recipient can have only one pending invitation to a group.
CREATE UNIQUE INDEX IF NOT EXISTS conversation_invitations_pending_uq
  ON conversation_invitations (conversation_id, invitee_id)
  WHERE status = 'PENDING';
