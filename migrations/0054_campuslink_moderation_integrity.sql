-- N09 — intégrité du cycle de modération CampusLink.
-- Les signalements, décisions et recours restent dans le système CampusLink existant.

DO $$
BEGIN
  ALTER TABLE cl_reports
    ADD CONSTRAINT cl_reports_status_valid
    CHECK (status IN ('RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED', 'RESOLVED', 'REJECTED', 'APPEALED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE cl_reports
    ADD CONSTRAINT cl_reports_priority_valid
    CHECK (priority BETWEEN 0 AND 3);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE cl_appeals
    ADD CONSTRAINT cl_appeals_status_valid
    CHECK (status IN ('PENDING', 'UPHELD', 'OVERTURNED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE cl_moderators
    ADD CONSTRAINT cl_moderators_scope_valid
    CHECK (scope IN ('GLOBAL', 'ORGANIZATION'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_cl_reports_org_status_priority
  ON cl_reports (organization_id, status, priority DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_cl_moderation_actions_actor_created
  ON cl_moderation_actions (actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cl_appeals_status_created
  ON cl_appeals (status, created_at ASC);
