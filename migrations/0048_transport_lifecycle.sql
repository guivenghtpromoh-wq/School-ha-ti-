-- Phase 5 N01: explicit route lifecycle and tenant-scoped vehicle plate uniqueness.
ALTER TABLE transport_routes
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM transport_vehicles
    GROUP BY organization_id, UPPER(TRIM(plate_number))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate transport vehicle plate numbers exist within an organization; resolve duplicates before applying migration 0048.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS transport_vehicles_org_plate_uq
  ON transport_vehicles (organization_id, UPPER(TRIM(plate_number)));

CREATE INDEX IF NOT EXISTS transport_routes_org_status_idx
  ON transport_routes (organization_id, status);

CREATE INDEX IF NOT EXISTS transport_assignments_org_status_route_idx
  ON transport_assignments (organization_id, status, route_id);
