-- Cash balances must never mix different currencies.
ALTER TABLE cash_registers
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'HTG';

UPDATE cash_registers cr
SET currency = COALESCE(NULLIF(org.currency, ''), 'HTG')
FROM organizations org
WHERE org.id = cr.organization_id
  AND (cr.currency IS NULL OR cr.currency = 'HTG');
