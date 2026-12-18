-- Phase 9: procurement requests, independent approvals, receipts and supplier payable tracking.
CREATE TABLE IF NOT EXISTS purchase_sequences (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
  current_value BIGINT NOT NULL DEFAULT 0 CHECK (current_value >= 0)
);

CREATE TABLE IF NOT EXISTS purchase_suppliers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  tax_id TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT purchase_suppliers_org_name_uq UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS purchase_suppliers_org_status_idx
  ON purchase_suppliers (organization_id, status, name);

CREATE TABLE IF NOT EXISTS purchase_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  request_number TEXT NOT NULL,
  requester_user_id TEXT NOT NULL REFERENCES users(id),
  supplier_id TEXT NOT NULL REFERENCES purchase_suppliers(id),
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
  submitted_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  decided_by_user_id TEXT REFERENCES users(id),
  decision_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT purchase_requests_org_number_uq UNIQUE (organization_id, request_number)
);
CREATE INDEX IF NOT EXISTS purchase_requests_org_status_created_idx
  ON purchase_requests (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS purchase_requests_org_requester_idx
  ON purchase_requests (organization_id, requester_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_request_lines (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  request_id TEXT NOT NULL REFERENCES purchase_requests(id),
  item_id TEXT NOT NULL REFERENCES inventory_items(id),
  description TEXT NOT NULL,
  quantity_requested INTEGER NOT NULL CHECK (quantity_requested > 0),
  quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0 AND quantity_received <= quantity_requested),
  unit TEXT NOT NULL,
  unit_cost NUMERIC(12, 2) NOT NULL CHECK (unit_cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS purchase_request_lines_org_request_idx
  ON purchase_request_lines (organization_id, request_id);

CREATE TABLE IF NOT EXISTS purchase_approvals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  request_id TEXT NOT NULL REFERENCES purchase_requests(id),
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS purchase_approvals_org_request_idx
  ON purchase_approvals (organization_id, request_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_receipts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  request_id TEXT NOT NULL REFERENCES purchase_requests(id),
  received_by_user_id TEXT NOT NULL REFERENCES users(id),
  delivery_reference TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS purchase_receipts_org_request_idx
  ON purchase_receipts (organization_id, request_id, received_at DESC);

CREATE TABLE IF NOT EXISTS purchase_receipt_lines (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  receipt_id TEXT NOT NULL REFERENCES purchase_receipts(id),
  request_line_id TEXT NOT NULL REFERENCES purchase_request_lines(id),
  quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS purchase_receipt_lines_org_receipt_idx
  ON purchase_receipt_lines (organization_id, receipt_id);

CREATE TABLE IF NOT EXISTS purchase_finance_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  request_id TEXT NOT NULL REFERENCES purchase_requests(id),
  supplier_id TEXT NOT NULL REFERENCES purchase_suppliers(id),
  invoice_number TEXT NOT NULL,
  invoice_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0 AND amount_paid <= amount),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIALLY_PAID', 'PAID')),
  recorded_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT purchase_finance_entries_org_invoice_uq UNIQUE (organization_id, supplier_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS purchase_finance_entries_org_status_idx
  ON purchase_finance_entries (organization_id, status, invoice_date DESC);

CREATE TABLE IF NOT EXISTS purchase_payment_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  finance_entry_id TEXT NOT NULL REFERENCES purchase_finance_entries(id),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_reference TEXT NOT NULL,
  paid_by_user_id TEXT NOT NULL REFERENCES users(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS purchase_payment_events_org_entry_idx
  ON purchase_payment_events (organization_id, finance_entry_id, paid_at DESC);
