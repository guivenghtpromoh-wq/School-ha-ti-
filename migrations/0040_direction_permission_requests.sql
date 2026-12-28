ALTER TABLE "personnel_permissions"
  ADD COLUMN "approved_by_user_id" text,
  ADD COLUMN "grant_reason" text NOT NULL DEFAULT '',
  ADD COLUMN "expires_at" timestamp,
  ADD COLUMN "revoked_by_user_id" text,
  ADD COLUMN "revoked_at" timestamp;

CREATE INDEX "personnel_permissions_active_lookup_idx"
  ON "personnel_permissions" ("organization_id", "personnel_id", "permission", "expires_at", "revoked_at");

CREATE TABLE "personnel_permission_requests" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL REFERENCES "organizations"("id"),
  "personnel_id" text NOT NULL REFERENCES "personnel"("id"),
  "permission" text NOT NULL,
  "requested_by_user_id" text NOT NULL REFERENCES "users"("id"),
  "reason" text NOT NULL,
  "status" text NOT NULL DEFAULT 'PENDING',
  "decided_by_user_id" text REFERENCES "users"("id"),
  "decision_reason" text NOT NULL DEFAULT '',
  "requested_at" timestamp NOT NULL DEFAULT now(),
  "decided_at" timestamp,
  "grant_id" text REFERENCES "personnel_permissions"("id"),
  "expires_at" timestamp,
  "revoked_by_user_id" text REFERENCES "users"("id"),
  "revoked_at" timestamp,
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "personnel_permission_requests_status_check"
    CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED'))
);

CREATE INDEX "personnel_permission_requests_tenant_status_idx"
  ON "personnel_permission_requests" ("organization_id", "status", "requested_at");
CREATE INDEX "personnel_permission_requests_personnel_idx"
  ON "personnel_permission_requests" ("organization_id", "personnel_id", "requested_at");
CREATE UNIQUE INDEX "personnel_permission_requests_pending_uq"
  ON "personnel_permission_requests" ("organization_id", "personnel_id", "permission")
  WHERE "status" = 'PENDING';
