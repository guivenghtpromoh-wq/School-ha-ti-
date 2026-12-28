import { db } from '../db/index.ts';
import {
  students,
  teachers,
  teacherAssignments,
  guardians,
  studentGuardians,
  assessments,
  conversationMembers,
  conversations,
  invoices,
  classes,
  subjects,
  classSubjects,
  documents,
  users,
  organizations,
  personnel,
  messages,
} from '../db/schema.ts';
import { eq, and, inArray, isNull, desc } from 'drizzle-orm';
import type { User } from '../types/index.ts';

export async function getTeacherForUser(userId: string, orgId: string) {
  const list = await db
    .select()
    .from(teachers)
    .where(and(eq(teachers.userId, userId), eq(teachers.organizationId, orgId)))
    .limit(1);
  const teacher = list[0];
  if (!teacher) return null;

  // Linked personnel records are authoritative for staff lifecycle. A suspended
  // or archived teacher must not retain access through an otherwise active login.
  if (teacher.personnelId) {
    const [activePersonnel] = await db.select({ id: personnel.id }).from(personnel).where(and(
      eq(personnel.id, teacher.personnelId),
      eq(personnel.organizationId, orgId),
      eq(personnel.userId, userId),
      eq(personnel.status, 'ACTIVE'),
    )).limit(1);
    if (!activePersonnel) return null;
  }
  return teacher;
}

export async function getGuardianForUser(userId: string, orgId: string) {
  const list = await db
    .select()
    .from(guardians)
    .where(and(eq(guardians.userId, userId), eq(guardians.organizationId, orgId)))
    .limit(1);
  return list[0] || null;
}

export async function getStudentForUser(userId: string, orgId: string) {
  const list = await db
    .select()
    .from(students)
    .where(and(eq(students.userId, userId), eq(students.organizationId, orgId)))
    .limit(1);
  return list[0] || null;
}

/**
 * Verify whether the current user has access to a specific student's record
 * - DIRECTION: full access within own tenant only
 * - PROFESSEUR: only if student belongs to one of their assigned classes
 * - ELEVE: only their own record
 * - PARENT: only their linked children in studentGuardians
 */
export async function requireStudentAccess(user: User, studentId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  const stdList = await db
    .select()
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.organizationId, orgId)))
    .limit(1);

  const student = stdList[0];
  if (!student) return false;

  if (user.role === 'DIRECTION') return true;

  if (user.role === 'ELEVE') {
    return student.userId === user.id && ['ENROLLED', 'ACTIVE'].includes(student.status);
  }

  if (user.role === 'PARENT') {
    return ['ENROLLED', 'ACTIVE'].includes(student.status) && await requireParentChildAccess(user, studentId);
  }

  if (user.role === 'PROFESSEUR') {
    if (!['ENROLLED', 'ACTIVE'].includes(student.status) || !student.classId) return false;
    return await requireTeacherClassAccess(user, student.classId);
  }

  return false;
}

/**
 * Verify that a parent is actively linked to a child in studentGuardians
 */
export async function requireParentChildAccess(user: User, studentId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  if (user.role === 'DIRECTION') {
    const std = await db.select().from(students).where(and(eq(students.id, studentId), eq(students.organizationId, orgId))).limit(1);
    return std.length > 0;
  }
  if (user.role !== 'PARENT') return false;

  const guardian = await getGuardianForUser(user.id, orgId);
  if (!guardian) return false;

  const link = await db
    .select({ id: studentGuardians.id })
    .from(studentGuardians)
    .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, orgId), eq(studentGuardians.organizationId, orgId)))
    .where(and(
      eq(studentGuardians.organizationId, orgId),
      eq(students.organizationId, orgId),
      eq(studentGuardians.guardianId, guardian.id),
      eq(studentGuardians.studentId, studentId),
      inArray(students.status, ['ENROLLED', 'ACTIVE']),
    ))
    .limit(1);

  return link.length > 0;
}

/**
 * Verify that a teacher is officially assigned to teach a class
 */
export async function requireTeacherClassAccess(user: User, classId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  if (user.role === 'DIRECTION') {
    const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    return cls.length > 0;
  }
  if (user.role !== 'PROFESSEUR') return false;

  const assignedClassIds = await getTeacherAssignedClassIds(user.id, orgId);
  return assignedClassIds.includes(classId);
}

/**
 * Verify that a teacher is assigned to teach a specific subject in a specific class
 */
export async function requireTeacherSubjectAccess(user: User, classId: string, subjectId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  if (user.role === 'DIRECTION') {
    const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    const sbj = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1);
    return cls.length > 0 && sbj.length > 0;
  }
  if (user.role !== 'PROFESSEUR') return false;

  const teacher = await getTeacherForUser(user.id, orgId);
  if (!teacher) return false;

  const assignment = await db
    .select({ teacherId: teacherAssignments.teacherId })
    .from(teacherAssignments)
    .innerJoin(classes, and(eq(classes.id, teacherAssignments.classId), eq(classes.organizationId, orgId)))
    .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
    .innerJoin(classSubjects, and(
      eq(classSubjects.organizationId, teacherAssignments.organizationId),
      eq(classSubjects.classId, teacherAssignments.classId),
      eq(classSubjects.subjectId, teacherAssignments.subjectId),
    ))
    .where(and(
      eq(teacherAssignments.organizationId, orgId),
      eq(classes.organizationId, orgId),
      eq(subjects.organizationId, orgId),
      eq(teacherAssignments.classId, classId),
      eq(teacherAssignments.subjectId, subjectId)
    ))
    .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
    .limit(1);

  return assignment[0]?.teacherId === teacher.id;
}

/**
 * Verify assessment access
 * - DIRECTION: full access
 * - PROFESSEUR: owner/responsible teacher
 * - ELEVE: assessment belongs to student's class
 * - PARENT: assessment belongs to one of their children's classes
 */
export async function requireAssessmentAccess(user: User, assessmentId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  const asmList = await db
    .select()
    .from(assessments)
    .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId)))
    .limit(1);

  const asm = asmList[0];
  if (!asm) return false;

  if (user.role === 'DIRECTION') return true;

  if (user.role === 'PROFESSEUR') {
    const teacher = await getTeacherForUser(user.id, orgId);
    if (!teacher || asm.teacherId !== teacher.id) return false;
    return requireTeacherSubjectAccess(user, asm.classId, asm.subjectId);
  }

  if (user.role === 'ELEVE') {
    const student = await getStudentForUser(user.id, orgId);
    return student ? ['ENROLLED', 'ACTIVE'].includes(student.status) && asm.classId === student.classId : false;
  }

  if (user.role === 'PARENT') {
    const guardian = await getGuardianForUser(user.id, orgId);
    if (!guardian) return false;

    const links = await db
      .select({ classId: students.classId })
      .from(studentGuardians)
      .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, orgId), eq(studentGuardians.organizationId, orgId)))
      .where(and(
        eq(studentGuardians.organizationId, orgId),
        eq(students.organizationId, orgId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
        eq(studentGuardians.guardianId, guardian.id)
      ));

    return links.some((l: { classId: string | null }) => l.classId === asm.classId);
  }

  return false;
}

/**
 * Finance access control:
 * - PROFESSEUR: strictly forbidden (always false)
 * - DIRECTION: administrative full access
 * - ELEVE: only own invoices
 * - PARENT: only linked children's invoices
 */
export async function requireFinanceAccess(user: User, studentId?: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  if (user.role === 'PROFESSEUR') return false;
  // COMPTABILITE reaches this helper only after the finance permission middleware.
  if (user.role === 'DIRECTION' || user.role === 'COMPTABILITE') return true;

  // A list request without an explicit student scope must fail closed.
  // Callers that need a list must first derive an authorized student ID set.
  if (!studentId) return false;

  if (user.role === 'ELEVE') {
    const student = await getStudentForUser(user.id, orgId);
    return student
      ? student.id === studentId && ['ENROLLED', 'ACTIVE'].includes(student.status)
      : false;
  }

  if (user.role === 'PARENT') {
    return await requireParentChildAccess(user, studentId);
  }

  return false;
}

/**
 * Verify conversation membership for E2EE messaging
 */
export async function requireConversationMembership(user: User, conversationId: string): Promise<boolean> {
  if (!user.organizationId || !user.isActive) return false;
  if (user.role === 'ELEVE') {
    const student = await getStudentForUser(user.id, user.organizationId);
    if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) return false;
  }
  if (user.role === 'PROFESSEUR' && !await getTeacherForUser(user.id, user.organizationId)) return false;

  const member = await db
    .select({ id: conversationMembers.id })
    .from(conversationMembers)
    .innerJoin(conversations, and(eq(conversations.id, conversationMembers.conversationId), eq(conversations.organizationId, user.organizationId)))
    .where(and(
      eq(conversationMembers.conversationId, conversationId),
      eq(conversationMembers.userId, user.id),
      eq(conversations.organizationId, user.organizationId),
    ))
    .limit(1);

  return member.length > 0;
}

export interface MessageRelayPayload {
  type: 'NEW_MESSAGE';
  recipientId: string;
  conversationId: string;
  messageId: string;
}

const RELAY_ID_MAX = 160;
const isRelayId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= RELAY_ID_MAX;

/**
 * Authorizes a realtime NEW_MESSAGE relay (WebSocket) and returns the only fields allowed
 * to be forwarded, or null. Never trusts client-provided ids:
 * - the conversation belongs to the sender's organization;
 * - sender and recipient are distinct members of that conversation;
 * - the recipient is an active user of the same organization;
 * - the message exists in that conversation and was written by the sender.
 */
export async function authorizeMessageRelay(
  senderId: string,
  senderOrgId: string,
  raw: Record<string, unknown>,
): Promise<MessageRelayPayload | null> {
  const { recipientId, conversationId, messageId } = raw;
  if (!senderId || !senderOrgId) return null;
  if (!isRelayId(recipientId) || !isRelayId(conversationId) || !isRelayId(messageId)) return null;
  if (recipientId === senderId) return null;

  const [conversation] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, senderOrgId)))
    .limit(1);
  if (!conversation) return null;

  const members = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(and(
      eq(conversationMembers.conversationId, conversationId),
      inArray(conversationMembers.userId, [senderId, recipientId]),
      isNull(conversationMembers.removedAt),
    ));
  const memberIds = new Set(members.map((m) => m.userId));
  if (!memberIds.has(senderId) || !memberIds.has(recipientId)) return null;

  const [recipient] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, recipientId), eq(users.organizationId, senderOrgId), eq(users.isActive, true)))
    .limit(1);
  if (!recipient) return null;

  const [message] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(
      eq(messages.id, messageId),
      eq(messages.conversationId, conversationId),
      eq(messages.senderId, senderId),
    ))
    .limit(1);
  if (!message) return null;

  return { type: 'NEW_MESSAGE', recipientId, conversationId, messageId };
}

/**
 * Get all class IDs assigned to a teacher
 */
export async function getTeacherCurrentAssignments(userId: string, orgId: string): Promise<Array<{ classId: string; subjectId: string }>> {
  const teacher = await getTeacherForUser(userId, orgId);
  if (!teacher) return [];

  const assignments = await db
    .select({
      classId: teacherAssignments.classId,
      subjectId: teacherAssignments.subjectId,
      teacherId: teacherAssignments.teacherId,
      createdAt: teacherAssignments.createdAt,
    })
    .from(teacherAssignments)
    .innerJoin(classes, and(eq(classes.id, teacherAssignments.classId), eq(classes.organizationId, orgId)))
    .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
    .innerJoin(classSubjects, and(
      eq(classSubjects.organizationId, teacherAssignments.organizationId),
      eq(classSubjects.classId, teacherAssignments.classId),
      eq(classSubjects.subjectId, teacherAssignments.subjectId),
    ))
    .where(and(
      eq(teacherAssignments.organizationId, orgId),
      eq(classes.organizationId, orgId),
    ))
    .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id));

  const latestByClassSubject = new Map<string, typeof assignments[number]>();
  for (const assignment of assignments) {
    const key = `${assignment.classId}:${assignment.subjectId}`;
    if (!latestByClassSubject.has(key)) latestByClassSubject.set(key, assignment);
  }
  return [...latestByClassSubject.values()]
    .filter(assignment => assignment.teacherId === teacher.id)
    .map(({ classId, subjectId }) => ({ classId, subjectId }));
}

export async function getTeacherAssignedClassIds(userId: string, orgId: string): Promise<string[]> {
  return Array.from(new Set((await getTeacherCurrentAssignments(userId, orgId)).map(assignment => assignment.classId)));
}

export async function getTeacherAssignedSubjectIds(userId: string, orgId: string): Promise<string[]> {
  return Array.from(new Set((await getTeacherCurrentAssignments(userId, orgId)).map(assignment => assignment.subjectId)));
}

/**
 * Get all student IDs linked to a guardian
 */
export async function getGuardianChildrenIds(userId: string, orgId: string): Promise<string[]> {
  const guardian = await getGuardianForUser(userId, orgId);
  if (!guardian) return [];

  const links = await db
    .select({ studentId: studentGuardians.studentId })
    .from(studentGuardians)
    .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, orgId), eq(studentGuardians.organizationId, orgId)))
    .where(and(
      eq(studentGuardians.organizationId, orgId),
      eq(students.organizationId, orgId),
      eq(studentGuardians.guardianId, guardian.id)
    ));

  return Array.from(new Set(links.map((l: { studentId: string }) => l.studentId)));
}

/**
 * Verify document access control
 * - DIRECTION: full access within tenant
 * - ELEVE: only own documents (or studentId matches their student record)
 * - PARENT: only documents where studentId matches one of their children
 * - PROFESSEUR: documents they uploaded, or student belongs to assigned class
 */
export async function requireDocumentAccess(user: User, documentId: string): Promise<boolean> {
  if (!user.organizationId) return false;
  const orgId = user.organizationId;

  const docList = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, orgId)))
    .limit(1);

  const doc = docList[0];
  if (!doc) return false;

  if (user.role === 'DIRECTION') return true;

  // A linked document inherits the student's lifecycle restrictions,
  // including when the requester originally uploaded the file.
  if (doc.studentId) return await requireStudentAccess(user, doc.studentId);

  if (doc.uploadedByUserId === user.id) return true;

  // If general document without studentId:
  // Teachers can access general documents
  if (user.role === 'PROFESSEUR') return true;

  return false;
}
