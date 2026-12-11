-- Boarding management: rooms, beds and student assignments.
-- IF NOT EXISTS keeps this migration safe when CI has regenerated the baseline schema.

CREATE TABLE IF NOT EXISTS boarding_rooms (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  building TEXT DEFAULT '',
  floor TEXT DEFAULT '',
  capacity INTEGER NOT NULL DEFAULT 1,
  gender_policy TEXT NOT NULL DEFAULT 'MIXED',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_boarding_room_code UNIQUE (organization_id, code)
);

CREATE TABLE IF NOT EXISTS boarding_assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  room_id TEXT NOT NULL REFERENCES boarding_rooms(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  bed_label TEXT DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT DEFAULT '',
  assigned_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE boarding_rooms
  ADD CONSTRAINT ck_boarding_room_capacity CHECK (capacity > 0);
ALTER TABLE boarding_rooms
  ADD CONSTRAINT ck_boarding_room_gender_policy CHECK (gender_policy IN ('MIXED', 'BOYS', 'GIRLS'));
ALTER TABLE boarding_rooms
  ADD CONSTRAINT ck_boarding_room_status CHECK (status IN ('ACTIVE', 'INACTIVE'));
ALTER TABLE boarding_assignments
  ADD CONSTRAINT ck_boarding_assignment_status CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_boarding_student_active
  ON boarding_assignments (organization_id, student_id)
  WHERE status = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS uq_boarding_room_bed_active
  ON boarding_assignments (organization_id, room_id, bed_label)
  WHERE status = 'ACTIVE' AND bed_label <> '';

CREATE INDEX IF NOT EXISTS ix_boarding_assignments_org_status
  ON boarding_assignments (organization_id, status);

CREATE INDEX IF NOT EXISTS ix_boarding_assignments_org_room
  ON boarding_assignments (organization_id, room_id);
