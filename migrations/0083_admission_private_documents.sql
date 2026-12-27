-- Private supporting documents for student admission requests.
CREATE TABLE admission_documents (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  admission_id TEXT NOT NULL REFERENCES admissions(id),
  category TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 15728640),
  storage_key TEXT NOT NULL,
  storage_type TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX admission_documents_org_admission_created_idx
  ON admission_documents (organization_id, admission_id, created_at);
