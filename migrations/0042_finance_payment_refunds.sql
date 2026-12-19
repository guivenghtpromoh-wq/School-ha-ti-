-- Cash refunds are immutable compensating transactions. Original payments and receipts are retained.
CREATE TABLE IF NOT EXISTS payment_refunds (
  id TEXT PRIMARY KEY,
  refund_number TEXT NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  payment_id TEXT NOT NULL REFERENCES payments(id),
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  cash_session_id TEXT NOT NULL REFERENCES cash_sessions(id),
  cashier_id TEXT NOT NULL REFERENCES users(id),
  original_journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id),
  reversal_journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id),
  amount NUMERIC(12,2) NOT NULL CONSTRAINT payment_refunds_amount_positive_check CHECK (amount > 0),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CONSTRAINT payment_refunds_reason_nonempty_check CHECK (length(trim(reason)) > 0),
  idempotency_key TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_refunds_org_number_unique
  ON payment_refunds (organization_id, refund_number);

CREATE UNIQUE INDEX IF NOT EXISTS payment_refunds_org_idempotency_unique
  ON payment_refunds (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS payment_refunds_payment_created_idx
  ON payment_refunds (organization_id, payment_id, created_at);
