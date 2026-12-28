import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  requireStudentAccess,
  requireParentChildAccess,
  requireTeacherClassAccess,
  requireTeacherSubjectAccess,
  requireAssessmentAccess,
  requireFinanceAccess,
  requireConversationMembership,
  requireDocumentAccess,
} from '../../src/server/authorization.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  students,
  teachers,
  guardians,
  studentGuardians,
  teacherAssignments,
  classes,
  classSubjects,
  subjects,
  academicYears,
  terms,
  assessments,
  conversations,
  conversationMembers,
  documents,
} from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import { User } from '../../src/types/index.ts';

describe('IDOR & Object-Level Access Control Security Invariants', () => {
  const orgA = 'org_idor_a';
  const orgB = 'org_idor_b';

  // Users in Org A
  const dirUserA: User = {
    id: 'usr_dir_a',
    organizationId: orgA,
    institutionalId: 'DIR-A',
    email: 'dir_a@test.ht',
    role: 'DIRECTION',
    fullName: 'Directeur A',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  const studentUserA1: User = {
    id: 'usr_std_a1',
    organizationId: orgA,
    institutionalId: 'ELV-A1',
    email: 'std_a1@test.ht',
    role: 'ELEVE',
    fullName: 'Eleve A1',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  const studentUserA2: User = {
    id: 'usr_std_a2',
    organizationId: orgA,
    institutionalId: 'ELV-A2',
    email: 'std_a2@test.ht',
    role: 'ELEVE',
    fullName: 'Eleve A2',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  const parentUserA1: User = {
    id: 'usr_par_a1',
    organizationId: orgA,
    institutionalId: 'PAR-A1',
    email: 'par_a1@test.ht',
    role: 'PARENT',
    fullName: 'Parent A1',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  const teacherUserA1: User = {
    id: 'usr_tch_a1',
    organizationId: orgA,
    institutionalId: 'TCH-A1',
    email: 'tch_a1@test.ht',
    role: 'PROFESSEUR',
    fullName: 'Prof A1',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  // User in Org B (Attacker cross-tenant)
  const dirUserB: User = {
    id: 'usr_dir_b',
    organizationId: orgB,
    institutionalId: 'DIR-B',
    email: 'dir_b@test.ht',
    role: 'DIRECTION',
    fullName: 'Directeur B',
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  beforeAll(async () => {
    await initDatabase();

    // 1. Seed Organizations
    await db.insert(organizations).values([
      { id: orgA, name: 'Ecole A', code: 'ECA', status: 'ACTIVE' },
      { id: orgB, name: 'Ecole B', code: 'ECB', status: 'ACTIVE' },
    ]).onConflictDoNothing();

    // Clean previous records for orgA and orgB
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, 'conv_1'));
    await db.delete(conversations).where(eq(conversations.organizationId, orgA));
    await db.delete(studentGuardians).where(eq(studentGuardians.organizationId, orgA));
    await db.delete(teacherAssignments).where(eq(teacherAssignments.organizationId, orgA));
    await db.delete(assessments).where(eq(assessments.organizationId, orgA));
    await db.delete(terms).where(eq(terms.academicYearId, 'ay_idor_a'));
    await db.delete(academicYears).where(eq(academicYears.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(teachers).where(eq(teachers.organizationId, orgA));
    await db.delete(guardians).where(eq(guardians.organizationId, orgA));
    await db.delete(classSubjects).where(eq(classSubjects.organizationId, orgA));
    await db.delete(classes).where(eq(classes.organizationId, orgA));
    await db.delete(subjects).where(eq(subjects.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgB));

    // 2. Insert Users
    await db.insert(users).values([
      {
        id: dirUserA.id,
        organizationId: dirUserA.organizationId,
        institutionalId: dirUserA.institutionalId,
        email: dirUserA.email,
        role: dirUserA.role,
        fullName: dirUserA.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
      {
        id: studentUserA1.id,
        organizationId: studentUserA1.organizationId,
        institutionalId: studentUserA1.institutionalId,
        email: studentUserA1.email,
        role: studentUserA1.role,
        fullName: studentUserA1.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
      {
        id: studentUserA2.id,
        organizationId: studentUserA2.organizationId,
        institutionalId: studentUserA2.institutionalId,
        email: studentUserA2.email,
        role: studentUserA2.role,
        fullName: studentUserA2.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
      {
        id: parentUserA1.id,
        organizationId: parentUserA1.organizationId,
        institutionalId: parentUserA1.institutionalId,
        email: parentUserA1.email,
        role: parentUserA1.role,
        fullName: parentUserA1.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
      {
        id: teacherUserA1.id,
        organizationId: teacherUserA1.organizationId,
        institutionalId: teacherUserA1.institutionalId,
        email: teacherUserA1.email,
        role: teacherUserA1.role,
        fullName: teacherUserA1.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
      {
        id: dirUserB.id,
        organizationId: dirUserB.organizationId,
        institutionalId: dirUserB.institutionalId,
        email: dirUserB.email,
        role: dirUserB.role,
        fullName: dirUserB.fullName,
        passwordHash: 'hash',
        isActive: true,
      },
    ]);

    // 3. Classes and Subjects
    await db.insert(classes).values([
      { id: 'cls_a_1', organizationId: orgA, name: 'Terminale A', level: 'Terminale' },
      { id: 'cls_a_2', organizationId: orgA, name: 'Terminale B', level: 'Terminale' },
    ]);

    await db.insert(subjects).values([
      { id: 'sbj_math', organizationId: orgA, name: 'Mathématiques', code: 'MATH' },
      { id: 'sbj_phys', organizationId: orgA, name: 'Physique', code: 'PHYS' },
    ]);
    await db.insert(classSubjects).values({
      id: 'cs_idor_a_math', organizationId: orgA, classId: 'cls_a_1',
      subjectId: 'sbj_math', maxScore: 100, coefficient: 1,
    });

    // 4. Students
    await db.insert(students).values([
      {
        id: 'std_rec_1',
        organizationId: orgA,
        userId: studentUserA1.id,
        matricule: 'ELV-A1',
        firstName: 'Jean',
        lastName: 'Eleve1',
        gender: 'M',
        birthDate: '2010-01-01',
        classId: 'cls_a_1',
      },
      {
        id: 'std_rec_2',
        organizationId: orgA,
        userId: studentUserA2.id,
        matricule: 'ELV-A2',
        firstName: 'Paul',
        lastName: 'Eleve2',
        gender: 'M',
        birthDate: '2010-02-02',
        classId: 'cls_a_2',
      },
    ]);

    // 5. Guardian & Link (Parent A1 is ONLY linked to Student 1)
    await db.insert(guardians).values([
      { id: 'grd_rec_1', organizationId: orgA, userId: parentUserA1.id, relationship: 'Père' },
    ]);
    await db.insert(studentGuardians).values([
      { id: 'sg_1', organizationId: orgA, guardianId: 'grd_rec_1', studentId: 'std_rec_1', isPrimary: true },
    ]);

    // 6. Teacher & Assignment (Teacher A1 ONLY teaches Math in Class 1)
    await db.insert(teachers).values([
      { id: 'tch_rec_1', organizationId: orgA, userId: teacherUserA1.id, matricule: 'TCH-A1', specialty: 'Mathématiques' },
    ]);
    await db.insert(teacherAssignments).values([
      { id: 'ta_1', organizationId: orgA, teacherId: 'tch_rec_1', classId: 'cls_a_1', subjectId: 'sbj_math' },
    ]);

    // 7. Academic Year, Term & Assessment
    await db.insert(academicYears).values({
      id: 'ay_idor_a',
      organizationId: orgA,
      name: '2026-2027',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      isCurrent: true,
      status: 'ACTIVE',
    });
    await db.insert(terms).values({
      id: 'trm_1',
      academicYearId: 'ay_idor_a',
      name: '1er Trimestre',
      termNumber: 1,
      startDate: '2026-09-01',
      endDate: '2026-12-15',
    });

    await db.insert(assessments).values([
      {
        id: 'asm_1',
        organizationId: orgA,
        classId: 'cls_a_1',
        subjectId: 'sbj_math',
        termId: 'trm_1',
        teacherId: 'tch_rec_1',
        title: 'Contrôle 1',
        date: '2026-10-15',
        maxScore: 100,
        weight: 1,
        status: 'PUBLISHED',
      },
    ]);

    // 8. Conversation & Member
    await db.insert(conversations).values([
      { id: 'conv_1', organizationId: orgA, isGroup: false },
    ]);
    await db.insert(documents).values({
      id: 'doc_student_lifecycle', organizationId: orgA, title: 'Document lié à l’élève',
      category: 'STUDENT', fileUrl: 'storage://private/student-lifecycle',
      studentId: 'std_rec_1', uploadedByUserId: studentUserA1.id,
    });
    await db.insert(conversationMembers).values([
      { id: 'cm_1', conversationId: 'conv_1', userId: studentUserA1.id },
      { id: 'cm_2', conversationId: 'conv_1', userId: parentUserA1.id },
    ]);
  });

  describe('Student Record Access IDOR Prevention', () => {
    it('should allow student to access their own record', async () => {
      const allowed = await requireStudentAccess(studentUserA1, 'std_rec_1');
      expect(allowed).toBe(true);
    });

    it('should block student from accessing another student record (IDOR)', async () => {
      const allowed = await requireStudentAccess(studentUserA1, 'std_rec_2');
      expect(allowed).toBe(false);
    });

    it('should allow parent to access their own child', async () => {
      const allowed = await requireStudentAccess(parentUserA1, 'std_rec_1');
      expect(allowed).toBe(true);
    });

    it('should block parent from accessing an unlinked child (IDOR)', async () => {
      const allowed = await requireStudentAccess(parentUserA1, 'std_rec_2');
      expect(allowed).toBe(false);
    });

    it('should block teacher from accessing student in a class they do not teach (IDOR)', async () => {
      // Teacher A1 teaches Class 1, Student 2 is in Class 2
      const allowed = await requireStudentAccess(teacherUserA1, 'std_rec_2');
      expect(allowed).toBe(false);
    });

    it('should allow teacher to access student in a class they teach', async () => {
      const allowed = await requireStudentAccess(teacherUserA1, 'std_rec_1');
      expect(allowed).toBe(true);
    });

    it('should block student, parent and teacher access after suspension and every final exit while preserving Direction history access', async () => {
      for (const status of ['SUSPENDED', 'TRANSFERRED', 'GRADUATED', 'ARCHIVED']) {
        await db.update(students).set({ status }).where(eq(students.id, 'std_rec_1'));
        expect(await requireStudentAccess(studentUserA1, 'std_rec_1')).toBe(false);
        expect(await requireStudentAccess(parentUserA1, 'std_rec_1')).toBe(false);
        expect(await requireStudentAccess(teacherUserA1, 'std_rec_1')).toBe(false);
        expect(await requireFinanceAccess(studentUserA1, 'std_rec_1')).toBe(false);
        expect(await requireFinanceAccess(parentUserA1, 'std_rec_1')).toBe(false);
        expect(await requireAssessmentAccess(studentUserA1, 'asm_1')).toBe(false);
        expect(await requireAssessmentAccess(parentUserA1, 'asm_1')).toBe(false);
        expect(await requireDocumentAccess(studentUserA1, 'doc_student_lifecycle')).toBe(false);
        expect(await requireDocumentAccess(parentUserA1, 'doc_student_lifecycle')).toBe(false);
        expect(await requireConversationMembership(studentUserA1, 'conv_1')).toBe(false);
        expect(await requireStudentAccess(dirUserA, 'std_rec_1')).toBe(true);
      }
      await db.update(students).set({ status: 'ENROLLED' }).where(eq(students.id, 'std_rec_1'));
    });

    it('should block user from another tenant even with DIRECTION role (Multi-tenant IDOR)', async () => {
      const allowed = await requireStudentAccess(dirUserB, 'std_rec_1');
      expect(allowed).toBe(false);
    });
  });

  describe('Finance Module IDOR & Access Control', () => {
    it('should strictly deny all finance access to teachers', async () => {
      const allowed = await requireFinanceAccess(teacherUserA1);
      expect(allowed).toBe(false);
    });

    it('should fail closed when a finance list has no student scope or tenant', async () => {
      expect(await requireFinanceAccess(studentUserA1)).toBe(false);
      expect(await requireFinanceAccess(parentUserA1)).toBe(false);
      expect(await requireFinanceAccess({ ...dirUserA, organizationId: null })).toBe(false);
    });

    it('should allow student to access their own invoice', async () => {
      const allowed = await requireFinanceAccess(studentUserA1, 'std_rec_1');
      expect(allowed).toBe(true);
    });

    it('should block student from accessing another student invoice (IDOR)', async () => {
      const allowed = await requireFinanceAccess(studentUserA1, 'std_rec_2');
      expect(allowed).toBe(false);
    });

    it('should allow parent to access linked child invoice', async () => {
      const allowed = await requireFinanceAccess(parentUserA1, 'std_rec_1');
      expect(allowed).toBe(true);
    });

    it('should block parent from accessing unlinked student invoice (IDOR)', async () => {
      const allowed = await requireFinanceAccess(parentUserA1, 'std_rec_2');
      expect(allowed).toBe(false);
    });
  });

  describe('Academic & Assessment IDOR Prevention', () => {
    it('should allow assigned teacher to access class and subject', async () => {
      const classAccess = await requireTeacherClassAccess(teacherUserA1, 'cls_a_1');
      const subjectAccess = await requireTeacherSubjectAccess(teacherUserA1, 'cls_a_1', 'sbj_math');
      expect(classAccess).toBe(true);
      expect(subjectAccess).toBe(true);
    });

    it('should block teacher from unassigned class or unassigned subject (IDOR)', async () => {
      const unassignedClass = await requireTeacherClassAccess(teacherUserA1, 'cls_a_2');
      const unassignedSubject = await requireTeacherSubjectAccess(teacherUserA1, 'cls_a_1', 'sbj_phys');
      expect(unassignedClass).toBe(false);
      expect(unassignedSubject).toBe(false);
    });

    it('should allow student to access assessment of their class', async () => {
      const allowed = await requireAssessmentAccess(studentUserA1, 'asm_1');
      expect(allowed).toBe(true);
    });

    it('should block student in another class from accessing assessment (IDOR)', async () => {
      const allowed = await requireAssessmentAccess(studentUserA2, 'asm_1');
      expect(allowed).toBe(false);
    });
  });

  describe('E2EE Conversation Membership IDOR Prevention', () => {
    it('should allow conversation members to access conversation', async () => {
      const allowedStd = await requireConversationMembership(studentUserA1, 'conv_1');
      const allowedPar = await requireConversationMembership(parentUserA1, 'conv_1');
      expect(allowedStd).toBe(true);
      expect(allowedPar).toBe(true);
    });

    it('should block non-member user from conversation (IDOR)', async () => {
      const allowed = await requireConversationMembership(studentUserA2, 'conv_1');
      expect(allowed).toBe(false);
    });

    it('should reject a foreign-tenant user even if a corrupt membership row exists', async () => {
      await db.insert(conversationMembers).values({
        id: 'cm_cross_tenant',
        conversationId: 'conv_1',
        userId: dirUserB.id,
      });
      const allowed = await requireConversationMembership(dirUserB, 'conv_1');
      expect(allowed).toBe(false);
    });
  });

  afterAll(async () => {
    for (const orgId of [orgA, orgB]) {
      await db.delete(conversationMembers);
      await db.delete(documents).where(eq(documents.organizationId, orgId));
      await db.delete(conversations).where(eq(conversations.organizationId, orgId));
      await db.delete(assessments).where(eq(assessments.organizationId, orgId));
      await db.delete(teacherAssignments).where(eq(teacherAssignments.organizationId, orgId));
      await db.delete(studentGuardians).where(eq(studentGuardians.organizationId, orgId));
      await db.delete(guardians).where(eq(guardians.organizationId, orgId));
      await db.delete(students).where(eq(students.organizationId, orgId));
      await db.delete(teachers).where(eq(teachers.organizationId, orgId));
      await db.delete(classSubjects).where(eq(classSubjects.organizationId, orgId));
      await db.delete(classes).where(eq(classes.organizationId, orgId));
      await db.delete(subjects).where(eq(subjects.organizationId, orgId));
      await db.delete(terms).where(eq(terms.academicYearId, 'ay_idor_1'));
      await db.delete(terms).where(eq(terms.academicYearId, 'ay_idor_a'));
      await db.delete(academicYears).where(eq(academicYears.organizationId, orgId));
      await db.delete(users).where(eq(users.organizationId, orgId));
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
  });
});
