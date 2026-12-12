ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'HTG';

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'HTG';

CREATE TABLE IF NOT EXISTS fee_installments (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  academic_year_id text NOT NULL REFERENCES academic_years(id),
  name text NOT NULL,
  installment_number integer NOT NULL CHECK (installment_number BETWEEN 1 AND 30),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'HTG')),
  due_date text NOT NULL,
  is_required_for_report_card boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL REFERENCES users(id),
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT fee_installments_org_year_number_unique
    UNIQUE (organization_id, academic_year_id, installment_number)
);

CREATE TABLE IF NOT EXISTS student_fee_installments (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  student_id text NOT NULL REFERENCES students(id),
  fee_installment_id text NOT NULL REFERENCES fee_installments(id),
  invoice_id text NOT NULL REFERENCES invoices(id),
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT student_fee_installments_student_installment_unique
    UNIQUE (student_id, fee_installment_id),
  CONSTRAINT student_fee_installments_invoice_unique
    UNIQUE (invoice_id)
);

CREATE INDEX IF NOT EXISTS fee_installments_org_year_active_idx
  ON fee_installments (organization_id, academic_year_id, is_active);

CREATE INDEX IF NOT EXISTS student_fee_installments_org_student_idx
  ON student_fee_installments (organization_id, student_id);

CREATE INDEX IF NOT EXISTS student_fee_installments_fee_idx
  ON student_fee_installments (fee_installment_id);
