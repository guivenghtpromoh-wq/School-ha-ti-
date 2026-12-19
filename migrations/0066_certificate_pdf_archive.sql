-- Phase 9: keep an encrypted verification token and a document archive entry for each generated certificate.
ALTER TABLE certificate_records
  ADD COLUMN IF NOT EXISTS verification_token_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS archive_document_id TEXT REFERENCES documents(id),
  ADD COLUMN IF NOT EXISTS archive_snapshot TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS certificate_records_archive_document_uq
  ON certificate_records (archive_document_id)
  WHERE archive_document_id IS NOT NULL;
