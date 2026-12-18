-- Phase 9: persistent, explainable early-warning cases and intervention history.
-- Detection is explicit; reading alerts never creates or mutates cases.
CREATE TABLE IF NOT EXISTS student_risk_alert_cases (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  indicator TEXT NOT NULL CHECK (indicator IN ('ABSENCES', 'TARDINESS', 'GRADE_DECLINE', 'MISSED_ASSIGNMENTS')),
  observed_value DOUBLE PRECISION NOT NULL CHECK (observed_value >= 0),
  threshold DOUBLE PRECISION NOT NULL CHECK (threshold > 0),
  window_days INTEGER NOT NULL CHECK (window_days BETWEEN 1 AND 365),
  explanation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED')),
  assigned_to_user_id TEXT REFERENCES users(id),
  first_detected_at TIMESTAMP NOT NULL DEFAULT NOW(),
  last_detected_at TIMESTAMP NOT NULL DEFAULT NOW(),
  occurrence_count INTEGER NOT NULL DEFAULT 1 CHECK (occurrence_count >= 1),
  resolved_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_risk_alert_cases_org_status_idx
  ON student_risk_alert_cases (organization_id, status, last_detected_at DESC);
CREATE INDEX IF NOT EXISTS student_risk_alert_cases_org_student_idx
  ON student_risk_alert_cases (organization_id, student_id, last_detected_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS student_risk_alert_cases_active_dedupe_uq
  ON student_risk_alert_cases (organization_id, student_id, indicator)
  WHERE status IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS');

CREATE TABLE IF NOT EXISTS student_risk_alert_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  case_id TEXT NOT NULL REFERENCES student_risk_alert_cases(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('DETECTED', 'ASSIGNED', 'STATUS_CHANGED', 'NOTE_ADDED')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  previous_value TEXT,
  new_value TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_risk_alert_events_org_case_idx
  ON student_risk_alert_events (organization_id, case_id, created_at DESC);
