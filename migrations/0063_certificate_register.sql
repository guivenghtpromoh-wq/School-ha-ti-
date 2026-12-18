-- Phase 9: tenant-scoped certificate issuance, immutable numbering and revocation.
CREATE TABLE IF NOT EXISTS certificate_sequences (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
  current_value BIGINT NOT NULL DEFAULT 0 CHECK (current_value >= 0)
);

CREATE TABLE IF NOT EXISTS certificate_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  document_id TEXT REFERENCES documents(id),
  certificate_number TEXT NOT NULL,
  certificate_type TEXT NOT NULL CHECK (certificate_type IN ('ENROLLMENT', 'ATTENDANCE', 'COMPLETION', 'CONDUCT', 'TRANSFER', 'OTHER')),
  title TEXT NOT NULL,
  academic_year TEXT,
  verification_token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'REVOKED')),
  issued_by_user_id TEXT NOT NULL REFERENCES users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_by_user_id TEXT REFERENCES users(id),
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT certificate_records_org_number_uq UNIQUE (organization_id, certificate_number),
  CONSTRAINT certificate_records_revocation_state_check CHECK (
    (status = 'ISSUED' AND revoked_at IS NULL AND revoked_by_user_id IS NULL AND revocation_reason IS NULL)
    OR
    (status = 'REVOKED' AND revoked_at IS NOT NULL AND revoked_by_user_id IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS certificate_records_org_status_issued_idx
  ON certificate_records (organization_id, status, issued_at DESC);
CREATE INDEX IF NOT EXISTS certificate_records_org_student_idx
  ON certificate_records (organization_id, student_id, issued_at DESC);
