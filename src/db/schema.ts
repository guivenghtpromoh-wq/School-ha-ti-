import { pgTable, text, integer, timestamp, boolean, doublePrecision, numeric, jsonb, unique, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// 1. ORGANIZATIONS (Multi-tenant Root)
export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  address: text('address').default(''),
  phone: text('phone').default(''),
  email: text('email').default(''),
  currency: text('currency').default('HTG').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. CAMPUSES
export const campuses = pgTable('campuses', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  address: text('address').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. ACADEMIC YEARS
export const academicYears = pgTable('academic_years', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(), // e.g. "2026-2027"
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: boolean('is_current').default(false).notNull(),
  status: text('status').default('ACTIVE').notNull(),
});

// 4. TERMS / PÉRIODES
export const terms = pgTable('terms', {
  id: text('id').primaryKey(),
  academicYearId: text('academic_year_id').references(() => academicYears.id).notNull(),
  name: text('name').notNull(), // "1er Trimestre", "2ème Trimestre", etc.
  termNumber: integer('term_number').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
});

// 5. USERS (Authentication & Profile Identity)
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id), // Nullable for Platform Admin
  institutionalId: text('institutional_id'), // Nullable for Platform Admin; Mandatory & Unique per tenant for school users
  email: text('email').notNull(),
  firebaseUid: text('firebase_uid').unique(), // Firebase Authentication UID; PostgreSQL remains authorization source
  passwordHash: text('password_hash').notNull(),
  role: text('role'), // Nullable for Platform Admin; 'DIRECTION' | 'PROFESSEUR' | 'ELEVE' | 'PARENT' for school users
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  birthDate: text('birth_date').default(''),
  gender: text('gender').default(''),
  address: text('address').default(''),
  city: text('city').default(''),
  country: text('country').default(''),
  emergencyContact: text('emergency_contact').default(''),
  avatarUrl: text('avatar_url').default(''),
  bio: text('bio').default(''),
  publicKeyE2ee: text('public_key_e2ee').default(''), // ECDH public key JWK string for E2EE
  keyVersion: integer('key_version').default(1).notNull(),
  keyFingerprint: text('key_fingerprint').default(''),
  keyUpdatedAt: timestamp('key_updated_at'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. SESSIONS (Server-authoritative session tracking, rotation & revocation)
export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id), // Nullable for Platform Admin
  userId: text('user_id').references(() => users.id).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scope: text('scope').default('SCHOOL').notNull(), // 'SCHOOL' | 'PLATFORM'
  platformIdentityId: text('platform_identity_id'),
  userAgent: text('user_agent').default(''),
  ipAddress: text('ip_address').default(''),
  expiresAt: timestamp('expires_at').notNull(),
  isRevoked: boolean('is_revoked').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. PASSWORD RESETS (Secure hashed tokens with expiration and attempt limits)
export const passwordResets = pgTable('password_resets', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  isUsed: boolean('is_used').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. ACTIVATION CODES (for secure institutional onboarding - hash-only, no plaintext code)
export const activationCodes = pgTable('activation_codes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  codeHash: text('code_hash').notNull().unique(),
  codeMasked: text('code_masked').notNull(),
  role: text('role').notNull(), // 'PROFESSEUR' | 'ELEVE' | 'PARENT'
  targetIdentifier: text('target_identifier').notNull(), // Matricule or guardian ID
  targetName: text('target_name').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  isRevoked: boolean('is_revoked').default(false).notNull(),
  isUsed: boolean('is_used').default(false).notNull(),
  usedByUserId: text('used_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. CLASSES
export const classes = pgTable('classes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(), // e.g. "Terminale S1", "9ème AF"
  level: text('level').notNull(), // e.g. "Fondamental", "Secondaire"
  section: text('section').default('A'),
  room: text('room').default(''),
  capacity: integer('capacity').default(40).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. SUBJECTS (Matières)
export const subjects = pgTable('subjects', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  coefficient: integer('coefficient').default(1).notNull(),
  color: text('color').default('#0B3D2E'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

 
// Matières configurées individuellement pour chaque classe.
export const classSubjects = pgTable('class_subjects', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  maxScore: doublePrecision('max_score').default(100).notNull(),
  coefficient: integer('coefficient').default(1).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('class_subjects_org_class_subject_uq').on(table.organizationId, table.classId, table.subjectId),
  check('class_subjects_max_score_positive', sql`${table.maxScore} > 0`),
  check('class_subjects_coefficient_positive', sql`${table.coefficient} > 0`),
]);

// 11. TEACHERS
export const teachers = pgTable('teachers', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id),
  personnelId: text('personnel_id'),
  matricule: text('matricule').notNull(),
  specialty: text('specialty').default(''),
  hireDate: text('hire_date').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. TEACHER SUBJECTS & CLASSES
export const teacherAssignments = pgTable('teacher_assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. STUDENTS
export const students = pgTable('students', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id),
  matricule: text('matricule').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  gender: text('gender').notNull(), // 'M' | 'F' | 'N' (non renseigné)
  birthDate: text('birth_date').notNull(),
  classId: text('class_id').references(() => classes.id),
  status: text('status').default('ENROLLED').notNull(), // 'ENROLLED' | 'SUSPENDED' | 'TRANSFERRED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('students_org_matricule_uq').on(table.organizationId, table.matricule),
  check('students_lifecycle_status_check', sql`${table.status} IN ('ENROLLED','ACTIVE','SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED','WITHDRAWN')`),
]);

// 14. GUARDIANS (Parents/Tuteurs)
export const guardians = pgTable('guardians', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  relationship: text('relationship').default('Parent'), // 'Père' | 'Mère' | 'Tuteur'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. STUDENT-GUARDIAN LINK
export const studentGuardians = pgTable('student_guardians', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  guardianId: text('guardian_id').references(() => guardians.id).notNull(),
  isPrimary: boolean('is_primary').default(false).notNull(),
  isFinancial: boolean('is_financial').default(true).notNull(),
  emergencyContact: boolean('emergency_contact').default(false).notNull(),
  relationship: text('relationship').default('Parent').notNull(),
}, (table) => [
  uniqueIndex('student_guardians_org_student_guardian_uq').on(table.organizationId, table.studentId, table.guardianId),
  uniqueIndex('student_guardians_one_primary_per_student_uq').on(table.organizationId, table.studentId).where(sql`${table.isPrimary} = true`),
]);

// Historical annual enrollment. Existing student rows are not backfilled with invented dates.
export const studentEnrollments = pgTable('student_enrollments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  academicYearId: text('academic_year_id').references(() => academicYears.id).notNull(),
  classId: text('class_id').references(() => classes.id),
  status: text('status').default('ACTIVE').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').default('').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('student_enrollments_org_student_year_uq').on(table.organizationId, table.studentId, table.academicYearId),
  index('student_enrollments_org_year_class_idx').on(table.organizationId, table.academicYearId, table.classId),
  check('student_enrollments_status_check', sql`${table.status} IN ('ACTIVE', 'COMPLETED', 'WITHDRAWN')`),
]);

// Append-only record of every class assignment change.
export const studentClassHistory = pgTable('student_class_history', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  academicYearId: text('academic_year_id').references(() => academicYears.id).notNull(),
  fromClassId: text('from_class_id').references(() => classes.id),
  toClassId: text('to_class_id').references(() => classes.id),
  effectiveDate: text('effective_date').notNull(),
  reason: text('reason').notNull(),
  changedByUserId: text('changed_by_user_id').references(() => users.id).notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
}, (table) => [
  index('student_class_history_org_student_date_idx').on(table.organizationId, table.studentId, table.effectiveDate),
]);

// Immutable administrative history for the student lifecycle.
export const studentLifecycleEvents = pgTable('student_lifecycle_events', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status').notNull(),
  toStatus: text('to_status').notNull(),
  reason: text('reason').notNull(),
  effectiveDate: text('effective_date').notNull(),
  actorUserId: text('actor_user_id').references(() => users.id).notNull(),
  metadata: jsonb('metadata').default(sql`'{}'::jsonb`).notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
}, (table) => [
  index('student_lifecycle_events_org_student_date_idx').on(table.organizationId, table.studentId, table.effectiveDate.desc(), table.recordedAt.desc()),
  check('student_lifecycle_events_event_type_check', sql`${table.eventType} IN ('STATUS_CHANGED','SUSPENDED','REACTIVATED','TRANSFERRED','GRADUATED','ARCHIVED','REENROLLED')`),
]);
// 16. TIMETABLE (Emploi du temps)
export const timetables = pgTable('timetables', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 1=Lundi, 2=Mardi, ..., 6=Samedi
  startTime: text('start_time').notNull(), // "08:00"
  endTime: text('end_time').notNull(),     // "09:30"
  room: text('room').default(''),
});

// 17. ATTENDANCE SESSIONS & RECORDS
export const attendanceSessions = pgTable('attendance_sessions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id),
  timetableId: text('timetable_id').references(() => timetables.id),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  date: text('date').notNull(), // "YYYY-MM-DD"
  status: text('status').default('COMPLETED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('attendance_sessions_org_class_date_subject_uq').on(
    table.organizationId, table.classId, table.date, sql`COALESCE(${table.subjectId}, '')`, sql`COALESCE(${table.timetableId}, '')`
  ),
]);

export const attendanceRecords = pgTable('attendance_records', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => attendanceSessions.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  status: text('status').notNull(), // 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'
  note: text('note').default(''),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('attendance_records_session_student_uq').on(table.sessionId, table.studentId),
]);

// 18. ASSESSMENTS & GRADES
export const assessments = pgTable('assessments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  termId: text('term_id').references(() => terms.id).notNull(),
  title: text('title').notNull(),
  maxScore: doublePrecision('max_score').default(100).notNull(),
  weight: doublePrecision('weight').default(1).notNull(),
  date: text('date').notNull(),
  status: text('status').default('DRAFT').notNull(), // 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED' | 'LOCKED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const grades = pgTable('grades', {
  id: text('id').primaryKey(),
  assessmentId: text('assessment_id').references(() => assessments.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  score: doublePrecision('score').notNull(),
  comment: text('comment').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('grades_assessment_student_uq').on(table.assessmentId, table.studentId),
]);

export const gradeHistory = pgTable('grade_history', {
  id: text('id').primaryKey(),
  gradeId: text('grade_id').references(() => grades.id).notNull(),
  previousScore: doublePrecision('previous_score').notNull(),
  newScore: doublePrecision('new_score').notNull(),
  reason: text('reason').notNull(),
  changedByUserId: text('changed_by_user_id').references(() => users.id).notNull(),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

// 19. REPORT CARDS (Bulletins)
export const reportCards = pgTable('report_cards', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  termId: text('term_id').references(() => terms.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  average: doublePrecision('average').notNull(),
  totalAbsences: integer('total_absences').default(0).notNull(),
  rank: integer('rank').default(1).notNull(),
  classSize: integer('class_size').default(1).notNull(),
  mention: text('mention').default(''),
  status: text('status').default('GENERATED').notNull(), // 'GENERATED' | 'PUBLISHED'
  generatedAt: timestamp('generated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('report_cards_org_student_term_uq').on(table.organizationId, table.studentId, table.termId),
]);

// 20. ADMISSIONS
export const admissions = pgTable('admissions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  candidateFirstName: text('candidate_first_name').notNull(),
  candidateLastName: text('candidate_last_name').notNull(),
  birthDate: text('birth_date').notNull(),
  gender: text('gender').notNull(),
  targetClassId: text('target_class_id').references(() => classes.id),
  parentName: text('parent_name').notNull(),
  parentEmail: text('parent_email').notNull(),
  parentPhone: text('parent_phone').notNull(),
  status: text('status').default('PENDING').notNull(), // PENDING | UNDER_REVIEW | NEEDS_INFORMATION | ACCEPTED | REJECTED | WITHDRAWN | ENROLLED (legacy only; conversion endpoint owns new enrollment)
  notes: text('notes').default(''),
  trackingCodeHash: text('tracking_code_hash'),
  convertedStudentId: text('converted_student_id').references(() => students.id),
  decisionReason: text('decision_reason').default('').notNull(),
  reviewedByUserId: text('reviewed_by_user_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('admissions_tracking_code_hash_uq').on(table.trackingCodeHash).where(sql`${table.trackingCodeHash} IS NOT NULL`),
  uniqueIndex('admissions_converted_student_id_uq').on(table.convertedStudentId).where(sql`${table.convertedStudentId} IS NOT NULL`),
]);

export const admissionDocuments = pgTable('admission_documents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  admissionId: text('admission_id').references(() => admissions.id).notNull(),
  category: text('category').notNull(),
  fileName: text('file_name').notNull(),
  contentType: text('content_type').notNull(),
  fileSize: integer('file_size').notNull(),
  storageKey: text('storage_key').notNull(),
  storageType: text('storage_type').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('admission_documents_org_admission_created_idx').on(table.organizationId, table.admissionId, table.createdAt),
  check('admission_documents_file_size_check', sql`${table.fileSize} > 0 AND ${table.fileSize} <= 2097152`),
]);

// 21. ASSIGNMENTS (Devoirs)
export const assignments = pgTable('assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').default('PUBLISHED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignmentSubmissions = pgTable('assignment_submissions', {
  id: text('id').primaryKey(),
  assignmentId: text('assignment_id').references(() => assignments.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  content: text('content').default(''),
  attachmentUrl: text('attachment_url').default(''),
  score: doublePrecision('score'),
  feedback: text('feedback').default(''),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

// 22. COURSES & LMS
export const courses = pgTable('courses', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  subjectId: text('subject_id').references(() => subjects.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  title: text('title').notNull(),
  description: text('description').default(''),
  coverUrl: text('cover_url').default(''),
  status: text('status').default('PUBLISHED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lessons = pgTable('lessons', {
  id: text('id').primaryKey(),
  courseId: text('course_id').references(() => courses.id).notNull(),
  title: text('title').notNull(),
  content: text('content').default(''),
  videoUrl: text('video_url').default(''),
  orderIndex: integer('order_index').default(1).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const virtualClassSessions = pgTable('virtual_class_sessions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  courseId: text('course_id').references(() => courses.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  lessonId: text('lesson_id').references(() => lessons.id),
  title: text('title').notNull(),
  description: text('description').default(''),
  scheduledAt: timestamp('scheduled_at').notNull(),
  durationMinutes: integer('duration_minutes').default(45).notNull(),
  meetingUrl: text('meeting_url').default(''),
  status: text('status').default('SCHEDULED').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const virtualClassAttendance = pgTable('virtual_class_attendance', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => virtualClassSessions.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  status: text('status').default('INVITED').notNull(),
  joinedAt: timestamp('joined_at'),
  leftAt: timestamp('left_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  sessionUserUnique: unique('uq_virtual_class_attendance_session_user').on(table.sessionId, table.userId),
}));

export const quizzes = pgTable('quizzes', {
  id: text('id').primaryKey(),
  courseId: text('course_id').references(() => courses.id).notNull(),
  title: text('title').notNull(),
  timeLimitMinutes: integer('time_limit_minutes').default(30).notNull(),
  maxScore: doublePrecision('max_score').default(100).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quizQuestions = pgTable('quiz_questions', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id').references(() => quizzes.id).notNull(),
  question: text('question').notNull(),
  optionsJson: text('options_json').notNull(), // JSON array of string options
  correctIndex: integer('correct_index').notNull(), // Stored securely on server
  points: doublePrecision('points').default(10).notNull(),
});

export const quizAttempts = pgTable('quiz_attempts', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id').references(() => quizzes.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  score: doublePrecision('score').notNull(),
  completedAt: timestamp('completed_at').defaultNow().notNull(),
});

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  isGroup: boolean('is_group').default(false).notNull(),
  name: text('name').default(''),
  description: text('description').default('').notNull(),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const conversationMembers = pgTable('conversation_members', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  memberRole: text('member_role').default('MEMBER').notNull(),
  pinnedAt: timestamp('pinned_at'),
  archivedAt: timestamp('archived_at'),
  deletedAt: timestamp('deleted_at'),
  removedAt: timestamp('removed_at'),
  lastReadAt: timestamp('last_read_at'),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('conversation_members_conversation_user_uq').on(table.conversationId, table.userId),
  index('conversation_members_user_inbox_idx').on(table.userId, table.archivedAt, table.deletedAt, table.pinnedAt),
  index('conversation_members_active_idx').on(table.conversationId, table.removedAt, table.userId),
]);

export const conversationInvitations = pgTable('conversation_invitations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  inviterId: text('inviter_id').references(() => users.id).notNull(),
  inviteeId: text('invitee_id').references(() => users.id).notNull(),
  status: text('status').default('PENDING').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  respondedAt: timestamp('responded_at'),
}, (table) => [
  index('conversation_invitations_invitee_status_idx').on(table.inviteeId, table.status, table.createdAt),
  index('conversation_invitations_conversation_idx').on(table.conversationId, table.status),
  uniqueIndex('conversation_invitations_pending_uq').on(table.conversationId, table.inviteeId).where(sql`status = 'PENDING'`),
]);

export const messagingAttachments = pgTable('messaging_attachments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  messageId: text('message_id').references(() => messages.id),
  uploadedBy: text('uploaded_by').references(() => users.id).notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  storageUrl: text('storage_url').notNull(),
  storageType: text('storage_type').default('LOCAL').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('messaging_attachments_conversation_idx').on(table.organizationId, table.conversationId, table.createdAt),
  index('messaging_attachments_message_idx').on(table.messageId),
]);

export const messageReadReceipts = pgTable('message_read_receipts', {
  id: text('id').primaryKey(),
  messageId: text('message_id').references(() => messages.id, { onDelete: 'cascade' }).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('message_read_receipts_message_user_uq').on(table.messageId, table.userId),
  index('message_read_receipts_conversation_user_idx').on(table.organizationId, table.conversationId, table.userId, table.readAt),
]);

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  senderId: text('sender_id').references(() => users.id).notNull(),
  ciphertext: text('ciphertext').notNull(), // Encrypted payload in base64
  iv: text('iv').notNull(),                 // 12-byte IV in base64
  senderPublicKey: text('sender_public_key').notNull(), // Sender ECDH public key JWK
  attachmentUrl: text('attachment_url').default(''),
  isRead: boolean('is_read').default(false).notNull(),
  deletedAt: timestamp('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  editedAt: timestamp('edited_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const messagingStarredMessages = pgTable('messaging_starred_messages', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  messageId: text('message_id').references(() => messages.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('messaging_starred_messages_user_message_uq').on(table.userId, table.messageId),
  index('messaging_starred_messages_org_user_idx').on(table.organizationId, table.userId, table.createdAt),
]);

export const messagingMessagePins = pgTable('messaging_message_pins', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  messageId: text('message_id').references(() => messages.id, { onDelete: 'cascade' }).notNull(),
  pinnedBy: text('pinned_by').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('messaging_message_pins_conversation_message_uq').on(table.conversationId, table.messageId),
  index('messaging_message_pins_org_conversation_idx').on(table.organizationId, table.conversationId, table.createdAt),
]);

export const messagingMessageReactions = pgTable('messaging_message_reactions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  messageId: text('message_id').references(() => messages.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  emoji: text('emoji').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('messaging_message_reactions_message_user_uq').on(table.messageId, table.userId),
  index('messaging_message_reactions_org_conversation_idx').on(table.organizationId, table.conversationId, table.messageId),
]);

export const messagingUserBlocks = pgTable('messaging_user_blocks', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  blockerId: text('blocker_id').references(() => users.id).notNull(),
  blockedUserId: text('blocked_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('messaging_user_blocks_org_pair_uq').on(table.organizationId, table.blockerId, table.blockedUserId),
  index('messaging_user_blocks_org_blocker_idx').on(table.organizationId, table.blockerId),
]);

export const messagingCommunities = pgTable('messaging_communities', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  createdBy: text('created_by').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('messaging_communities_org_created_idx').on(table.organizationId, table.createdAt)]);

export const messagingCommunityConversations = pgTable('messaging_community_conversations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  communityId: text('community_id').references(() => messagingCommunities.id, { onDelete: 'cascade' }).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('messaging_community_conversations_uq').on(table.communityId, table.conversationId)]);

export const messagingClassChannels = pgTable('messaging_class_channels', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  classId: text('class_id').references(() => classes.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('messaging_class_channels_class_uq').on(table.classId), index('messaging_class_channels_org_idx').on(table.organizationId)]);

export const messagingStatuses = pgTable('messaging_statuses', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  authorId: text('author_id').references(() => users.id).notNull(),
  statusType: text('status_type').default('TEXT').notNull(),
  mediaStorageUrl: text('media_storage_url'),
  mediaStorageType: text('media_storage_type'),
  mediaMimeType: text('media_mime_type'),
  mediaSize: integer('media_size'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('messaging_statuses_org_expiry_idx').on(table.organizationId, table.expiresAt), index('messaging_statuses_author_idx').on(table.authorId, table.createdAt)]);

export const messagingStatusRecipients = pgTable('messaging_status_recipients', {
  id: text('id').primaryKey(),
  statusId: text('status_id').references(() => messagingStatuses.id, { onDelete: 'cascade' }).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  recipientId: text('recipient_id').references(() => users.id).notNull(),
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  senderPublicKey: text('sender_public_key').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('messaging_status_recipients_status_user_uq').on(table.statusId, table.recipientId), index('messaging_status_recipients_inbox_idx').on(table.organizationId, table.recipientId, table.statusId)]);

export const messagingStatusViews = pgTable('messaging_status_views', {
  id: text('id').primaryKey(),
  statusId: text('status_id').references(() => messagingStatuses.id, { onDelete: 'cascade' }).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  viewerId: text('viewer_id').references(() => users.id).notNull(),
  viewedAt: timestamp('viewed_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('messaging_status_views_status_user_uq').on(table.statusId, table.viewerId), index('messaging_status_views_status_idx').on(table.statusId, table.viewedAt)]);

export const messagingReports = pgTable('messaging_reports', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  reporterId: text('reporter_id').references(() => users.id).notNull(),
  reportedUserId: text('reported_user_id').references(() => users.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id),
  messageId: text('message_id').references(() => messages.id),
  reason: text('reason').notNull(),
  details: text('details').default('').notNull(),
  status: text('status').default('OPEN').notNull(),
  reviewedBy: text('reviewed_by').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  resolution: text('resolution').default('').notNull(),
  appealDetails: text('appeal_details').default('').notNull(),
  appealedAt: timestamp('appealed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('messaging_reports_org_status_idx').on(table.organizationId, table.status, table.createdAt),
  index('messaging_reports_org_reporter_idx').on(table.organizationId, table.reporterId, table.createdAt),
]);

export const calls = pgTable('calls', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  callerId: text('caller_id').references(() => users.id).notNull(),
  callType: text('call_type').notNull(), // 'AUDIO' | 'VIDEO'
  status: text('status').default('INITIATED').notNull(), // 'INITIATED' | 'ACCEPTED' | 'REJECTED' | 'ENDED'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
});

export const callParticipants = pgTable('call_participants', {
  id: text('id').primaryKey(),
  callId: text('call_id').references(() => calls.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  status: text('status').default('INVITED').notNull(), // 'INVITED' | 'CONNECTED' | 'LEFT'
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('call_participants_call_user_uq').on(table.callId, table.userId),
  index('call_participants_call_status_idx').on(table.callId, table.status),
]);

// Account-scoped messaging preferences shared across the user's authenticated devices.
export const messagingUserPreferences = pgTable('messaging_user_preferences', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  preferences: jsonb('preferences').$type<Record<string, unknown>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('messaging_user_preferences_user_uq').on(table.userId),
  index('messaging_user_preferences_org_user_idx').on(table.organizationId, table.userId),
]);

// 27. FINANCE: CASH PAYMENTS ONLY, NUMERIC(12,2), INVOICES, REGISTERS, DOUBLE-ENTRY ACCOUNTING
export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  title: text('title').notNull(), // e.g. "Frais de scolarité"
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  balance: numeric('balance', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').default('HTG').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'PARTIAL' | 'PAID'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feeInstallments = pgTable('fee_installments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  academicYearId: text('academic_year_id').references(() => academicYears.id).notNull(),
  classId: text('class_id').references(() => classes.id),
  name: text('name').notNull(),
  installmentNumber: integer('installment_number').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').default('USD').notNull(),
  dueDate: text('due_date').notNull(),
  isRequiredForReportCard: boolean('is_required_for_report_card').default(true).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdBy: text('created_by').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  organizationYearClassNumberUnique: uniqueIndex('fee_installments_org_year_class_number_uq').on(table.organizationId, table.academicYearId, table.classId, table.installmentNumber).where(sql`${table.classId} IS NOT NULL`),
}));

export const studentFeeInstallments = pgTable('student_fee_installments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  feeInstallmentId: text('fee_installment_id').references(() => feeInstallments.id).notNull(),
  invoiceId: text('invoice_id').references(() => invoices.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  studentInstallmentUnique: unique('student_fee_installments_student_installment_unique').on(table.organizationId, table.studentId, table.feeInstallmentId),
  invoiceUnique: unique('student_fee_installments_invoice_unique').on(table.invoiceId),
}));

export const cashRegisters = pgTable('cash_registers', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(), // "Caisse Principale"
  currency: text('currency').default('HTG').notNull(),
  currentBalance: numeric('current_balance', { precision: 12, scale: 2 }).default('0.00').notNull(),
  isOpen: boolean('is_open').default(false).notNull(),
});

export const cashSessions = pgTable('cash_sessions', {
  id: text('id').primaryKey(),
  cashRegisterId: text('cash_register_id').references(() => cashRegisters.id).notNull(),
  cashierId: text('cashier_id').references(() => users.id).notNull(),
  openingBalance: numeric('opening_balance', { precision: 12, scale: 2 }).notNull(),
  theoreticalBalance: numeric('theoretical_balance', { precision: 12, scale: 2 }).notNull(),
  actualBalance: numeric('actual_balance', { precision: 12, scale: 2 }),
  variance: numeric('variance', { precision: 12, scale: 2 }).default('0.00'),
  status: text('status').default('OPEN').notNull(), // 'OPEN' | 'CLOSED'
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  closedAt: timestamp('closed_at'),
}, (table) => [
  uniqueIndex('cash_sessions_one_open_per_register_uq').on(table.cashRegisterId).where(sql`${table.status} = 'OPEN'`),
]);

export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  invoiceId: text('invoice_id').references(() => invoices.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  cashSessionId: text('cash_session_id').references(() => cashSessions.id),
  cashierId: text('cashier_id').references(() => users.id).notNull(),
  payerName: text('payer_name').default('Non renseigné').notNull(),
  amountReceived: numeric('amount_received', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').default('HTG').notNull(),
  paymentMethod: text('payment_method').default('CASH').notNull(), // STRICTLY CASH ONLY
  receiptNumber: text('receipt_number').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const receipts = pgTable('receipts', {
  id: text('id').primaryKey(),
  paymentId: text('payment_id').references(() => payments.id).notNull(),
  receiptNumber: text('receipt_number').notNull().unique(),
  studentName: text('student_name').notNull(),
  studentMatricule: text('student_matricule').notNull(),
  className: text('class_name').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').default('HTG').notNull(),
  cashierName: text('cashier_name').notNull(),
  payerName: text('payer_name').default('Non renseigné').notNull(),
  invoiceTitle: text('invoice_title').notNull(),
  balanceRemaining: numeric('balance_remaining', { precision: 12, scale: 2 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 28. DOUBLE-ENTRY ACCOUNTING (Comptabilité à double entrée)
// Invariant: Total Debits == Total Credits
export const accounts = pgTable('accounts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(), // e.g. '531' (Caisse), '706' (Produits scolarité), '411' (Créances élèves)
  name: text('name').notNull(),
  type: text('type').notNull(), // 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'
});

export const journalEntries = pgTable('journal_entries', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  entryNumber: text('entry_number').notNull(),
  date: text('date').notNull(),
  description: text('description').notNull(),
  reference: text('reference').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const journalLines = pgTable('journal_lines', {
  id: text('id').primaryKey(),
  journalEntryId: text('journal_entry_id').references(() => journalEntries.id).notNull(),
  accountId: text('account_id').references(() => accounts.id).notNull(),
  debit: numeric('debit', { precision: 12, scale: 2 }).default('0.00').notNull(),
  credit: numeric('credit', { precision: 12, scale: 2 }).default('0.00').notNull(),
});

export const paymentRefunds = pgTable('payment_refunds', {
  id: text('id').primaryKey(),
  refundNumber: text('refund_number').notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  paymentId: text('payment_id').references(() => payments.id).notNull(),
  invoiceId: text('invoice_id').references(() => invoices.id).notNull(),
  cashSessionId: text('cash_session_id').references(() => cashSessions.id).notNull(),
  cashierId: text('cashier_id').references(() => users.id).notNull(),
  originalJournalEntryId: text('original_journal_entry_id').references(() => journalEntries.id).notNull(),
  reversalJournalEntryId: text('reversal_journal_entry_id').references(() => journalEntries.id).notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').notNull(),
  reason: text('reason').notNull(),
  idempotencyKey: text('idempotency_key'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('payment_refunds_org_number_unique').on(table.organizationId, table.refundNumber),
  uniqueIndex('payment_refunds_org_idempotency_unique').on(table.organizationId, table.idempotencyKey).where(sql`${table.idempotencyKey} IS NOT NULL`),
  index('payment_refunds_payment_created_idx').on(table.organizationId, table.paymentId, table.createdAt),
  check('payment_refunds_amount_positive_check', sql`${table.amount} > 0`),
  check('payment_refunds_reason_nonempty_check', sql`length(trim(${table.reason})) > 0`),
]);

// 29. HUMAN RESOURCES & PAYROLL
export const hrEmployees = pgTable('hr_employees', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  matricule: text('matricule').notNull(),
  department: text('department').notNull(),
  position: text('position').notNull(),
  hireDate: text('hire_date').notNull(),
  baseSalary: numeric('base_salary', { precision: 12, scale: 2 }).notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrContracts = pgTable('hr_contracts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  employeeId: text('employee_id').references(() => hrEmployees.id).notNull(),
  contractType: text('contract_type').notNull(), // 'CDI' | 'CDD' | 'VACATION'
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  terms: text('terms').default(''),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrLeaves = pgTable('hr_leaves', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  employeeId: text('employee_id').references(() => hrEmployees.id).notNull(),
  leaveType: text('leave_type').notNull(), // 'ANNUAL' | 'SICK' | 'MATERNITY' | 'SPECIAL'
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'APPROVED' | 'REJECTED'
  approvedByUserId: text('approved_by_user_id').references(() => users.id),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  decidedByUserId: text('decided_by_user_id').references(() => users.id),
  decidedAt: timestamp('decided_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrPayroll = pgTable('hr_payroll', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  employeeId: text('employee_id').references(() => hrEmployees.id).notNull(),
  period: text('period').notNull(), // "YYYY-MM"
  baseSalary: numeric('base_salary', { precision: 12, scale: 2 }).notNull(),
  deductions: numeric('deductions', { precision: 12, scale: 2 }).default('0.00').notNull(),
  allowances: numeric('allowances', { precision: 12, scale: 2 }).default('0.00').notNull(),
  netSalary: numeric('net_salary', { precision: 12, scale: 2 }).notNull(),
  status: text('status').default('DRAFT').notNull(), // 'DRAFT' | 'APPROVED' | 'PAID'
  createdByUserId: text('created_by_user_id').references(() => users.id),
  approvedByUserId: text('approved_by_user_id').references(() => users.id),
  approvedAt: timestamp('approved_at'),
  paymentDate: text('payment_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('hr_payroll_org_employee_period_uq').on(table.organizationId, table.employeeId, table.period),
]);

// 30. LIBRARY (Bibliothèque scolaire)
export const libraryBooks = pgTable('library_books', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  title: text('title').notNull(),
  author: text('author').notNull(),
  isbn: text('isbn').default(''),
  category: text('category').notNull(),
  totalCopies: integer('total_copies').default(1).notNull(),
  availableCopies: integer('available_copies').default(1).notNull(),
  location: text('location').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const libraryLoans = pgTable('library_loans', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  bookId: text('book_id').references(() => libraryBooks.id).notNull(),
  borrowerUserId: text('borrower_user_id').references(() => users.id).notNull(),
  borrowDate: text('borrow_date').notNull(),
  dueDate: text('due_date').notNull(),
  returnDate: text('return_date'),
  status: text('status').default('BORROWED').notNull(), // 'BORROWED' | 'RETURNED' | 'OVERDUE'
  penaltyAmount: numeric('penalty_amount', { precision: 12, scale: 2 }).default('0.00').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 31. TRANSPORT SCOLAIRE
export const transportVehicles = pgTable('transport_vehicles', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  plateNumber: text('plate_number').notNull(),
  model: text('model').notNull(),
  capacity: integer('capacity').notNull(),
  driverName: text('driver_name').notNull(),
  driverPhone: text('driver_phone').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  organizationPlateUnique: uniqueIndex('transport_vehicles_org_plate_uq')
    .on(table.organizationId, sql`UPPER(TRIM(${table.plateNumber}))`),
}));

export const transportRoutes = pgTable('transport_routes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  vehicleId: text('vehicle_id').references(() => transportVehicles.id),
  name: text('name').notNull(), // e.g. "Ligne Pétion-Ville - Centre-Ville"
  stops: text('stops').notNull(),
  scheduleTime: text('schedule_time').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transportAssignments = pgTable('transport_assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  routeId: text('route_id').references(() => transportRoutes.id).notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 32. CANTINE SCOLAIRE
export const canteenMenus = pgTable('canteen_menus', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  weekDate: text('week_date').notNull(), // Start of week "YYYY-MM-DD"
  dayOfWeek: integer('day_of_week').notNull(), // 1=Lundi .. 5=Vendredi
  mealDescription: text('meal_description').notNull(),
  allergens: text('allergens').default(''),
  status: text('status').default('DRAFT').notNull(), // 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const canteenSubscriptions = pgTable('canteen_subscriptions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  planType: text('plan_type').notNull(), // 'DAILY' | 'MONTHLY' | 'ANNUAL'
  validUntil: text('valid_until').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 33. INVENTAIRE & ACTIFS
export const inventoryItems = pgTable('inventory_items', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').default(0).notNull(),
  unit: text('unit').default('UNITÉ').notNull(),
  minThreshold: integer('min_threshold').default(5).notNull(),
  unitValue: numeric('unit_value', { precision: 12, scale: 2 }).default('0.00').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventoryTransactions = pgTable('inventory_transactions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  itemId: text('item_id').references(() => inventoryItems.id).notNull(),
  transactionType: text('transaction_type').notNull(), // 'ENTRY' | 'EXIT' | 'ADJUSTMENT'
  quantity: integer('quantity').notNull(),
  reference: text('reference').default(''),
  performedByUserId: text('performed_by_user_id').references(() => users.id).notNull(),
  date: text('date').notNull(),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const maintenanceTickets = pgTable('maintenance_tickets', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  asset: text('asset').notNull(),
  assetType: text('asset_type').default('EQUIPMENT').notNull(),
  priority: text('priority').default('MEDIUM').notNull(),
  status: text('status').default('PENDING').notNull(),
  assignedTo: text('assigned_to').default(''),
  assignedToUserId: text('assigned_to_user_id').references(() => users.id),
  dueDate: text('due_date'),
  cost: numeric('cost', { precision: 12, scale: 2 }).default('0.00').notNull(),
  actualCost: numeric('actual_cost', { precision: 12, scale: 2 }).default('0.00').notNull(),
  reportedByUserId: text('reported_by_user_id').references(() => users.id),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('maintenance_tickets_org_status_idx').on(table.organizationId, table.status, table.createdAt),
  index('maintenance_tickets_org_assignee_idx').on(table.organizationId, table.assignedToUserId, table.status),
  check('maintenance_tickets_priority_check', sql`${table.priority} IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')`),
  check('maintenance_tickets_asset_type_check', sql`${table.assetType} IN ('EQUIPMENT', 'ROOM', 'BUILDING', 'OTHER')`),
  check('maintenance_tickets_status_check', sql`${table.status} IN ('PENDING', 'IN_PROGRESS', 'SUSPENDED', 'COMPLETED', 'CANCELLED')`),
  check('maintenance_tickets_cost_check', sql`${table.cost} >= 0 AND ${table.actualCost} >= 0`),
]);

export const maintenanceTicketEvents = pgTable('maintenance_ticket_events', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  ticketId: text('ticket_id').references(() => maintenanceTickets.id).notNull(),
  eventType: text('event_type').notNull(),
  previousStatus: text('previous_status'),
  nextStatus: text('next_status'),
  note: text('note').default('').notNull(),
  performedByUserId: text('performed_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('maintenance_ticket_events_org_ticket_idx').on(table.organizationId, table.ticketId, table.createdAt),
]);

// 34. INTERNAT SCOLAIRE
export const boardingRooms = pgTable('boarding_rooms', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  building: text('building').default(''),
  floor: text('floor').default(''),
  capacity: integer('capacity').default(1).notNull(),
  genderPolicy: text('gender_policy').default('MIXED').notNull(), // 'MIXED' | 'BOYS' | 'GIRLS'
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'INACTIVE'
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [
  unique('uq_boarding_room_code').on(t.organizationId, t.code),
]);

export const boardingAssignments = pgTable('boarding_assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  roomId: text('room_id').references(() => boardingRooms.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  bedLabel: text('bed_label').default(''),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').default(''),
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
  notes: text('notes').default(''),
  assignedByUserId: text('assigned_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 34. SANTÉ ET DISCIPLINE (Strict access control)
export const healthRecords = pgTable('health_records', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  bloodGroup: text('blood_group').default(''),
  allergies: text('allergies').default(''),
  emergencyInstructions: text('emergency_instructions').default(''),
  medicalNotes: text('medical_notes').default(''),
  confidential: boolean('confidential').default(true).notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  updatedByUserId: text('updated_by_user_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  reviewedByUserId: text('reviewed_by_user_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  orgStudentUnique: uniqueIndex('health_records_org_student_unique').on(table.organizationId, table.studentId),
  orgUpdatedIdx: index('health_records_org_updated_idx').on(table.organizationId, table.updatedAt),
}));

export const healthRecordEvents = pgTable('health_record_events', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  healthRecordId: text('health_record_id').references(() => healthRecords.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  eventType: text('event_type').notNull(),
  changedFields: text('changed_fields').array().default(sql`ARRAY[]::text[]`).notNull(),
  performedByUserId: text('performed_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  orgRecordCreatedIdx: index('health_record_events_org_record_created_idx').on(table.organizationId, table.healthRecordId, table.createdAt),
}));

export const disciplineIncidents = pgTable('discipline_incidents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  reportedByUserId: text('reported_by_user_id').references(() => users.id).notNull(),
  assignedToUserId: text('assigned_to_user_id').references(() => users.id),
  incidentDate: text('incident_date').notNull(),
  incidentType: text('incident_type').default('BEHAVIOR').notNull(),
  description: text('description').notNull(),
  severity: text('severity').notNull(), // 'MINOR' | 'MODERATE' | 'MAJOR' | 'CRITICAL'
  sanction: text('sanction').default(''),
  resolutionNote: text('resolution_note').default(''),
  status: text('status').default('RECORDED').notNull(),
  resolvedAt: timestamp('resolved_at'),
  resolvedByUserId: text('resolved_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  orgStatusDateIdx: index('discipline_incidents_org_status_date_idx').on(table.organizationId, table.status, table.incidentDate),
  orgStudentDateIdx: index('discipline_incidents_org_student_date_idx').on(table.organizationId, table.studentId, table.incidentDate),
  orgAssigneeIdx: index('discipline_incidents_org_assignee_idx').on(table.organizationId, table.assignedToUserId),
}));

export const disciplineIncidentEvents = pgTable('discipline_incident_events', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  incidentId: text('incident_id').references(() => disciplineIncidents.id).notNull(),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status'),
  changedFields: text('changed_fields').array().default(sql`ARRAY[]::text[]`).notNull(),
  performedByUserId: text('performed_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  orgIncidentCreatedIdx: index('discipline_incident_events_org_incident_created_idx').on(table.organizationId, table.incidentId, table.createdAt),
}));

// 35. DOCUMENTS
export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(), // 'CERTIFICAT' | 'BULLETIN' | 'REGLEMENT' | 'CONTRAT'
  fileUrl: text('file_url').notNull(),
  studentId: text('student_id').references(() => students.id),
  uploadedByUserId: text('uploaded_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 36. NOTIFICATIONS
export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  type: text('type').notNull(), // 'GRADE' | 'ATTENDANCE' | 'MESSAGE' | 'ASSIGNMENT' | 'PAYMENT' | 'ANNOUNCEMENT'
  title: text('title').notNull(),
  body: text('body').notNull(),
  link: text('link').default(''),
  isRead: boolean('is_read').default(false).notNull(),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('notifications_org_user_read_created_idx').on(table.organizationId, table.userId, table.isRead, table.createdAt)]);



export const messagingPushSubscriptions = pgTable('messaging_push_subscriptions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('messaging_push_subscriptions_org_user_idx').on(table.organizationId, table.userId),
]);
export const notificationPreferences = pgTable('notification_preferences', {
  id: text('id').primaryKey(), organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(), type: text('type').notNull(),
  enabled: boolean('enabled').default(true).notNull(), createdAt: timestamp('created_at').defaultNow().notNull(), updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('notification_preferences_org_user_type_uq').on(table.organizationId, table.userId, table.type), index('notification_preferences_org_user_idx').on(table.organizationId, table.userId)]);

// 37. AUDIT LOGS (Immutable Operations History)
export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id),
  userId: text('user_id').references(() => users.id).notNull(),
  action: text('action').notNull(), // 'CREATE_PAYMENT', 'SUBMIT_GRADE', 'PUBLISH_GRADE', etc.
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').default(''),
  ip: text('ip').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 38. DOCUMENT SEQUENCES (Transactional sequential counters for receipts, invoices, journal)
export const documentSequences = pgTable('document_sequences', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  sequenceType: text('sequence_type').notNull(), // 'RECEIPT' | 'JOURNAL' | 'INVOICE'
  currentValue: integer('current_value').default(0).notNull(),
});

// 39. IDEMPOTENCY KEYS (Unique per organization and key)
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').references(() => organizations.id).notNull(),
    key: text('key').notNull(),
    responseBody: text('response_body').notNull(),
    statusCode: integer('status_code').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    unique('uq_idempotency').on(t.organizationId, t.key),
  ]
);

// 40. SCHOOL REQUESTS (Demande d’ouverture d’un établissement)
export const schoolRequests = pgTable('school_requests', {
  id: text('id').primaryKey(),
  institutionName: text('institution_name').notNull(),
  institutionType: text('institution_type').notNull(), // 'FONDAMENTALE' | 'SECONDAIRE' | 'COLLEGE' | 'UNIVERSITE' | 'AUTRE'
  address: text('address').notNull(),
  city: text('city').notNull(),
  department: text('department').notNull(), // Ouest, Nord, etc.
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  responsibleName: text('responsible_name').notNull(),
  responsibleFunction: text('responsible_function').notNull(),
  estimatedStudentCount: integer('estimated_student_count').notNull(),
  message: text('message').default(''),
  optionalDocuments: text('optional_documents').default(''),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'UNDER_REVIEW' | 'CONTACTED' | 'NEEDS_INFORMATION' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  reviewNotes: text('review_notes').default(''),
  reviewedByUserId: text('reviewed_by_user_id'),
  reviewedAt: timestamp('reviewed_at'),
  approvedOrganizationId: text('approved_organization_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 41. PLATFORM IDENTITIES (Dedicated Global Platform Administration Identity - Sole Authority)
export const platformIdentities = pgTable('platform_identities', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id).notNull().unique(),
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'SUSPENDED'
  mfaEnabled: boolean('mfa_enabled').default(true).notNull(),
  mfaSecret: text('mfa_secret').default(''), // Sole authoritative source for Platform MFA secret
  recoveryCodesHash: text('recovery_codes_hash').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  lastLoginAt: timestamp('last_login_at'),
});

// 42. PLATFORM PERMISSIONS (Role & Capability Control linked to Platform Identity)
export const platformPermissions = pgTable('platform_permissions', {
  id: text('id').primaryKey(),
  platformIdentityId: text('platform_identity_id').references(() => platformIdentities.id).notNull(),
  permission: text('permission').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 43. PERSONNEL (Gestion générale de l'équipe et des employés de l'établissement)
export const personnel = pgTable('personnel', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  userId: text('user_id').references(() => users.id),
  matricule: text('matricule').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  gender: text('gender').notNull(), // 'M' | 'F'
  email: text('email').default(''),
  phone: text('phone').default(''),
  nationalId: text('national_id').default(''), // CIN ou NIF
  address: text('address').default(''),
  functionTitle: text('function_title').notNull(),
  departmentName: text('department_name').default(''),
  contractType: text('contract_type').default('CDI').notNull(), // 'CDI' | 'CDD' | 'TEMPORAIRE' | 'VACATAIRE' | 'STAGIAIRE'
  contractStartDate: text('contract_start_date').default(''),
  contractEndDate: text('contract_end_date').default(''),
  salary: text('salary').default(''),
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 43. PERSONNEL FUNCTIONS (Configurable functions per establishment)
export const personnelFunctions = pgTable('personnel_functions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  isTeaching: boolean('is_teaching').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 44. PERSONNEL DEPARTMENTS (Configurable departments per establishment)
export const personnelDepartments = pgTable('personnel_departments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 45. PERSONNEL PERMISSIONS (Granular functional permissions)
export const personnelPermissions = pgTable('personnel_permissions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  personnelId: text('personnel_id').references(() => personnel.id).notNull(),
  permission: text('permission').notNull(),
  grantedByUserId: text('granted_by_user_id').notNull(),
  approvedByUserId: text('approved_by_user_id'),
  grantReason: text('grant_reason').default('').notNull(),
  expiresAt: timestamp('expires_at'),
  revokedByUserId: text('revoked_by_user_id'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  activeLookup: index('personnel_permissions_active_lookup_idx').on(
    table.organizationId, table.personnelId, table.permission, table.expiresAt, table.revokedAt,
  ),
}));

export const personnelPermissionRequests = pgTable('personnel_permission_requests', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  personnelId: text('personnel_id').references(() => personnel.id).notNull(),
  permission: text('permission').notNull(),
  requestedByUserId: text('requested_by_user_id').references(() => users.id).notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('PENDING').notNull(),
  decidedByUserId: text('decided_by_user_id').references(() => users.id),
  decisionReason: text('decision_reason').default('').notNull(),
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  decidedAt: timestamp('decided_at'),
  grantId: text('grant_id').references(() => personnelPermissions.id),
  expiresAt: timestamp('expires_at'),
  revokedByUserId: text('revoked_by_user_id').references(() => users.id),
  revokedAt: timestamp('revoked_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  tenantStatus: index('personnel_permission_requests_tenant_status_idx').on(
    table.organizationId, table.status, table.requestedAt,
  ),
  personnel: index('personnel_permission_requests_personnel_idx').on(
    table.organizationId, table.personnelId, table.requestedAt,
  ),
  pendingUnique: uniqueIndex('personnel_permission_requests_pending_uq')
    .on(table.organizationId, table.personnelId, table.permission)
    .where(sql`status = 'PENDING'`),
}));

// 46. PERSONNEL DOCUMENTS (Contracts, Diplomas, Identity, CV, Certificates)
export const personnelDocuments = pgTable('personnel_documents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  personnelId: text('personnel_id').references(() => personnel.id).notNull(),
  title: text('title').notNull(),
  documentType: text('document_type').notNull(), // 'CONTRAT' | 'DIPLOME' | 'IDENTITE' | 'CERTIFICAT' | 'CV' | 'AUTRE'
  fileUrl: text('file_url').notNull(),
  uploadedByUserId: text('uploaded_by_user_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 47. PERSONNEL HISTORY (Audit and administrative actions tracking)
export const personnelHistory = pgTable('personnel_history', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  personnelId: text('personnel_id').references(() => personnel.id).notNull(),
  action: text('action').notNull(), // 'CREATED' | 'UPDATED' | 'SUSPENDED' | 'REACTIVATED' | 'INVITED' | 'PERMISSIONS_MODIFIED' | 'DOCUMENT_ADDED' | 'ARCHIVED'
  performedByUserId: text('performed_by_user_id').notNull(),
  details: text('details').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 48. BOOTSTRAP STATE & PLATFORM BOOTSTRAP TOKENS (Cryptographically secure one-time initial platform owner tokens)
export const bootstrapState = pgTable('bootstrap_state', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  mfaSecretEncrypted: text('mfa_secret_encrypted').default(''),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  revokedAt: timestamp('revoked_at'),
  attemptCount: integer('attempt_count').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformBootstrapTokens = bootstrapState;

// 49. PLATFORM SYSTEM SETTINGS (Server-authoritative platform state & configuration)
export const platformSystemSettings = pgTable('platform_system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 50. EXPLICIT DEMO DATA REGISTRY (safe admin cleanup; never infer real records as demo)
export const demoDataRegistry = pgTable('demo_data_registry', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  tableName: text('table_name').notNull(),
  recordId: text('record_id').notNull(),
  label: text('label').notNull(),
  registeredByUserId: text('registered_by_user_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});


// 51. SCHOOL FEATURE RECORDS (tenant-scoped operational records for extended school modules)
export const schoolFeatureRecords = pgTable('school_feature_records', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  featureKey: text('feature_key').notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  payloadJson: text('payload_json').default('{}').notNull(),
  startDate: text('start_date'),
  endDate: text('end_date'),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})
 
// 52. SUPPORT TICKETS (school-to-platform support, tenant-scoped)
export const supportTickets = pgTable('support_tickets', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  requesterUserId: text('requester_user_id').references(() => users.id).notNull(),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  category: text('category').default('GENERAL').notNull(),
  priority: text('priority').default('NORMAL').notNull(),
  status: text('status').default('OPEN').notNull(),
  assignedPlatformIdentityId: text('assigned_platform_identity_id').references(() => platformIdentities.id),
  resolution: text('resolution').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const supportTicketMessages = pgTable('support_ticket_messages', {
  id: text('id').primaryKey(),
  ticketId: text('ticket_id').references(() => supportTickets.id).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  authorUserId: text('author_user_id').references(() => users.id).notNull(),
  authorPlatformIdentityId: text('author_platform_identity_id').references(() => platformIdentities.id),
  authorScope: text('author_scope').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
;



// 75. STORAGE OBJECTS — provider-agnostic metadata for private files.
export const storageObjects = pgTable('storage_objects', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  bucket: text('bucket').notNull(),
  objectKey: text('object_key').notNull(),
  contentType: text('content_type').notNull(),
  isPrivate: boolean('is_private').default(true).notNull(),
  organizationId: text('organization_id').references(() => organizations.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  providerBucketKeyUnique: unique().on(table.provider, table.bucket, table.objectKey),
  organizationCreatedIdx: index('idx_storage_objects_org').on(table.organizationId, table.createdAt),
}));


 
// Individual student support plans. Sensitive notes remain restricted to authorized school leadership.
export const studentSupportPlans = pgTable('student_support_plans', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  title: text('title').notNull(),
  context: text('context').default('').notNull(),
  status: text('status').default('DRAFT').notNull(),
  responsibleUserId: text('responsible_user_id').references(() => users.id).notNull(),
  startDate: text('start_date'),
  targetDate: text('target_date'),
  closedAt: timestamp('closed_at'),
  closedByUserId: text('closed_by_user_id').references(() => users.id),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('student_support_plans_org_student_idx').on(table.organizationId, table.studentId, table.createdAt),
  index('student_support_plans_org_status_idx').on(table.organizationId, table.status),
  check('student_support_plans_status_check', sql`${table.status} IN ('DRAFT', 'ACTIVE', 'CLOSED')`),
]);

export const studentSupportGoals = pgTable('student_support_goals', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  planId: text('plan_id').references(() => studentSupportPlans.id).notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  successCriteria: text('success_criteria').default('').notNull(),
  targetDate: text('target_date'),
  status: text('status').default('OPEN').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('student_support_goals_org_plan_idx').on(table.organizationId, table.planId),
  check('student_support_goals_status_check', sql`${table.status} IN ('OPEN', 'IN_PROGRESS', 'ACHIEVED', 'CANCELLED')`),
]);

export const studentSupportActions = pgTable('student_support_actions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  planId: text('plan_id').references(() => studentSupportPlans.id).notNull(),
  goalId: text('goal_id').references(() => studentSupportGoals.id),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  responsibleUserId: text('responsible_user_id').references(() => users.id).notNull(),
  dueDate: text('due_date'),
  status: text('status').default('TODO').notNull(),
  completedAt: timestamp('completed_at'),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('student_support_actions_org_plan_idx').on(table.organizationId, table.planId),
  index('student_support_actions_org_assignee_idx').on(table.organizationId, table.responsibleUserId, table.status),
  check('student_support_actions_status_check', sql`${table.status} IN ('TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED')`),
]);

export const studentSupportReviews = pgTable('student_support_reviews', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  planId: text('plan_id').references(() => studentSupportPlans.id).notNull(),
  reviewedByUserId: text('reviewed_by_user_id').references(() => users.id).notNull(),
  progressSummary: text('progress_summary').notNull(),
  nextSteps: text('next_steps').default('').notNull(),
  reviewedAt: timestamp('reviewed_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('student_support_reviews_org_plan_idx').on(table.organizationId, table.planId, table.reviewedAt),
]);

// Configurable early-warning indicators. Rules are disabled until explicitly enabled by the school.
// N03 — configurable competency framework and mastery tracking.
export const competencyFrameworks = pgTable('competency_frameworks', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  academicYearId: text('academic_year_id').references(() => academicYears.id),
  subjectId: text('subject_id').references(() => subjects.id),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  status: text('status').default('DRAFT').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [index('competency_frameworks_org_status_idx').on(table.organizationId, table.status), check('competency_frameworks_status_check', sql`${table.status} IN ('DRAFT', 'ACTIVE', 'ARCHIVED')`)]);

export const competencyDomains = pgTable('competency_domains', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  frameworkId: text('framework_id').references(() => competencyFrameworks.id).notNull(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  orderIndex: integer('order_index').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('competency_domains_org_framework_idx').on(table.organizationId, table.frameworkId, table.orderIndex)]);

export const competencies = pgTable('competencies', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  domainId: text('domain_id').references(() => competencyDomains.id).notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  courseId: text('course_id').references(() => courses.id),
  orderIndex: integer('order_index').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('competencies_org_code_uq').on(table.organizationId, table.code), index('competencies_org_domain_idx').on(table.organizationId, table.domainId, table.orderIndex)]);

export const competencyMasteryLevels = pgTable('competency_mastery_levels', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  frameworkId: text('framework_id').references(() => competencyFrameworks.id).notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  rank: integer('rank').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('competency_mastery_levels_framework_code_uq').on(table.frameworkId, table.code),
  uniqueIndex('competency_mastery_levels_framework_rank_uq').on(table.frameworkId, table.rank),
]);

export const competencyEvaluations = pgTable('competency_evaluations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  frameworkId: text('framework_id').references(() => competencyFrameworks.id).notNull(),
  competencyId: text('competency_id').references(() => competencies.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  termId: text('term_id').references(() => terms.id).notNull(),
  courseId: text('course_id').references(() => courses.id),
  assessmentId: text('assessment_id').references(() => assessments.id),
  masteryLevelId: text('mastery_level_id').references(() => competencyMasteryLevels.id).notNull(),
  evaluatorUserId: text('evaluator_user_id').references(() => users.id).notNull(),
  evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  comment: text('comment').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('competency_evaluations_org_student_period_idx').on(table.organizationId, table.studentId, table.termId, table.evaluatedAt), index('competency_evaluations_org_competency_idx').on(table.organizationId, table.competencyId, table.evaluatedAt)]);

export const competencyEvidence = pgTable('competency_evidence', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  evaluationId: text('evaluation_id').references(() => competencyEvaluations.id).notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id'),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [index('competency_evidence_org_evaluation_idx').on(table.organizationId, table.evaluationId, table.createdAt), check('competency_evidence_source_type_check', sql`${table.sourceType} IN ('COURSE', 'ASSESSMENT', 'OBSERVATION', 'DOCUMENT')`)]);

export const studentRiskRules = pgTable('student_risk_rules', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  indicator: text('indicator').notNull(),
  threshold: doublePrecision('threshold').notNull(),
  windowDays: integer('window_days').notNull(),
  enabled: boolean('enabled').default(false).notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  updatedByUserId: text('updated_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('student_risk_rules_org_indicator_uq').on(table.organizationId, table.indicator),
  index('student_risk_rules_org_enabled_idx').on(table.organizationId, table.enabled),
  check('student_risk_rules_indicator_check', sql`${table.indicator} IN ('ABSENCES', 'TARDINESS', 'GRADE_DECLINE', 'MISSED_ASSIGNMENTS')`),
  check('student_risk_rules_threshold_check', sql`${table.threshold} > 0`),
  check('student_risk_rules_window_days_check', sql`${table.windowDays} BETWEEN 1 AND 365`),
]);

export const messagingAttachmentDeletionJobs = pgTable('messaging_attachment_deletion_jobs', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  storageUrl: text('storage_url').notNull(),
  storageType: text('storage_type').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  lockedAt: timestamp('locked_at'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('messaging_attachment_deletion_jobs_created_idx').on(table.createdAt),
  index('messaging_attachment_deletion_jobs_lock_idx').on(table.lockedAt, table.createdAt),
]);
