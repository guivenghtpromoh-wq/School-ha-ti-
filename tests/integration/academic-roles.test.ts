import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  academicYears,
  documents,
  assignments,
  assessments,
  attendanceRecords,
  attendanceSessions,
  classes,
  classSubjects,
  courses,
  virtualClassAttendance,
  virtualClassSessions,
  grades,
  reportCards,
  guardians,
  organizations,
  studentGuardians,
  students,
  subjects,
  teacherAssignments,
  timetables,
  teachers,
  terms,
  users,
  personnel,
  personnelPermissions,
  sessions,
  auditLogs,
  studentSupportPlans,
  studentSupportGoals,
  studentSupportActions,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

const ids = {
  org: 'academic_roles_org',
  year: 'academic_roles_year',
  term: 'academic_roles_term',
  class: 'academic_roles_class',
  subject: 'academic_roles_subject',
  direction: 'academic_roles_direction',
  teacherUser: 'academic_roles_teacher_user',
  studentUserA: 'academic_roles_student_user_a',
  studentUserB: 'academic_roles_student_user_b',
  outsiderUser: 'academic_roles_outsider_user',
  parentUser: 'academic_roles_parent_user',
  teacher: 'academic_roles_teacher',
  teacherPersonnel: 'academic_roles_teacher_personnel',
  studentA: 'academic_roles_student_a',
  studentB: 'academic_roles_student_b',
  outsiderStudent: 'academic_roles_outsider_student',
  guardian: 'academic_roles_guardian',
  assignment: 'academic_roles_assignment',
  publishedAssessment: 'academic_roles_published_assessment',
  draftAssessment: 'academic_roles_draft_assessment',
  attendance: 'academic_roles_attendance',
  course: 'academic_roles_course',
  virtualSession: 'academic_roles_virtual_session',
};

describe('Academic role access with isolated school records', () => {
  let app: any;
  let directionToken: string;
  let teacherToken: string;
  let studentToken: string;
  let parentToken: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values({
      id: ids.org, name: 'Établissement de test académique', code: 'ACR',
      status: 'ACTIVE',
    }).onConflictDoNothing();

    await db.insert(users).values([
      { id: ids.direction, organizationId: ids.org, institutionalId: 'DIR-ACR', email: 'direction.acr@test.ht', passwordHash: 'test_hash', role: 'DIRECTION', fullName: 'Direction ACR', phone: '', isActive: true },
      { id: ids.teacherUser, organizationId: ids.org, institutionalId: 'PROF-ACR', email: 'teacher.acr@test.ht', passwordHash: 'test_hash', role: 'PROFESSEUR', fullName: 'Professeur ACR', phone: '', isActive: true },
      { id: ids.studentUserA, organizationId: ids.org, institutionalId: 'ELE-ACR-A', email: 'student.a.acr@test.ht', passwordHash: 'test_hash', role: 'ELEVE', fullName: 'Élève ACR A', phone: '', isActive: true },
      { id: ids.studentUserB, organizationId: ids.org, institutionalId: 'ELE-ACR-B', email: 'student.b.acr@test.ht', passwordHash: 'test_hash', role: 'ELEVE', fullName: 'Élève ACR B', phone: '', isActive: true },
      { id: ids.outsiderUser, organizationId: ids.org, institutionalId: 'ELE-ACR-X', email: 'student.x.acr@test.ht', passwordHash: 'test_hash', role: 'ELEVE', fullName: 'Élève ACR X', phone: '', isActive: true },
      { id: ids.parentUser, organizationId: ids.org, institutionalId: 'PAR-ACR', email: 'parent.acr@test.ht', passwordHash: 'test_hash', role: 'PARENT', fullName: 'Parent ACR', phone: '', isActive: true },
    ]).onConflictDoNothing();

    await seedDirectionPersonnelPermissions(ids.org, ids.direction, [
      'academic.assessments.manage',
      'academic.assessments.read',
      'academic.report_cards.manage',
      'student.support.read',
      'student.support.manage',
    ]);
    const [direction] = await db.select().from(users).where(eq(users.id, ids.direction)).limit(1);
    const [teacherUser] = await db.select().from(users).where(eq(users.id, ids.teacherUser)).limit(1);
    const [studentUser] = await db.select().from(users).where(eq(users.id, ids.studentUserA)).limit(1);
    const [parentUser] = await db.select().from(users).where(eq(users.id, ids.parentUser)).limit(1);
    directionToken = await createSession(direction);
    teacherToken = await createSession(teacherUser);
    studentToken = await createSession(studentUser);
    parentToken = await createSession(parentUser);

    await db.insert(academicYears).values({
      id: ids.year, organizationId: ids.org, name: '2026-2027',
      startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true, status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(terms).values({
      id: ids.term, academicYearId: ids.year, name: 'Premier trimestre',
      termNumber: 1, startDate: '2026-09-01', endDate: '2026-12-20',
    }).onConflictDoNothing();
    await db.insert(classes).values({
      id: ids.class, organizationId: ids.org, name: '9e ACR', level: 'Fondamental', section: 'A',
    }).onConflictDoNothing();
    await db.insert(subjects).values({
      id: ids.subject, organizationId: ids.org, name: 'Mathématiques ACR', code: 'MATH-ACR', coefficient: 2,
    }).onConflictDoNothing();
    await db.insert(classSubjects).values({
      id: 'academic_roles_class_subject', organizationId: ids.org, classId: ids.class,
      subjectId: ids.subject, maxScore: 20, coefficient: 2,
    }).onConflictDoNothing();
    await db.insert(personnel).values({
      id: ids.teacherPersonnel,
      organizationId: ids.org,
      userId: ids.teacherUser,
      matricule: 'T-ACR-01',
      firstName: 'Professeur',
      lastName: 'ACR',
      gender: 'M',
      functionTitle: 'Professeur de mathématiques',
      status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(teachers).values({
      id: ids.teacher, organizationId: ids.org, userId: ids.teacherUser, personnelId: ids.teacherPersonnel,
      matricule: 'T-ACR-01', specialty: 'Mathématiques',
    }).onConflictDoNothing();
    await db.insert(teacherAssignments).values({
      id: ids.assignment, organizationId: ids.org, teacherId: ids.teacher,
      subjectId: ids.subject, classId: ids.class,
    }).onConflictDoNothing();
    await db.insert(courses).values({
      id: ids.course, organizationId: ids.org, classId: ids.class, subjectId: ids.subject,
      teacherId: ids.teacher, title: 'Cours de mathématiques', description: 'Cours de test', status: 'PUBLISHED',
    }).onConflictDoNothing();
    await db.insert(virtualClassSessions).values({
      id: ids.virtualSession, organizationId: ids.org, courseId: ids.course, classId: ids.class,
      teacherId: ids.teacher, title: 'Séance virtuelle de test', scheduledAt: new Date('2027-01-15T14:00:00.000Z'),
      durationMinutes: 45, status: 'SCHEDULED', createdByUserId: ids.teacherUser,
    }).onConflictDoNothing();

    await db.insert(students).values([
      { id: ids.studentA, organizationId: ids.org, userId: ids.studentUserA, matricule: 'S-ACR-A', firstName: 'Élève', lastName: 'A', gender: 'M', birthDate: '2012-01-10', classId: ids.class, status: 'ENROLLED' },
      { id: ids.studentB, organizationId: ids.org, userId: ids.studentUserB, matricule: 'S-ACR-B', firstName: 'Élève', lastName: 'B', gender: 'F', birthDate: '2012-02-10', classId: ids.class, status: 'ENROLLED' },
      { id: ids.outsiderStudent, organizationId: ids.org, userId: ids.outsiderUser, matricule: 'S-ACR-X', firstName: 'Élève', lastName: 'X', gender: 'M', birthDate: '2012-03-10', classId: ids.class, status: 'ENROLLED' },
    ]).onConflictDoNothing();

    await db.insert(guardians).values({
      id: ids.guardian, organizationId: ids.org, userId: ids.parentUser, relationship: 'Parent',
    }).onConflictDoNothing();
    await db.insert(studentGuardians).values([
      { id: 'academic_roles_link_a', organizationId: ids.org, studentId: ids.studentA, guardianId: ids.guardian, isPrimary: true },
      { id: 'academic_roles_link_b', organizationId: ids.org, studentId: ids.studentB, guardianId: ids.guardian, isPrimary: true },
    ]).onConflictDoNothing();

    await db.insert(assessments).values([
      { id: ids.publishedAssessment, organizationId: ids.org, classId: ids.class, subjectId: ids.subject, teacherId: ids.teacher, termId: ids.term, title: 'Évaluation publiée', maxScore: 20, weight: 1, date: '2026-11-10', status: 'PUBLISHED' },
      { id: ids.draftAssessment, organizationId: ids.org, classId: ids.class, subjectId: ids.subject, teacherId: ids.teacher, termId: ids.term, title: 'Évaluation brouillon', maxScore: 20, weight: 1, date: '2026-11-20', status: 'DRAFT' },
    ]).onConflictDoNothing();
    await db.insert(grades).values([
      { id: 'academic_roles_grade_a', assessmentId: ids.publishedAssessment, studentId: ids.studentA, score: 16, comment: 'Bon travail' },
      { id: 'academic_roles_grade_b', assessmentId: ids.publishedAssessment, studentId: ids.studentB, score: 14, comment: '' },
      { id: 'academic_roles_grade_x', assessmentId: ids.publishedAssessment, studentId: ids.outsiderStudent, score: 8, comment: '' },
      { id: 'academic_roles_grade_draft', assessmentId: ids.draftAssessment, studentId: ids.studentA, score: 19, comment: '' },
    ]).onConflictDoNothing();
    await db.insert(attendanceSessions).values({
      id: ids.attendance, organizationId: ids.org, classId: ids.class,
      subjectId: ids.subject, teacherId: ids.teacher, date: '2026-11-12', status: 'COMPLETED',
    }).onConflictDoNothing();
    await db.insert(attendanceRecords).values([
      { id: 'academic_roles_att_a', sessionId: ids.attendance, studentId: ids.studentA, status: 'PRESENT' },
      { id: 'academic_roles_att_b', sessionId: ids.attendance, studentId: ids.studentB, status: 'ABSENT' },
      { id: 'academic_roles_att_x', sessionId: ids.attendance, studentId: ids.outsiderStudent, status: 'RETARD' },
    ]).onConflictDoNothing();
  });

  it('direction can inspect only eligible teachers assigned to the selected class and subject', async () => {
    const response = await request(app)
      .get(`/api/academic/eligible-teachers?classId=${ids.class}&subjectId=${ids.subject}`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(response.status).toBe(200);
    expect(response.body.map((teacher: any) => teacher.id)).toContain(ids.teacher);
  });

  it('document directory hides withdrawn students from parents, teachers, and the student account', async () => {
    const enrolledDocumentId = 'academic_roles_doc_enrolled';
    const withdrawnDocumentId = 'academic_roles_doc_withdrawn';
    await db.insert(documents).values([
      {
        id: enrolledDocumentId, organizationId: ids.org, title: 'Document élève inscrit',
        category: 'CERTIFICAT', fileUrl: '/documents/enrolled.pdf', studentId: ids.studentB,
        uploadedByUserId: ids.direction,
      },
      {
        id: withdrawnDocumentId, organizationId: ids.org, title: 'Document élève désinscrit',
        category: 'CERTIFICAT', fileUrl: '/documents/withdrawn.pdf', studentId: ids.studentA,
        uploadedByUserId: ids.direction,
      },
    ]).onConflictDoNothing();

    await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentA));
    try {
      const parentDirectory = await request(app)
        .get('/api/documents')
        .set('Authorization', 'Bearer ' + parentToken);
      expect(parentDirectory.status).toBe(200);
      expect(parentDirectory.body.map((document: any) => document.id)).toContain(enrolledDocumentId);
      expect(parentDirectory.body.map((document: any) => document.id)).not.toContain(withdrawnDocumentId);

      const teacherDirectory = await request(app)
        .get('/api/documents')
        .set('Authorization', 'Bearer ' + teacherToken);
      expect(teacherDirectory.status).toBe(200);
      expect(teacherDirectory.body.map((document: any) => document.id)).toContain(enrolledDocumentId);
      expect(teacherDirectory.body.map((document: any) => document.id)).not.toContain(withdrawnDocumentId);

      const withdrawnStudentDirectory = await request(app)
        .get('/api/documents')
        .set('Authorization', 'Bearer ' + studentToken);
      expect(withdrawnStudentDirectory.status).toBe(200);
      expect(withdrawnStudentDirectory.body).toHaveLength(0);

      const parentDirectLookup = await request(app)
        .get('/api/documents?studentId=' + ids.studentA)
        .set('Authorization', 'Bearer ' + parentToken);
      expect(parentDirectLookup.status).toBe(403);

      const parentDownload = await request(app)
        .get('/api/documents/' + withdrawnDocumentId + '/download')
        .set('Authorization', 'Bearer ' + parentToken);
      expect(parentDownload.status).toBe(403);

      const teacherDownload = await request(app)
        .get('/api/documents/' + withdrawnDocumentId + '/download')
        .set('Authorization', 'Bearer ' + teacherToken);
      expect(teacherDownload.status).toBe(403);

      const withdrawnStudentDownload = await request(app)
        .get('/api/documents/' + withdrawnDocumentId + '/download')
        .set('Authorization', 'Bearer ' + studentToken);
      expect(withdrawnStudentDownload.status).toBe(403);
    } finally {
      await db.update(students).set({ status: 'ENROLLED' }).where(eq(students.id, ids.studentA));
      await db.delete(documents).where(inArray(documents.id, [enrolledDocumentId, withdrawnDocumentId]));
    }
  });

  it('teacher can see their assigned academic records but cannot inspect an unassigned class', async () => {
    const allowed = await request(app)
      .get(`/api/attendance/my-records?classId=${ids.class}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body).toHaveLength(3);

    const denied = await request(app)
      .get('/api/attendance/my-records?classId=class_not_assigned')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(denied.status).toBe(403);
  });

  it('students and parents only see published assessments for currently enrolled children', async () => {
    const studentAssessments = await request(app)
      .get('/api/assessments')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentAssessments.status).toBe(200);
    expect(studentAssessments.body.map((item: any) => item.id)).toEqual([ids.publishedAssessment]);

    const parentAssessments = await request(app)
      .get('/api/assessments')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(parentAssessments.status).toBe(200);
    expect(parentAssessments.body.map((item: any) => item.id)).toEqual([ids.publishedAssessment]);

    const directionAssessments = await request(app)
      .get('/api/assessments')
      .set('Authorization', `Bearer ${directionToken}`);
    expect(directionAssessments.status).toBe(200);
    expect(directionAssessments.body.map((item: any) => item.id)).toContain(ids.draftAssessment);
  });

  it('withdrawn students and parents cannot access assessment records or grades', async () => {
    try {
      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentA));
      const studentAssessments = await request(app)
        .get('/api/assessments')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentAssessments.status).toBe(200);
      expect(studentAssessments.body).toHaveLength(0);

      const studentGrades = await request(app)
        .get(`/api/assessments/${ids.publishedAssessment}/grades`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentGrades.status).toBe(403);

      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentB));
      const parentAssessments = await request(app)
        .get('/api/assessments')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentAssessments.status).toBe(200);
      expect(parentAssessments.body).toHaveLength(0);

      const parentGrades = await request(app)
        .get(`/api/assessments/${ids.publishedAssessment}/grades`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentGrades.status).toBe(403);
    } finally {
      // Restore fixture state even when an assertion fails, so later integration
      // tests cannot inherit a withdrawn student from this scenario.
      await db.update(students).set({ status: 'ENROLLED' }).where(inArray(students.id, [ids.studentA, ids.studentB]));
    }
  });

  it('withdrawn students and parents cannot read published grade feeds', async () => {
    try {
      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentA));

      const studentResults = await request(app)
        .get('/api/grades/my-results')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentResults.status).toBe(200);
      expect(studentResults.body).toHaveLength(0);

      const parentResults = await request(app)
        .get('/api/grades/my-results')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentResults.status).toBe(200);
      expect(parentResults.body).toHaveLength(1);
      expect(parentResults.body[0].studentId).toBe(ids.studentB);

      const withdrawnChildResults = await request(app)
        .get(`/api/grades/my-results?studentId=${ids.studentA}`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(withdrawnChildResults.status).toBe(403);

      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentB));
      const noEnrolledChildrenResults = await request(app)
        .get('/api/grades/my-results')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(noEnrolledChildrenResults.status).toBe(200);
      expect(noEnrolledChildrenResults.body).toHaveLength(0);
    } finally {
      await db.update(students).set({ status: 'ENROLLED' }).where(inArray(students.id, [ids.studentA, ids.studentB]));
    }
  });

  it('withdrawn students and parents cannot see published homework', async () => {
    const homeworkId = 'academic_roles_published_homework';
    const timetableId = 'academic_roles_enrolled_timetable';
    await db.insert(timetables).values({
      id: timetableId,
      organizationId: ids.org,
      classId: ids.class,
      subjectId: ids.subject,
      teacherId: ids.teacher,
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '09:00',
      room: 'Salle 1',
    }).onConflictDoNothing();
    await db.insert(assignments).values({
      id: homeworkId,
      organizationId: ids.org,
      classId: ids.class,
      subjectId: ids.subject,
      teacherId: ids.teacher,
      title: 'Devoir de vérification',
      description: 'Travail destiné aux élèves actuellement inscrits.',
      dueDate: '2026-12-30',
      status: 'PUBLISHED',
    }).onConflictDoNothing();

    try {
      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentA));

      const withdrawnStudentProfile = await request(app)
        .get(`/api/students/${ids.studentA}`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentProfile.status).toBe(403);

      const parentDirectoryWithOneEnrolledChild = await request(app)
        .get('/api/students')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentDirectoryWithOneEnrolledChild.status).toBe(200);
      expect(parentDirectoryWithOneEnrolledChild.body.map((item: any) => item.id)).toEqual([ids.studentB]);

      const teacherDirectoryWithoutWithdrawnStudent = await request(app)
        .get('/api/students')
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(teacherDirectoryWithoutWithdrawnStudent.status).toBe(200);
      expect(teacherDirectoryWithoutWithdrawnStudent.body.map((item: any) => item.id)).not.toContain(ids.studentA);

      const teacherWithdrawnStudentProfile = await request(app)
        .get(`/api/students/${ids.studentA}`)
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(teacherWithdrawnStudentProfile.status).toBe(403);

      const withdrawnStudentHomework = await request(app)
        .get('/api/assignments')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentHomework.status).toBe(200);
      expect(withdrawnStudentHomework.body).toHaveLength(0);

      const attendanceWithWithdrawnStudent = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          classId: ids.class,
          teacherId: ids.teacher,
          subjectId: ids.subject,
          date: '2026-12-22',
          records: [{ studentId: ids.studentA, status: 'PRESENT' }],
        });
      expect(attendanceWithWithdrawnStudent.status).toBe(400);

      const withdrawnStudentClasses = await request(app)
        .get('/api/classes')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentClasses.status).toBe(200);
      expect(withdrawnStudentClasses.body).toHaveLength(0);

      const withdrawnStudentClassDetail = await request(app)
        .get(`/api/classes/${ids.class}`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentClassDetail.status).toBe(403);

      const withdrawnStudentTimetable = await request(app)
        .get('/api/timetable')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentTimetable.status).toBe(200);
      expect(withdrawnStudentTimetable.body).toHaveLength(0);

      const withdrawnStudentGrades = await request(app)
        .get(`/api/assessments/${ids.publishedAssessment}/grades`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentGrades.status).toBe(403);

      const withdrawnStudentCourses = await request(app)
        .get('/api/courses')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentCourses.status).toBe(200);
      expect(withdrawnStudentCourses.body).toHaveLength(0);

      const withdrawnStudentLessons = await request(app)
        .get(`/api/courses/${ids.course}/lessons`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentLessons.status).toBe(403);

      const withdrawnStudentAttendance = await request(app)
        .get('/api/attendance/my-records')
        .set('Authorization', `Bearer ${studentToken}`);
      expect(withdrawnStudentAttendance.status).toBe(200);
      expect(withdrawnStudentAttendance.body).toHaveLength(0);

      const parentAttendanceWithOneEnrolledChild = await request(app)
        .get('/api/attendance/my-records')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentAttendanceWithOneEnrolledChild.status).toBe(200);
      expect(parentAttendanceWithOneEnrolledChild.body).toHaveLength(1);
      expect(parentAttendanceWithOneEnrolledChild.body[0].studentId).toBe(ids.studentB);

      const parentHomeworkWithOneEnrolledChild = await request(app)
        .get('/api/assignments')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentHomeworkWithOneEnrolledChild.status).toBe(200);
      expect(parentHomeworkWithOneEnrolledChild.body.map((item: any) => item.id)).toContain(homeworkId);

      const parentClassDetailWithOneEnrolledChild = await request(app)
        .get(`/api/classes/${ids.class}`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentClassDetailWithOneEnrolledChild.status).toBe(200);

      const parentCoursesWithOneEnrolledChild = await request(app)
        .get('/api/courses')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentCoursesWithOneEnrolledChild.status).toBe(200);
      expect(parentCoursesWithOneEnrolledChild.body.map((item: any) => item.id)).toContain(ids.course);

      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentB));

      const parentWithdrawnChildProfile = await request(app)
        .get(`/api/students/${ids.studentB}`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentWithdrawnChildProfile.status).toBe(403);

      const parentDirectoryWithoutEnrolledChildren = await request(app)
        .get('/api/students')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentDirectoryWithoutEnrolledChildren.status).toBe(200);
      expect(parentDirectoryWithoutEnrolledChildren.body).toHaveLength(0);

      const parentHomeworkWithoutEnrolledChildren = await request(app)
        .get('/api/assignments')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentHomeworkWithoutEnrolledChildren.status).toBe(200);
      expect(parentHomeworkWithoutEnrolledChildren.body).toHaveLength(0);

      const parentClassesWithoutEnrolledChildren = await request(app)
        .get('/api/classes')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentClassesWithoutEnrolledChildren.status).toBe(200);
      expect(parentClassesWithoutEnrolledChildren.body).toHaveLength(0);

      const parentClassDetailWithoutEnrolledChildren = await request(app)
        .get(`/api/classes/${ids.class}`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentClassDetailWithoutEnrolledChildren.status).toBe(403);

      const parentTimetableWithoutEnrolledChildren = await request(app)
        .get('/api/timetable')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentTimetableWithoutEnrolledChildren.status).toBe(200);
      expect(parentTimetableWithoutEnrolledChildren.body).toHaveLength(0);

      const parentGradesWithoutEnrolledChildren = await request(app)
        .get(`/api/assessments/${ids.publishedAssessment}/grades`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentGradesWithoutEnrolledChildren.status).toBe(403);

      const parentCoursesWithoutEnrolledChildren = await request(app)
        .get('/api/courses')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentCoursesWithoutEnrolledChildren.status).toBe(200);
      expect(parentCoursesWithoutEnrolledChildren.body).toHaveLength(0);

      const parentCourseLessonsWithoutEnrolledChildren = await request(app)
        .get(`/api/courses/${ids.course}/lessons`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentCourseLessonsWithoutEnrolledChildren.status).toBe(403);

      const parentAttendanceWithoutEnrolledChildren = await request(app)
        .get('/api/attendance/my-records')
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentAttendanceWithoutEnrolledChildren.status).toBe(200);
      expect(parentAttendanceWithoutEnrolledChildren.body).toHaveLength(0);
    } finally {
      await db.update(students).set({ status: 'ENROLLED' }).where(inArray(students.id, [ids.studentA, ids.studentB]));
      await db.delete(assignments).where(eq(assignments.id, homeworkId));
      await db.delete(timetables).where(eq(timetables.id, timetableId));
    }
  });

  it('direction cannot inspect attendance history without explicit read permission', async () => {
    const response = await request(app)
      .get('/api/attendance/my-records')
      .set('Authorization', `Bearer ${directionToken}`);
    expect(response.status).toBe(403);

    const sessions = await request(app)
      .get('/api/attendance')
      .set('Authorization', `Bearer ${directionToken}`);
    expect(sessions.status).toBe(403);

    const subjects = await request(app)
      .get(`/api/attendance/eligible-options?classId=${ids.class}`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(subjects.status).toBe(403);
  });

  it('students and parents cannot browse whole-class attendance session history', async () => {
    const studentSessions = await request(app)
      .get('/api/attendance')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentSessions.status).toBe(403);

    const parentSessions = await request(app)
      .get('/api/attendance')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(parentSessions.status).toBe(403);
  });

  it('student can see only their own published grades and attendance', async () => {
    const results = await request(app)
      .get('/api/grades/my-results')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(results.status).toBe(200);
    expect(results.body).toHaveLength(1);
    expect(results.body[0].studentId).toBe(ids.studentA);
    expect(results.body[0].assessmentTitle).toBe('Évaluation publiée');

    const forbiddenGrades = await request(app)
      .get(`/api/grades/my-results?studentId=${ids.studentB}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(forbiddenGrades.status).toBe(403);

    const attendance = await request(app)
      .get('/api/attendance/my-records')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(attendance.status).toBe(200);
    expect(attendance.body).toHaveLength(1);
    expect(attendance.body[0].studentId).toBe(ids.studentA);

    const forbiddenAttendance = await request(app)
      .get(`/api/attendance/my-records?studentId=${ids.studentB}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(forbiddenAttendance.status).toBe(403);
  });

  it('parent can consult multiple linked children but not an unrelated student', async () => {
    const results = await request(app)
      .get('/api/grades/my-results')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(results.status).toBe(200);
    expect(results.body).toHaveLength(2);
    expect(new Set(results.body.map((row: any) => row.studentId))).toEqual(new Set([ids.studentA, ids.studentB]));

    const oneChild = await request(app)
      .get(`/api/grades/my-results?studentId=${ids.studentB}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(oneChild.status).toBe(200);
    expect(oneChild.body).toHaveLength(1);
    expect(oneChild.body[0].studentId).toBe(ids.studentB);

    const forbidden = await request(app)
      .get(`/api/grades/my-results?studentId=${ids.outsiderStudent}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(forbidden.status).toBe(403);

    const attendance = await request(app)
      .get('/api/attendance/my-records')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(attendance.status).toBe(200);
    expect(new Set(attendance.body.map((row: any) => row.studentId))).toEqual(new Set([ids.studentA, ids.studentB]));

    const attendancePageOne = await request(app)
      .get('/api/attendance/my-records?limit=1&page=1&paginated=true')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(attendancePageOne.status).toBe(200);
    expect(attendancePageOne.body.data).toHaveLength(1);
    expect(attendancePageOne.body.pagination.total).toBe(2);
    expect(attendancePageOne.body.pagination.hasMore).toBe(true);

    const attendancePageTwo = await request(app)
      .get('/api/attendance/my-records?limit=1&page=2&paginated=true')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(attendancePageTwo.status).toBe(200);
    expect(attendancePageTwo.body.data).toHaveLength(1);
    expect(attendancePageTwo.body.pagination.hasMore).toBe(false);

    const oneChildAttendance = await request(app)
      .get(`/api/attendance/my-records?studentId=${ids.studentB}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(oneChildAttendance.status).toBe(200);
    expect(oneChildAttendance.body.every((row: any) => row.studentId === ids.studentB)).toBe(true);

    const forbiddenAttendance = await request(app)
      .get(`/api/attendance/my-records?studentId=${ids.outsiderStudent}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(forbiddenAttendance.status).toBe(403);
  });

  it('direction can create complete student support plans, goals and dated actions', async () => {
    const missingPlanDates = await request(app)
      .post(`/api/students/${ids.studentA}/support-plans`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Plan sans dates', responsibleUserId: ids.direction });
    expect(missingPlanDates.status).toBe(400);

    const createdPlan = await request(app)
      .post(`/api/students/${ids.studentA}/support-plans`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({
        title: 'Accompagnement pédagogique ACR',
        context: 'Suivi ciblé des objectifs de lecture.',
        responsibleUserId: ids.direction,
        startDate: '2026-11-01',
        targetDate: '2026-12-01',
      });
    expect(createdPlan.status).toBe(201);
    expect(createdPlan.body.startDate).toBe('2026-11-01');
    expect(createdPlan.body.targetDate).toBe('2026-12-01');

    const missingGoalDate = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/goals`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Objectif de lecture' });
    expect(missingGoalDate.status).toBe(400);

    const outOfRangeGoal = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/goals`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Objectif hors période', targetDate: '2026-12-02' });
    expect(outOfRangeGoal.status).toBe(400);

    const createdGoal = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/goals`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Objectif de lecture', targetDate: '2026-11-20' });
    expect(createdGoal.status).toBe(201);

    const missingActionDate = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/actions`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Exercices hebdomadaires', responsibleUserId: ids.direction });
    expect(missingActionDate.status).toBe(400);

    const outOfRangeAction = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/actions`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Action hors période', responsibleUserId: ids.direction, dueDate: '2026-12-02' });
    expect(outOfRangeAction.status).toBe(400);

    const createdAction = await request(app)
      .post(`/api/students/support-plans/${createdPlan.body.id}/actions`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ title: 'Exercices hebdomadaires', responsibleUserId: ids.direction, dueDate: '2026-11-25' });
    expect(createdAction.status).toBe(201);
  });

  it('virtual classroom sessions enforce start, attendance and terminal-state rules', async () => {
    const earlyJoin = await request(app)
      .post(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/join`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(earlyJoin.status).toBe(409);

    const skippedTransition = await request(app)
      .patch(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'COMPLETED' });
    expect(skippedTransition.status).toBe(409);

    const started = await request(app)
      .patch(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('IN_PROGRESS');

    const joined = await request(app)
      .post(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/join`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(joined.status).toBe(200);
    expect(joined.body.attendance.status).toBe('PRESENT');

    const completed = await request(app)
      .patch(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'COMPLETED' });
    expect(completed.status).toBe(200);

    const reopened = await request(app)
      .patch(`/api/courses/${ids.course}/virtual-sessions/${ids.virtualSession}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(reopened.status).toBe(409);
  });

  it('teacher submits complete grades, direction publishes them, and report cards are calculated and scoped', async () => {
    const draftSummary = await request(app)
      .get(`/api/students/${ids.studentA}/academic-summary`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(draftSummary.status).toBe(200);
    expect(draftSummary.body.evaluations.some((item: any) => item.status === 'DRAFT')).toBe(true);

    const incompleteSubmission = await request(app)
      .patch(`/api/assessments/${ids.draftAssessment}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'SUBMITTED' });
    expect(incompleteSubmission.status).toBe(409);

    const outOfRangeGrade = await request(app)
      .post(`/api/assessments/${ids.draftAssessment}/grades`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ gradesList: [{ studentId: ids.studentA, score: 21 }] });
    expect(outOfRangeGrade.status).toBe(400);

    await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.outsiderStudent));
    const withdrawnStudentGrade = await request(app)
      .post(`/api/assessments/${ids.draftAssessment}/grades`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ gradesList: [{ studentId: ids.outsiderStudent, score: 10 }] });
    expect(withdrawnStudentGrade.status).toBe(400);
    await db.update(students).set({ status: 'ENROLLED' }).where(eq(students.id, ids.outsiderStudent));

    const savedGrades = await request(app)
      .post(`/api/assessments/${ids.draftAssessment}/grades`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ gradesList: [
        { studentId: ids.studentA, score: 19 },
        { studentId: ids.studentB, score: 15 },
        { studentId: ids.outsiderStudent, score: 9 },
      ] });
    expect(savedGrades.status).toBe(200);

    const submitted = await request(app)
      .patch(`/api/assessments/${ids.draftAssessment}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'SUBMITTED' });
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('SUBMITTED');

    const lateTeacherEdit = await request(app)
      .post(`/api/assessments/${ids.draftAssessment}/grades`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ gradesList: [{ studentId: ids.studentA, score: 18 }] });
    expect(lateTeacherEdit.status).toBe(403);

    const approved = await request(app)
      .patch(`/api/assessments/${ids.draftAssessment}/status`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ status: 'APPROVED' });
    expect(approved.status).toBe(200);

    const published = await request(app)
      .patch(`/api/assessments/${ids.draftAssessment}/status`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ status: 'PUBLISHED' });
    expect(published.status).toBe(200);

    const studentSummary = await request(app)
      .get(`/api/students/${ids.studentA}/academic-summary`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(studentSummary.status).toBe(200);
    expect(studentSummary.body.student.matricule).toBeTruthy();
    expect(studentSummary.body.student.birthDate).toBe('2012-01-10');
    expect(studentSummary.body.student.className).toBe('9e ACR');
    expect(studentSummary.body.average).toBe(87.5);
    expect(studentSummary.body.publishedAssessments.length).toBeGreaterThan(0);
    expect(studentSummary.body.evaluations.some((item: any) => item.status === 'PUBLISHED')).toBe(true);

    const profilePhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/xioAAAAASUVORK5CYII=';
    const profileUpdated = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ fullName: 'Élève Test A', avatarData: profilePhoto });
    expect(profileUpdated.status).toBe(200);
    expect(profileUpdated.body.profile.avatarUrl).toBe('/api/auth/profile/avatar');

    const visibleAvatar = await request(app)
      .get(`/api/students/${ids.studentA}/avatar`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(visibleAvatar.status).toBe(200);
    expect(visibleAvatar.headers['content-type']).toContain('image/png');

    const rosterPageOne = await request(app)
      .get(`/api/students?classId=${ids.class}&page=1&limit=2&paginated=true`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(rosterPageOne.status).toBe(200);
    expect(rosterPageOne.body.data).toHaveLength(2);
    expect(rosterPageOne.body.pagination.total).toBe(3);
    expect(rosterPageOne.body.pagination.totalPages).toBe(2);
    expect(rosterPageOne.body.data[0]).toHaveProperty('birthDate');
    expect(rosterPageOne.body.data[0]).toHaveProperty('className', '9e ACR');
    const rosterStudentA = rosterPageOne.body.data.find((student: any) => student.id === ids.studentA);
    expect(rosterStudentA?.avatarUrl).toBe(`/api/students/${ids.studentA}/avatar`);

    const rosterPageTwo = await request(app)
      .get(`/api/students?classId=${ids.class}&page=2&limit=2&paginated=true`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(rosterPageTwo.status).toBe(200);
    expect(rosterPageTwo.body.data).toHaveLength(1);

    const generated = await request(app)
      .post('/api/report-cards/generate')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ classId: ids.class, termId: ids.term });
    expect(generated.status).toBe(200);
    expect(generated.body.count).toBe(3);

    const directionCards = await request(app)
      .get(`/api/report-cards?classId=${ids.class}&termId=${ids.term}`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(directionCards.status).toBe(200);
    expect(directionCards.body).toHaveLength(3);
    const byStudent = new Map(directionCards.body.map((card: any) => [card.studentId, card]));
    expect((byStudent.get(ids.studentA) as any).average).toBe(87.5);
    expect((byStudent.get(ids.studentB) as any).average).toBe(72.5);
    expect((byStudent.get(ids.outsiderStudent) as any).average).toBe(42.5);

    const studentCards = await request(app)
      .get(`/api/report-cards?termId=${ids.term}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentCards.status).toBe(200);
    expect(studentCards.body).toHaveLength(1);
    expect(studentCards.body[0].studentId).toBe(ids.studentA);

    const parentCards = await request(app)
      .get(`/api/report-cards?termId=${ids.term}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(parentCards.status).toBe(200);
    expect(new Set(parentCards.body.map((card: any) => card.studentId))).toEqual(new Set([ids.studentA, ids.studentB]));
  });

  it('withdrawn students and parents cannot read published report cards', async () => {
    const directionCards = await request(app)
      .get(`/api/report-cards?classId=${ids.class}&termId=${ids.term}`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(directionCards.status).toBe(200);
    const studentACard = directionCards.body.find((card: any) => card.studentId === ids.studentA);
    expect(studentACard).toBeTruthy();

    try {
      await db.update(students).set({ status: 'WITHDRAWN' }).where(eq(students.id, ids.studentA));

      const studentCards = await request(app)
        .get(`/api/report-cards?termId=${ids.term}`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentCards.status).toBe(200);
      expect(studentCards.body).toHaveLength(0);

      const parentCards = await request(app)
        .get(`/api/report-cards?termId=${ids.term}`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentCards.status).toBe(200);
      expect(parentCards.body).toHaveLength(1);
      expect(parentCards.body[0].studentId).toBe(ids.studentB);

      const studentDetails = await request(app)
        .get(`/api/report-cards/${studentACard.id}/details`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentDetails.status).toBe(403);

      const parentDetails = await request(app)
        .get(`/api/report-cards/${studentACard.id}/details`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentDetails.status).toBe(403);

      const studentAvatar = await request(app)
        .get(`/api/report-cards/${studentACard.id}/avatar`)
        .set('Authorization', `Bearer ${studentToken}`);
      expect(studentAvatar.status).toBe(403);

      const parentAvatar = await request(app)
        .get(`/api/report-cards/${studentACard.id}/avatar`)
        .set('Authorization', `Bearer ${parentToken}`);
      expect(parentAvatar.status).toBe(403);
    } finally {
      await db.update(students).set({ status: 'ENROLLED' }).where(eq(students.id, ids.studentA));
    }
  });

  it('revokes teacher academic access when the linked personnel record is archived', async () => {
    await db.update(personnel).set({ status: 'ARCHIVED' }).where(eq(personnel.id, ids.teacherPersonnel));
    try {
      const teacherAttendance = await request(app)
        .get(`/api/attendance/records?classId=${ids.class}&date=2026-11-12&subjectId=${ids.subject}`)
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(teacherAttendance.status).toBe(403);

      const teacherCourses = await request(app)
        .get('/api/courses')
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(teacherCourses.status).toBe(200);
      expect(teacherCourses.body).toHaveLength(0);
    } finally {
      await db.update(personnel).set({ status: 'ACTIVE' }).where(eq(personnel.id, ids.teacherPersonnel));
    }
  });

  it('direction can read historical attendance after the class assignment is no longer active, while the former teacher cannot', async () => {
    await seedDirectionPersonnelPermissions(ids.org, ids.direction, ['academic.attendance.read']);

    const historicalRecords = await request(app)
      .get(`/api/attendance/records?classId=${ids.class}&date=2026-11-12&subjectId=${ids.subject}`)
      .set('Authorization', `Bearer ${directionToken}`);
    expect(historicalRecords.status).toBe(200);
    expect(historicalRecords.body).toHaveLength(3);

    await db.delete(teacherAssignments).where(eq(teacherAssignments.id, ids.assignment));
    const formerTeacherRecords = await request(app)
      .get(`/api/attendance/records?classId=${ids.class}&date=2026-11-12&subjectId=${ids.subject}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(formerTeacherRecords.status).toBe(403);
  });

  afterAll(async () => {
    await db.delete(studentSupportActions).where(eq(studentSupportActions.organizationId, ids.org));
    await db.delete(studentSupportGoals).where(eq(studentSupportGoals.organizationId, ids.org));
    await db.delete(studentSupportPlans).where(eq(studentSupportPlans.organizationId, ids.org));
    await db.delete(virtualClassAttendance).where(eq(virtualClassAttendance.sessionId, ids.virtualSession));
    await db.delete(virtualClassSessions).where(eq(virtualClassSessions.id, ids.virtualSession));
    await db.delete(courses).where(eq(courses.id, ids.course));
    await db.delete(attendanceRecords).where(eq(attendanceRecords.sessionId, ids.attendance));
    await db.delete(attendanceSessions).where(eq(attendanceSessions.id, ids.attendance));
    await db.delete(reportCards).where(eq(reportCards.organizationId, ids.org));
    await db.delete(grades).where(eq(grades.assessmentId, ids.publishedAssessment));
    await db.delete(grades).where(eq(grades.assessmentId, ids.draftAssessment));
    await db.delete(assessments).where(eq(assessments.organizationId, ids.org));
    await db.delete(studentGuardians).where(eq(studentGuardians.organizationId, ids.org));
    await db.delete(guardians).where(eq(guardians.id, ids.guardian));
    await db.delete(teacherAssignments).where(eq(teacherAssignments.id, ids.assignment));
    await db.delete(teachers).where(eq(teachers.id, ids.teacher));
    await db.delete(documents).where(eq(documents.organizationId, ids.org));
    await db.delete(students).where(eq(students.organizationId, ids.org));
    await db.delete(terms).where(eq(terms.id, ids.term));
    await db.delete(academicYears).where(eq(academicYears.id, ids.year));
    await db.delete(classSubjects).where(eq(classSubjects.organizationId, ids.org));
    await db.delete(subjects).where(eq(subjects.id, ids.subject));
    await db.delete(classes).where(eq(classes.id, ids.class));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, ids.org));
    await db.delete(personnel).where(eq(personnel.organizationId, ids.org));
    await db.delete(sessions).where(eq(sessions.userId, ids.direction));
    await db.delete(sessions).where(eq(sessions.userId, ids.teacherUser));
    await db.delete(sessions).where(eq(sessions.userId, ids.studentUserA));
    await db.delete(sessions).where(eq(sessions.userId, ids.parentUser));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, ids.org));
    await db.delete(users).where(eq(users.organizationId, ids.org));
    await db.delete(organizations).where(eq(organizations.id, ids.org));
  });
});
