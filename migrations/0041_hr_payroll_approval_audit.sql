-- Payroll maker-checker metadata. Existing payroll remains DRAFT and requires explicit review.
ALTER TABLE hr_payroll
  ADD COLUMN IF NOT EXISTS created_by_user_id TEXT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS approved_by_user_id TEXT REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP;

-- Historical rows are intentionally left without fabricated authors or approval metadata.
