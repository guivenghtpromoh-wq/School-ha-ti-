ALTER TABLE messaging_reports ADD COLUMN IF NOT EXISTS appeal_details TEXT NOT NULL DEFAULT '';
ALTER TABLE messaging_reports ADD COLUMN IF NOT EXISTS appealed_at TIMESTAMP;
CREATE INDEX IF NOT EXISTS messaging_reports_org_appeal_idx ON messaging_reports(organization_id, appealed_at DESC) WHERE appealed_at IS NOT NULL;
