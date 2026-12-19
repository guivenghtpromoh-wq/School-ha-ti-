-- Phase 9: post supplier invoices and cash payments to the double-entry ledger.
ALTER TABLE purchase_finance_entries
  ADD COLUMN IF NOT EXISTS journal_entry_id TEXT REFERENCES journal_entries(id);

CREATE UNIQUE INDEX IF NOT EXISTS purchase_finance_entries_journal_entry_uq
  ON purchase_finance_entries (journal_entry_id)
  WHERE journal_entry_id IS NOT NULL;

ALTER TABLE purchase_payment_events
  ADD COLUMN IF NOT EXISTS cash_session_id TEXT REFERENCES cash_sessions(id),
  ADD COLUMN IF NOT EXISTS journal_entry_id TEXT REFERENCES journal_entries(id);

CREATE UNIQUE INDEX IF NOT EXISTS purchase_payment_events_journal_entry_uq
  ON purchase_payment_events (journal_entry_id)
  WHERE journal_entry_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS purchase_payment_events_org_reference_uq
  ON purchase_payment_events (organization_id, payment_reference);
