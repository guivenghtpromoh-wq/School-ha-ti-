-- Scope fee installment plans to a class within an academic year.
ALTER TABLE fee_installments ADD COLUMN class_id TEXT REFERENCES classes(id);
--> statement-breakpoint
-- Existing school-wide plans remain legacy records; new plans must be class-specific.
ALTER TABLE fee_installments DROP CONSTRAINT IF EXISTS fee_installments_org_year_number_unique;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fee_installments_org_year_class_number_uq
  ON fee_installments (organization_id, academic_year_id, class_id, installment_number)
  WHERE class_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fee_installments_org_year_class_idx
  ON fee_installments (organization_id, academic_year_id, class_id, is_active);
