import { pgTable, text, integer, timestamp, boolean, doublePrecision, numeric, unique, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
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
  gender: text('gender').notNull(), // 'M' | 'F'
  birthDate: text('birth_date').notNull(),
  classId: text('class_id').references(() => classes.id),
  status: text('status').default('ENROLLED').notNull(), // 'ENROLLED' | 'SUSPENDED' | 'TRANSFERRED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
});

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
  teacherId: text('teacher_id').references(() => teachers.id).notNull(),
  date: text('date').notNull(), // "YYYY-MM-DD"
  status: text('status').default('COMPLETED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendanceRecords = pgTable('attendance_records', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => attendanceSessions.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  status: text('status').notNull(), // 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'
  note: text('note').default(''),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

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
});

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
});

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
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'ENROLLED'
  notes: text('notes').default(''),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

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

// 23. SOCIAL FEED (Publications, Reactions, Follows)
export const posts = pgTable('posts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  groupId: text('group_id').references(() => groups.id),
  authorId: text('author_id').references(() => users.id).notNull(),
  content: text('content').notNull(),
  mediaUrl: text('media_url').default(''),
  mediaType: text('media_type').default('TEXT').notNull(), // 'TEXT' | 'PHOTO' | 'VIDEO' | 'POLL'
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'FLAGGED' | 'REMOVED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  groupFeedLookup: index('posts_group_created_idx').on(table.groupId, table.createdAt),
  globalFeedLookup: index('posts_feed_created_idx').on(table.createdAt, table.id),
}));

export const socialPolls = pgTable('social_polls', {
  id: text('id').primaryKey(),
  postId: text('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull().unique(),
  question: text('question').notNull(),
  endsAt: timestamp('ends_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const socialPollOptions = pgTable('social_poll_options', {
  id: text('id').primaryKey(),
  pollId: text('poll_id').references(() => socialPolls.id, { onDelete: 'cascade' }).notNull(),
  label: text('label').notNull(),
  position: integer('position').default(0).notNull(),
}, (table) => ({
  pollPositionLookup: index('social_poll_options_position_idx').on(table.pollId, table.position),
}));

export const socialPollVotes = pgTable('social_poll_votes', {
  id: text('id').primaryKey(),
  pollId: text('poll_id').references(() => socialPolls.id, { onDelete: 'cascade' }).notNull(),
  optionId: text('option_id').references(() => socialPollOptions.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  pollUserUnique: uniqueIndex('social_poll_votes_poll_user_unique').on(table.pollId, table.userId),
  pollOptionLookup: index('social_poll_votes_option_idx').on(table.pollId, table.optionId),
}));

export const comments = pgTable('comments', {
  id: text('id').primaryKey(),
  postId: text('post_id').references(() => posts.id).notNull(),
  authorId: text('author_id').references(() => users.id).notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  postCreatedLookup: index('comments_post_created_idx').on(table.postId, table.createdAt, table.id),
}));

export const reactions = pgTable('reactions', {
  id: text('id').primaryKey(),
  postId: text('post_id').references(() => posts.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  reactionType: text('reaction_type').default('LIKE').notNull(), // 'LIKE' | 'LOVE' | 'APPLAUD'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  postUserUnique: uniqueIndex('social_reactions_post_user_unique').on(table.postId, table.userId),
}));

export const follows = pgTable('follows', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  followerId: text('follower_id').references(() => users.id).notNull(),
  followingId: text('following_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  followerFollowingUnique: uniqueIndex('follows_follower_following_unique').on(table.followerId, table.followingId),
  followerLookup: index('follows_follower_idx').on(table.followerId, table.createdAt),
  followingLookup: index('follows_following_idx').on(table.followingId, table.createdAt),
  noSelfFollow: check('follows_not_self', sql`${table.followerId} <> ${table.followingId}`),
}));

export const socialBlocks = pgTable('social_blocks', {
  id: text('id').primaryKey(),
  blockerId: text('blocker_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  blockedId: text('blocked_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  blockerBlockedUnique: uniqueIndex('social_blocks_blocker_blocked_unique').on(table.blockerId, table.blockedId),
  blockerLookup: index('social_blocks_blocker_idx').on(table.blockerId, table.createdAt),
  blockedLookup: index('social_blocks_blocked_idx').on(table.blockedId, table.createdAt),
  noSelfBlock: check('social_blocks_not_self', sql`${table.blockerId} <> ${table.blockedId}`),
}));

export const socialCollections = pgTable('social_collections', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  visibility: text('visibility').default('PRIVATE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  ownerLookup: index('social_collections_owner_idx').on(table.ownerId, table.updatedAt),
  ownerNameUnique: uniqueIndex('social_collections_owner_name_unique').on(table.ownerId, table.name),
  visibilityCheck: check('social_collections_visibility_check', sql`${table.visibility} in ('PRIVATE','PUBLIC')`),
}));

export const socialCollectionPosts = pgTable('social_collection_posts', {
  id: text('id').primaryKey(),
  collectionId: text('collection_id').references(() => socialCollections.id, { onDelete: 'cascade' }).notNull(),
  postId: text('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  addedAt: timestamp('added_at').defaultNow().notNull(),
}, (table) => ({
  collectionPostUnique: uniqueIndex('social_collection_posts_unique').on(table.collectionId, table.postId),
  collectionOrder: index('social_collection_posts_order_idx').on(table.collectionId, table.addedAt),
}));

export const socialReports = pgTable('social_reports', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  reporterId: text('reporter_id').references(() => users.id).notNull(),
  postId: text('post_id').references(() => posts.id).notNull(),
  reason: text('reason').notNull(),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'RESOLVED' | 'DISMISSED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 24. GROUPS
export const groups = pgTable('groups', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  imageUrl: text('image_url').default(''),
  visibility: text('visibility').default('PUBLIC').notNull(),
  creatorId: text('creator_id').references(() => users.id).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const groupMembers = pgTable('group_members', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => groups.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  role: text('role').default('MEMBER').notNull(), // 'ADMIN' | 'MODERATOR' | 'MEMBER'
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

// 25. E2EE MESSAGING
export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  isGroup: boolean('is_group').default(false).notNull(),
  name: text('name').default(''),
  groupId: text('group_id').references(() => groups.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const conversationMembers = pgTable('conversation_members', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => conversations.id).notNull(),
  senderId: text('sender_id').references(() => users.id).notNull(),
  ciphertext: text('ciphertext').notNull(), // Encrypted payload in base64
  iv: text('iv').notNull(),                 // 12-byte IV in base64
  senderPublicKey: text('sender_public_key').notNull(), // Sender ECDH public key JWK
  attachmentUrl: text('attachment_url').default(''),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 25B. CAMPUSLINK PRIVATE MESSAGING (isolated from school administrative conversations)
export const socialConversations = pgTable('social_conversations', {
  id: text('id').primaryKey(),
  directKey: text('direct_key').notNull().unique(),
  conversationType: text('conversation_type').default('DIRECT').notNull(),
  title: text('title').default('').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const socialConversationMembers = pgTable('social_conversation_members', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => socialConversations.id).notNull(),
  userId: text('user_id').references(() => users.id).notNull(),
  lastReadAt: timestamp('last_read_at'),
  role: text('role').default('MEMBER').notNull(),
  leftAt: timestamp('left_at'),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
}, (table) => ({
  conversationUserUnique: unique('social_conversation_members_conversation_user_unique').on(table.conversationId, table.userId),
}));

export const socialMessages = pgTable('social_messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => socialConversations.id).notNull(),
  senderId: text('sender_id').references(() => users.id).notNull(),
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  senderPublicKey: text('sender_public_key').notNull(),
  encryptedPayloads: text('encrypted_payloads').default('').notNull(),
  encryptionVersion: text('encryption_version').default('E2EE_V1').notNull(),
  attachmentUrl: text('attachment_url').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const socialMessageAttachments = pgTable('social_message_attachments', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => socialConversations.id).notNull(),
  messageId: text('message_id').references(() => socialMessages.id),
  uploadedByUserId: text('uploaded_by_user_id').references(() => users.id).notNull(),
  storageKey: text('storage_key').notNull(),
  storageType: text('storage_type').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const socialCalls = pgTable('social_calls', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').references(() => socialConversations.id).notNull(),
  callerId: text('caller_id').references(() => users.id).notNull(),
  calleeId: text('callee_id').references(() => users.id).notNull(),
  callType: text('call_type').notNull(),
  status: text('status').default('INITIATED').notNull(),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
});

// 26. CALLS (WebRTC Audio & Video)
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
});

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
  organizationYearNumberUnique: unique('fee_installments_org_year_number_unique').on(table.organizationId, table.academicYearId, table.installmentNumber),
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
});

export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  invoiceId: text('invoice_id').references(() => invoices.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  cashSessionId: text('cash_session_id').references(() => cashSessions.id),
  cashierId: text('cashier_id').references(() => users.id).notNull(),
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
  paymentDate: text('payment_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
});

export const transportRoutes = pgTable('transport_routes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  vehicleId: text('vehicle_id').references(() => transportVehicles.id),
  name: text('name').notNull(), // e.g. "Ligne Pétion-Ville - Centre-Ville"
  stops: text('stops').notNull(),
  scheduleTime: text('schedule_time').notNull(),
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
  priority: text('priority').default('MEDIUM').notNull(), // 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
  assignedTo: text('assigned_to').default(''),
  cost: numeric('cost', { precision: 12, scale: 2 }).default('0.00'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const disciplineIncidents = pgTable('discipline_incidents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  studentId: text('student_id').references(() => students.id).notNull(),
  reportedByUserId: text('reported_by_user_id').references(() => users.id).notNull(),
  incidentDate: text('incident_date').notNull(),
  description: text('description').notNull(),
  severity: text('severity').notNull(), // 'MINOR' | 'MODERATE' | 'MAJOR' | 'CRITICAL'
  sanction: text('sanction').default(''),
  status: text('status').default('RECORDED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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


// CampusLink community collaboration: requests, shared files and events.
export const groupJoinRequests = pgTable('group_join_requests', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => groups.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  status: text('status').default('PENDING').notNull(),
  reviewedByUserId: text('reviewed_by_user_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  groupUserUnique: unique('group_join_requests_group_user_unique').on(table.groupId, table.userId),
  groupStatusIndex: index('group_join_requests_group_status_idx').on(table.groupId, table.status, table.createdAt),
}));

export const groupInvitations = pgTable('group_invitations', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => groups.id, { onDelete: 'cascade' }).notNull(),
  inviteeId: text('invitee_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  invitedByUserId: text('invited_by_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'ACCEPTED' | 'DECLINED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  respondedAt: timestamp('responded_at'),
}, (table) => ({
  groupInviteeUnique: unique('group_invitations_group_invitee_unique').on(table.groupId, table.inviteeId),
  inviteeStatusIndex: index('group_invitations_invitee_status_idx').on(table.inviteeId, table.status, table.createdAt),
}));

export const groupFiles = pgTable('group_files', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => groups.id, { onDelete: 'cascade' }).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  uploadedByUserId: text('uploaded_by_user_id').references(() => users.id).notNull(),
  fileName: text('file_name').notNull(),
  storageKey: text('storage_key').notNull(),
  storageType: text('storage_type').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  groupCreatedIndex: index('group_files_group_created_idx').on(table.groupId, table.createdAt),
}));

export const groupEvents = pgTable('group_events', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => groups.id, { onDelete: 'cascade' }).notNull(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id).notNull(),
  title: text('title').notNull(),
  description: text('description').default(''),
  location: text('location').default(''),
  timezone: text('timezone').default('America/Port-au-Prince').notNull(),
  startsAt: timestamp('starts_at').notNull(),
  endsAt: timestamp('ends_at').notNull(),
  status: text('status').default('ACTIVE').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  groupStartsIndex: index('group_events_group_starts_idx').on(table.groupId, table.startsAt),
}));

// CampusLink Stories: short-lived media shared inside one active school community.
export const campusLinkStories = pgTable('campuslink_stories', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id, { onDelete: 'cascade' }).notNull(),
  authorId: text('author_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  mediaType: text('media_type').notNull(), // 'PHOTO' | 'VIDEO'
  storageKey: text('storage_key').notNull(),
  storageType: text('storage_type').notNull(), // 'S3' | 'LOCAL'
  contentType: text('content_type').notNull(),
  caption: text('caption').default('').notNull(),
  audience: text('audience').default('CAMPUSLINK').notNull(), // 'CAMPUSLINK' | 'SCHOOL' | 'PRIVATE'
  status: text('status').default('ACTIVE').notNull(), // 'ACTIVE' | 'REMOVED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
}, (table) => ({
  organizationExpiryIndex: index('campuslink_stories_org_expiry_idx').on(table.organizationId, table.expiresAt, table.createdAt),
  authorIndex: index('campuslink_stories_author_idx').on(table.authorId, table.createdAt),
}));

export const campusLinkStoryViews = pgTable('campuslink_story_views', {
  id: text('id').primaryKey(),
  storyId: text('story_id').references(() => campusLinkStories.id, { onDelete: 'cascade' }).notNull(),
  viewerId: text('viewer_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  viewedAt: timestamp('viewed_at').defaultNow().notNull(),
}, (table) => ({
  storyViewerUnique: unique('campuslink_story_views_story_viewer_unique').on(table.storyId, table.viewerId),
  storyViewedIndex: index('campuslink_story_views_story_viewed_idx').on(table.storyId, table.viewedAt),
}));
export const campusLinkStoryReactions = pgTable('campuslink_story_reactions', {
  id: text('id').primaryKey(),
  storyId: text('story_id').references(() => campusLinkStories.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  reactionType: text('reaction_type').notNull(), // 'LIKE' | 'LOVE' | 'APPLAUD'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  storyUserUnique: unique('campuslink_story_reactions_story_user_unique').on(table.storyId, table.userId),
  storyReactionIndex: index('campuslink_story_reactions_story_idx').on(table.storyId, table.reactionType),
}));

export const campusLinkStoryReplies = pgTable('campuslink_story_replies', {
  id: text('id').primaryKey(),
  storyId: text('story_id').references(() => campusLinkStories.id, { onDelete: 'cascade' }).notNull(),
  senderId: text('sender_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  isRead: boolean('is_read').default(false).notNull(),
}, (table) => ({
  storyReplyIndex: index('campuslink_story_replies_story_idx').on(table.storyId, table.createdAt),
  senderReplyIndex: index('campuslink_story_replies_sender_idx').on(table.senderId, table.createdAt),
}));


export const groupEventRsvps = pgTable('group_event_rsvps', {
  id: text('id').primaryKey(),
  eventId: text('event_id').references(() => groupEvents.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  status: text('status').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  eventUserUnique: unique('group_event_rsvps_event_user_unique').on(table.eventId, table.userId),
}));


// CampusLink Studio: one private, cross-device text composer draft per member.
export const campusLinkStudioDrafts = pgTable('campuslink_studio_drafts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  ownerUnique: uniqueIndex('campuslink_studio_drafts_owner_unique').on(table.ownerId),
  updatedLookup: index('campuslink_studio_drafts_updated_idx').on(table.updatedAt),
}));

// CampusLink Studio library: individually managed drafts, private to their author.
export const campusLinkStudioSavedDrafts = pgTable('campuslink_studio_saved_drafts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id).notNull(),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  content: text('content').default('').notNull(),
  mediaKind: text('media_kind').default('TEXT').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  ownerUpdated: index('campuslink_studio_saved_owner_updated_idx').on(table.ownerId, table.updatedAt),
  organizationLookup: index('campuslink_studio_saved_org_idx').on(table.organizationId),
}));
 
// CampusLink notification preferences: muted social notification types per member and institution.
export const campusLinkNotificationPreferences = pgTable('campuslink_notification_preferences', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').references(() => organizations.id, { onDelete: 'cascade' }).notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  mutedTypes: text('muted_types').default('[]').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  memberUnique: uniqueIndex('campuslink_notification_preferences_member_unique').on(table.organizationId, table.userId),
}));
