-- Accelerate active group-call lookup without indexing completed call history.
CREATE INDEX IF NOT EXISTS calls_active_conversation_lookup_idx
  ON calls (organization_id, conversation_id, started_at DESC)
  WHERE status IN ('INITIATED', 'ACCEPTED');
