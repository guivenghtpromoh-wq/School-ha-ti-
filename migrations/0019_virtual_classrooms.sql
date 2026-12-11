-- Planned virtual classroom sessions and per-user attendance.
-- This migration is versioned and is not executed against production by this change.

CREATE TABLE IF NOT EXISTS virtual_class_sessions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  course_id TEXT NOT NULL REFERENCES courses(id),
  class_id TEXT NOT NULL REFERENCES classes(id),
  teacher_id TEXT NOT NULL REFERENCES teachers(id),
  lesson_id TEXT REFERENCES lessons(id),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  scheduled_at TIMESTAMP NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  meeting_url TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'SCHEDULED',
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_virtual_class_duration CHECK (duration_minutes BETWEEN 10 AND 240),
  CONSTRAINT ck_virtual_class_status CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'))
);

CREATE INDEX IF NOT EXISTS idx_virtual_class_sessions_org_course
  ON virtual_class_sessions (organization_id, course_id, scheduled_at);

CREATE TABLE IF NOT EXISTS virtual_class_attendance (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES virtual_class_sessions(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'INVITED',
  joined_at TIMESTAMP,
  left_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_virtual_class_attendance_session_user UNIQUE (session_id, user_id),
  CONSTRAINT ck_virtual_class_attendance_status CHECK (status IN ('INVITED', 'PRESENT', 'LEFT', 'ABSENT'))
);

CREATE INDEX IF NOT EXISTS idx_virtual_class_attendance_session
  ON virtual_class_attendance (session_id, status);
