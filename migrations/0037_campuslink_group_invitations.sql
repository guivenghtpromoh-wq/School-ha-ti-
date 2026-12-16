-- Invitations to public and private CampusLink groups.
CREATE TABLE IF NOT EXISTS group_invitations (
  id text PRIMARY KEY,
  group_id text NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  invitee_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED')),
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at timestamp,
  CONSTRAINT group_invitations_group_invitee_unique UNIQUE(group_id, invitee_id)
);
CREATE INDEX IF NOT EXISTS group_invitations_invitee_status_idx ON group_invitations(invitee_id,status,created_at DESC);
