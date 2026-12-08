CREATE TABLE IF NOT EXISTS school_feature_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  feature_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  payload_json TEXT NOT NULL DEFAULT '{}',
  start_date TEXT,
  end_date TEXT,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS school_feature_records_org_feature_idx
  ON school_feature_records (organization_id, feature_key, created_at DESC);
CREATE INDEX IF NOT EXISTS school_feature_records_org_status_idx
  ON school_feature_records (organization_id, status);
