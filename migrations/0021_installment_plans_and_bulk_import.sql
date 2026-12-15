-- School Haïti: installment schedules, per-student installment invoices, and bulk import audit.
-- This migration is intentionally additive; it does not rewrite existing invoices or payments.
-- Every DDL operation is safe to retry because the migration runner records versions
-- only after the SQL file completes.

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'HTG';

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'HTG';

ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'HTG';

-- Guard named constraints as well as columns: the migration runner is not transactional,
-- so a retry after a partial execution must not fail on an already-created constraint.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'invoices_currency_supported'
      AND conrelid = 'invoices'::regclass
  ) THEN
    ALTER TABLE invoices
      ADD CONSTRAINT invoices_currency_supported
      CHECK (currency IN ('USD', 'HTG'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_currency_supported'
      AND conrelid = 'payments'::regclass
  ) THEN
    ALTER TABLE payments
      ADD CONSTRAINT payments_currency_supported
      CHECK (currency IN ('USD', 'HTG'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'receipts_currency_supported'
      AND conrelid = 'receipts'::regclass
  ) THEN
    ALTER TABLE receipts
      ADD CONSTRAINT receipts_currency_supported
      CHECK (currency IN ('USD', 'HTG'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS fee_installments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  name TEXT NOT NULL,
  installment_number INTEGER NOT NULL CHECK (installment_number > 0),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'HTG')),
  due_date TEXT NOT NULL,
  is_required_for_report_card BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fee_installments_org_year_number_unique UNIQUE (organization_id, academic_year_id, installment_number)
);

CREATE TABLE IF NOT EXISTS student_fee_installments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  fee_installment_id TEXT NOT NULL REFERENCES fee_installments(id),
  invoice_id TEXT NOT NULL UNIQUE REFERENCES invoices(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT student_fee_installments_student_installment_unique UNIQUE (organization_id, student_id, fee_installment_id)
);

CREATE INDEX IF NOT EXISTS fee_installments_org_year_idx
  ON fee_installments (organization_id, academic_year_id, is_active);

CREATE INDEX IF NOT EXISTS student_fee_installments_student_idx
  ON student_fee_installments (organization_id, student_id);

CREATE TABLE IF NOT EXISTS bulk_import_jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('STUDENT', 'GUARDIAN', 'TEACHER', 'PERSONNEL')),
  status TEXT NOT NULL CHECK (status IN ('VALIDATED', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED')),
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  created_count INTEGER NOT NULL DEFAULT 0 CHECK (created_count >= 0),
  skipped_count INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  error_report JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS bulk_import_jobs_org_created_idx
  ON bulk_import_jobs (organization_id, created_at DESC);
