-- Group invitations are tenant-scoped and require an explicit recipient decision.
CREATE TABLE IF NOT EXISTS conversation_invitations (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  inviter_id text NOT NULL REFERENCES users(id),
  invitee_id text NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT NOW(),
  responded_at timestamptz
);
CREATE INDEX IF NOT EXISTS conversation_invitations_invitee_status_idx
  ON conversation_invitations (invitee_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS conversation_invitations_conversation_idx
  ON conversation_invitations (conversation_id, status);
