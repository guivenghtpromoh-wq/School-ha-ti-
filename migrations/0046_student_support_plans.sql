-- N02: Individual student support plans, goals, actions and human reviews.
-- No automatic assignment, deadlines or intervention policy is introduced.
CREATE TABLE IF NOT EXISTS student_support_plans (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  title TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'CLOSED')),
  responsible_user_id TEXT NOT NULL REFERENCES users(id),
  start_date TEXT,
  target_date TEXT,
  closed_at TIMESTAMP,
  closed_by_user_id TEXT REFERENCES users(id),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_support_plans_org_student_idx
  ON student_support_plans (organization_id, student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS student_support_plans_org_status_idx
  ON student_support_plans (organization_id, status);

CREATE TABLE IF NOT EXISTS student_support_goals (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  plan_id TEXT NOT NULL REFERENCES student_support_plans(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  success_criteria TEXT NOT NULL DEFAULT '',
  target_date TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'ACHIEVED', 'CANCELLED')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_support_goals_org_plan_idx
  ON student_support_goals (organization_id, plan_id);

CREATE TABLE IF NOT EXISTS student_support_actions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  plan_id TEXT NOT NULL REFERENCES student_support_plans(id),
  goal_id TEXT REFERENCES student_support_goals(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  responsible_user_id TEXT NOT NULL REFERENCES users(id),
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED')),
  completed_at TIMESTAMP,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_support_actions_org_plan_idx
  ON student_support_actions (organization_id, plan_id);
CREATE INDEX IF NOT EXISTS student_support_actions_org_assignee_idx
  ON student_support_actions (organization_id, responsible_user_id, status);

CREATE TABLE IF NOT EXISTS student_support_reviews (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  plan_id TEXT NOT NULL REFERENCES student_support_plans(id),
  reviewed_by_user_id TEXT NOT NULL REFERENCES users(id),
  progress_summary TEXT NOT NULL,
  next_steps TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS student_support_reviews_org_plan_idx
  ON student_support_reviews (organization_id, plan_id, reviewed_at DESC);
