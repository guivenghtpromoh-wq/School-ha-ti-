-- N03: configurable competency frameworks, mastery levels, evaluations and evidence.
CREATE TABLE IF NOT EXISTS competency_frameworks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  academic_year_id TEXT REFERENCES academic_years(id),
  subject_id TEXT REFERENCES subjects(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competency_frameworks_org_status_idx
  ON competency_frameworks (organization_id, status);

CREATE TABLE IF NOT EXISTS competency_domains (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  framework_id TEXT NOT NULL REFERENCES competency_frameworks(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competency_domains_org_framework_idx
  ON competency_domains (organization_id, framework_id, order_index);

CREATE TABLE IF NOT EXISTS competencies (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  domain_id TEXT NOT NULL REFERENCES competency_domains(id),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  course_id TEXT REFERENCES courses(id),
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competencies_org_domain_idx
  ON competencies (organization_id, domain_id, order_index);
CREATE UNIQUE INDEX IF NOT EXISTS competencies_org_code_uq
  ON competencies (organization_id, code);

CREATE TABLE IF NOT EXISTS competency_mastery_levels (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  framework_id TEXT NOT NULL REFERENCES competency_frameworks(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  rank INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT competency_mastery_levels_framework_code_uq UNIQUE (framework_id, code),
  CONSTRAINT competency_mastery_levels_framework_rank_uq UNIQUE (framework_id, rank)
);

CREATE TABLE IF NOT EXISTS competency_evaluations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  framework_id TEXT NOT NULL REFERENCES competency_frameworks(id),
  competency_id TEXT NOT NULL REFERENCES competencies(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  term_id TEXT NOT NULL REFERENCES terms(id),
  course_id TEXT REFERENCES courses(id),
  assessment_id TEXT REFERENCES assessments(id),
  mastery_level_id TEXT NOT NULL REFERENCES competency_mastery_levels(id),
  evaluator_user_id TEXT NOT NULL REFERENCES users(id),
  evaluated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competency_evaluations_org_student_period_idx
  ON competency_evaluations (organization_id, student_id, term_id, evaluated_at DESC);
CREATE INDEX IF NOT EXISTS competency_evaluations_org_competency_idx
  ON competency_evaluations (organization_id, competency_id, evaluated_at DESC);

CREATE TABLE IF NOT EXISTS competency_evidence (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  evaluation_id TEXT NOT NULL REFERENCES competency_evaluations(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL CHECK (source_type IN ('COURSE', 'ASSESSMENT', 'OBSERVATION', 'DOCUMENT')),
  source_id TEXT,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competency_evidence_org_evaluation_idx
  ON competency_evidence (organization_id, evaluation_id, created_at);
