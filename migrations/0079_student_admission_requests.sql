CREATE TABLE IF NOT EXISTS student_admission_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  class_id TEXT NOT NULL REFERENCES classes(id),
  student_first_name TEXT NOT NULL,
  student_last_name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  gender TEXT NOT NULL,
  guardian_name TEXT NOT NULL,
  guardian_phone TEXT NOT NULL,
  guardian_email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  tracking_code_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING',
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_by_user_id TEXT REFERENCES users(id),
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT student_admission_requests_status_check CHECK (status IN ('PENDING', 'UNDER_REVIEW', 'CONTACTED', 'NEEDS_INFORMATION', 'APPROVED', 'REJECTED', 'CANCELLED', 'FINALIZED'))
);
CREATE INDEX IF NOT EXISTS student_admission_requests_org_status_idx
  ON student_admission_requests (organization_id, status, created_at);
CREATE INDEX IF NOT EXISTS student_admission_requests_org_class_idx
  ON student_admission_requests (organization_id, class_id, status);
