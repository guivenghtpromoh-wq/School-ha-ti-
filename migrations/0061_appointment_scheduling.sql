-- Phase 9: appointment availability, requests and immutable event history.
-- Timestamps are timestamptz so clients can submit ISO-8601 instants with offsets.
CREATE TABLE IF NOT EXISTS appointment_slots (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  staff_user_id text NOT NULL REFERENCES users(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'BOOKED', 'CLOSED')),
  created_by_user_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT appointment_slots_interval_check CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS appointment_slots_org_staff_start_idx
  ON appointment_slots (organization_id, staff_user_id, starts_at);

CREATE TABLE IF NOT EXISTS appointments (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  slot_id text NOT NULL REFERENCES appointment_slots(id),
  proposed_slot_id text REFERENCES appointment_slots(id),
  requester_user_id text NOT NULL REFERENCES users(id),
  student_id text REFERENCES students(id),
  subject text NOT NULL,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'CONFIRMED', 'DECLINED', 'PROPOSED', 'CANCELLED', 'COMPLETED')),
  response_note text NOT NULL DEFAULT '',
  responded_by_user_id text REFERENCES users(id),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointments_org_requester_created_idx
  ON appointments (organization_id, requester_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS appointments_org_status_created_idx
  ON appointments (organization_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS appointment_events (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id),
  appointment_id text NOT NULL REFERENCES appointments(id),
  event_type text NOT NULL
    CHECK (event_type IN ('REQUESTED', 'CONFIRMED', 'DECLINED', 'ALTERNATIVE_PROPOSED', 'ALTERNATIVE_ACCEPTED', 'CANCELLED', 'COMPLETED')),
  actor_user_id text NOT NULL REFERENCES users(id),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointment_events_org_appointment_created_idx
  ON appointment_events (organization_id, appointment_id, created_at);
