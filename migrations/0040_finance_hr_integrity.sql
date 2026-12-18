-- Finance/RH integrity: one open cash session per register and one payroll row per employee/period.
-- Fail closed on legacy duplicates; reconcile manually instead of deleting financial or payroll records.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM cash_sessions
    WHERE status = 'OPEN'
    GROUP BY cash_register_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Finance integrity migration blocked: multiple open cash sessions exist for a cash register. Reconcile sessions before retrying.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM hr_payroll
    GROUP BY organization_id, employee_id, period
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'HR integrity migration blocked: duplicate payroll rows exist for an employee and period. Reconcile payroll before retrying.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS cash_sessions_one_open_per_register_uq
  ON cash_sessions (cash_register_id)
  WHERE status = 'OPEN';

CREATE UNIQUE INDEX IF NOT EXISTS hr_payroll_org_employee_period_uq
  ON hr_payroll (organization_id, employee_id, period);
