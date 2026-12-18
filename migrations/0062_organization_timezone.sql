-- Phase 9: store each school's display/scheduling timezone explicitly.
ALTER TABLE organizations
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Port-au-Prince';
