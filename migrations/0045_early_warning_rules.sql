-- Configurable, explainable early-warning rules. No rule is active until the school enables it.
CREATE TABLE IF NOT EXISTS student_risk_rules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  indicator TEXT NOT NULL CHECK (indicator IN ('ABSENCES', 'TARDINESS', 'GRADE_DECLINE', 'MISSED_ASSIGNMENTS')),
  threshold DOUBLE PRECISION NOT NULL CHECK (threshold > 0),
  window_days INTEGER NOT NULL CHECK (window_days BETWEEN 1 AND 365),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id TEXT REFERENCES users(id),
  updated_by_user_id TEXT REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT student_risk_rules_org_indicator_uq UNIQUE (organization_id, indicator)
);

CREATE INDEX IF NOT EXISTS student_risk_rules_org_enabled_idx
  ON student_risk_rules (organization_id, enabled);
