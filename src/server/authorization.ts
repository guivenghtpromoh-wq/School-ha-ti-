import { db } from '../db/index.ts';
import {
  students,
  teachers,
  teacherAssignments,
  guardians,
  studentGuardians,
  assessments,
  conversationMembers,
  invoices,
  classes,
  subjects,
} from '../db/schema.ts';
import { eq, and } from 'drizzle-orm';
import { User } from '../types/index.ts';

/**
 * Authorization Matrix Helpers
 * Strictly verifies object-level permissions on the backend.
 * Never trust client-provided IDs or claims.
 */

export async function getTeacherForUser(userId: string, orgId: string) {
  const list = await db
    .select()
    .from(teachers)
    .where(and(eq(teachers.userId, userId), eq(teachers.organizationId, orgId)))
    .limit(1);
  return list[0] || null;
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
  const stdList = await db
    .select()
    .from(students)
    .where(and(eq(students.id, studentId), eq(students.organizationId, user.organizationId)))
    .limit(1);

  const student = stdList[0];
  if (!student) return false;

  if (user.role === 'DIRECTION') return true;

  if (user.role === 'ELEVE') {
    return student.userId === user.id;
  }

  if (user.role === 'PARENT') {
    return await requireParentChildAccess(user, studentId);
  }

  if (user.role === 'PROFESSEUR') {
    if (!student.classId) return false;
    return await requireTeacherClassAccess(user, student.classId);
  }

  return false;
}

/**
 * Verify that a parent is actively linked to a child in studentGuardians
 */
export async function requireParentChildAccess(user: User, studentId: string): Promise<boolean> {
  if (user.role === 'DIRECTION') {
    const std = await db.select().from(students).where(and(eq(students.id, studentId), eq(students.organizationId, user.organizationId))).limit(1);
    return std.length > 0;
  }
  if (user.role !== 'PARENT') return false;

  const guardian = await getGuardianForUser(user.id, user.organizationId);
  if (!guardian) return false;

  const link = await db
    .select()
    .from(studentGuardians)
    .where(and(
      eq(studentGuardians.organizationId, user.organizationId),
      eq(studentGuardians.guardianId, guardian.id),
      eq(studentGuardians.studentId, studentId)
    ))
    .limit(1);

  return link.length > 0;
}

/**
 * Verify that a teacher is officially assigned to teach a class
 */
export async function requireTeacherClassAccess(user: User, classId: string): Promise<boolean> {
  if (user.role === 'DIRECTION') {
    const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, user.organizationId))).limit(1);
    return cls.length > 0;
  }
  if (user.role !== 'PROFESSEUR') return false;

  const teacher = await getTeacherForUser(user.id, user.organizationId);
  if (!teacher) return false;

  const assignment = await db
    .select()
    .from(teacherAssignments)
    .where(and(
      eq(teacherAssignments.organizationId, user.organizationId),
      eq(teacherAssignments.teacherId, teacher.id),
      eq(teacherAssignments.classId, classId)
    ))
    .limit(1);

  return assignment.length > 0;
}

/**
 * Verify that a teacher is assigned to teach a specific subject in a specific class
 */
export async function requireTeacherSubjectAccess(user: User, classId: string, subjectId: string): Promise<boolean> {
  if (user.role === 'DIRECTION') {
    const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, user.organizationId))).limit(1);
    const sbj = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, user.organizationId))).limit(1);
    return cls.length > 0 && sbj.length > 0;
  }
  if (user.role !== 'PROFESSEUR') return false;

  const teacher = await getTeacherForUser(user.id, user.organizationId);
  if (!teacher) return false;

  const assignment = await db
    .select()
    .from(teacherAssignments)
    .where(and(
      eq(teacherAssignments.organizationId, user.organizationId),
      eq(teacherAssignments.teacherId, teacher.id),
      eq(teacherAssignments.classId, classId),
      eq(teacherAssignments.subjectId, subjectId)
    ))
    .limit(1);

  return assignment.length > 0;
}

/**
 * Verify assessment access
 * - DIRECTION: full access
 * - PROFESSEUR: owner/responsible teacher
 * - ELEVE: assessment belongs to student's class
 * - PARENT: assessment belongs to one of their children's classes
 */
export async function requireAssessmentAccess(user: User, assessmentId: string): Promise<boolean> {
  const asmList = await db
    .select()
    .from(assessments)
    .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, user.organizationId)))
    .limit(1);

  const asm = asmList[0];
  if (!asm) return false;

  if (user.role === 'DIRECTION') return true;

  if (user.role === 'PROFESSEUR') {
    const teacher = await getTeacherForUser(user.id, user.organizationId);
    return teacher ? asm.teacherId === teacher.id : false;
  }

  if (user.role === 'ELEVE') {
    const student = await getStudentForUser(user.id, user.organizationId);
    return student ? asm.classId === student.classId : false;
  }

  if (user.role === 'PARENT') {
    const guardian = await getGuardianForUser(user.id, user.organizationId);
    if (!guardian) return false;

    const links = await db
      .select({ classId: students.classId })
      .from(studentGuardians)
      .innerJoin(students, eq(students.id, studentGuardians.studentId))
      .where(and(
        eq(studentGuardians.organizationId, user.organizationId),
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
  if (user.role === 'PROFESSEUR') return false;
  if (user.role === 'DIRECTION') return true;

  if (!studentId) return true; // If general list request, filtered by caller

  if (user.role === 'ELEVE') {
    const student = await getStudentForUser(user.id, user.organizationId);
    return student ? student.id === studentId : false;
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
  const member = await db
    .select()
    .from(conversationMembers)
    .where(and(
      eq(conversationMembers.conversationId, conversationId),
      eq(conversationMembers.userId, user.id)
    ))
    .limit(1);

  return member.length > 0;
}
