-- Preserve the identity of the person who records a payroll payment.
-- Historical payments remain unattributed rather than receiving fabricated actors.
ALTER TABLE hr_payroll
  ADD COLUMN IF NOT EXISTS paid_by_user_id TEXT REFERENCES users(id);
