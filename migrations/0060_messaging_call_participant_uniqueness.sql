-- Enforce one participant record per account and call; reconnects reactivate the same row.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY call_id, user_id ORDER BY joined_at DESC, id DESC) AS rn
  FROM call_participants
)
DELETE FROM call_participants cp USING ranked r WHERE cp.id = r.id AND r.rn > 1;
CREATE UNIQUE INDEX IF NOT EXISTS call_participants_call_user_uq ON call_participants (call_id, user_id);
CREATE INDEX IF NOT EXISTS call_participants_call_status_idx ON call_participants (call_id, status);
