import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, academicYears, terms, classes, subjects,
  teachers, teacherAssignments, students, attendanceSessions, attendanceRecords, assessments, grades,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Phase 9 filtered academic analytics', () => {
  let app: any;
  let directionToken = '';
  let teacherToken = '';
  const org = 'org_phase9_academic_analytics';
  const directionId = 'usr_p9_academic_analytics_direction';
  const teacherId = 'usr_p9_academic_analytics_teacher';
  const yearId = 'year_p9_analytics';
  const termId = 'term_p9_analytics';
  const classId = 'class_p9_analytics_a';
  const otherClassId = 'class_p9_analytics_b';
  const subjectId = 'subject_p9_analytics_a';
  const otherSubjectId = 'subject_p9_analytics_b';
  const teacherRecordId = 'teacher_p9_analytics';
  const studentOneId = 'student_p9_analytics_1';
  const studentTwoId = 'student_p9_analytics_2';
  const attendanceSessionId = 'attendance_p9_analytics';
  const assessmentId = 'assessment_p9_analytics';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: org, name: 'Établissement analytique', code: 'P9ACA', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: org, institutionalId: 'DIR-P9-ACA', email: 'direction.p9.academic@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction analytique', isActive: true },
      { id: teacherId, organizationId: org, institutionalId: 'PROF-P9-ACA', email: 'teacher.p9.academic@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur analytique', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(academicYears).values({
      id: yearId, organizationId: org, name: '2026-2027', startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true, status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(terms).values({
      id: termId, academicYearId: yearId, name: 'Premier trimestre', termNumber: 1, startDate: '2026-09-01', endDate: '2026-12-31',
    }).onConflictDoNothing();
    await db.insert(classes).values([
      { id: classId, organizationId: org, name: '9e AF A', level: 'Fondamental', section: 'A', capacity: 30 },
      { id: otherClassId, organizationId: org, name: '9e AF B', level: 'Fondamental', section: 'B', capacity: 30 },
    ]).onConflictDoNothing();
    await db.insert(subjects).values([
      { id: subjectId, organizationId: org, name: 'Mathématiques', code: 'MATH-P9' },
      { id: otherSubjectId, organizationId: org, name: 'Français', code: 'FR-P9' },
    ]).onConflictDoNothing();
    await db.insert(teachers).values({
      id: teacherRecordId, organizationId: org, userId: teacherId, matricule: 'PROF-P9-ACA', specialty: 'Mathématiques',
    }).onConflictDoNothing();
    await db.insert(teacherAssignments).values({
      id: 'assignment_p9_analytics', organizationId: org, teacherId: teacherRecordId, classId, subjectId,
    }).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentOneId, organizationId: org, matricule: 'EL-P9-ACA-1', firstName: 'Élève', lastName: 'Un', gender: 'M', birthDate: '2012-01-01', classId, status: 'ENROLLED' },
      { id: studentTwoId, organizationId: org, matricule: 'EL-P9-ACA-2', firstName: 'Élève', lastName: 'Deux', gender: 'F', birthDate: '2012-02-01', classId, status: 'ENROLLED' },
    ]).onConflictDoNothing();
    await db.insert(attendanceSessions).values({
      id: attendanceSessionId, organizationId: org, classId, subjectId, teacherId: teacherRecordId, date: '2026-12-10', status: 'COMPLETED',
    }).onConflictDoNothing();
    await db.insert(attendanceRecords).values([
      { id: 'attendance_record_p9_1', sessionId: attendanceSessionId, studentId: studentOneId, status: 'PRESENT' },
      { id: 'attendance_record_p9_2', sessionId: attendanceSessionId, studentId: studentTwoId, status: 'ABSENT' },
    ]).onConflictDoNothing();
    await db.insert(assessments).values({
      id: assessmentId, organizationId: org, classId, subjectId, teacherId: teacherRecordId,
      termId, title: 'Évaluation de décembre', maxScore: 20, weight: 1, date: '2026-12-11', status: 'PUBLISHED',
    }).onConflictDoNothing();
    await db.insert(grades).values([
      { id: 'grade_p9_analytics_1', assessmentId, studentId: studentOneId, score: 18 },
      { id: 'grade_p9_analytics_2', assessmentId, studentId: studentTwoId, score: 10 },
    ]).onConflictDoNothing();

    directionToken = await createSession({
      id: directionId, organizationId: org, institutionalId: 'DIR-P9-ACA', email: 'direction.p9.academic@test.ht',
      role: 'DIRECTION', scope: 'SCHOOL', fullName: 'Direction analytique', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    teacherToken = await createSession({
      id: teacherId, organizationId: org, institutionalId: 'PROF-P9-ACA', email: 'teacher.p9.academic@test.ht',
      role: 'PROFESSEUR', scope: 'SCHOOL', fullName: 'Professeur analytique', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(grades).where(eq(grades.assessmentId, assessmentId));
    await db.delete(attendanceRecords).where(eq(attendanceRecords.sessionId, attendanceSessionId));
    await db.delete(assessments).where(eq(assessments.id, assessmentId));
    await db.delete(attendanceSessions).where(eq(attendanceSessions.id, attendanceSessionId));
    await db.delete(teacherAssignments).where(eq(teacherAssignments.organizationId, org));
    await db.delete(students).where(eq(students.organizationId, org));
    await db.delete(teachers).where(eq(teachers.organizationId, org));
    await db.delete(subjects).where(eq(subjects.organizationId, org));
    await db.delete(classes).where(eq(classes.organizationId, org));
    await db.delete(terms).where(eq(terms.id, termId));
    await db.delete(academicYears).where(eq(academicYears.id, yearId));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('aggregates real attendance and published grades with date, class and subject filters', async () => {
    const response = await request(app).get(
      `/api/dashboard/analytics?from=2026-12-01&to=2026-12-31&classId=${classId}&subjectId=${subjectId}`,
    ).set('Cookie', `sh_session=${directionToken}`);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body.attendance).toMatchObject({
      total: 2, present: 1, absent: 1, late: 0, excused: 0, attendanceRate: 50,
    });
    expect(response.body.grades).toMatchObject({
      assessmentsCount: 1, gradedCount: 2, averageScore: 14, averagePercentage: 70,
    });
    expect(response.body.trends.attendance).toEqual([{
      period: '2026-12-07', present: 1, absent: 1, late: 0, excused: 0,
    }]);
    expect(response.body.trends.grades).toEqual([{
      period: '2026-12-07', assessmentsCount: 1, gradedCount: 2, averagePercentage: 70,
    }]);
    expect(response.body.options.classes).toHaveLength(2);
    expect(response.body.options.subjects).toHaveLength(2);
  });

  it('restricts teachers to assigned class and subject pairs', async () => {
    const response = await request(app).get(
      `/api/dashboard/analytics?from=2026-12-01&to=2026-12-31&classId=${classId}&subjectId=${subjectId}`,
    ).set('Cookie', `sh_session=${teacherToken}`);
    expect(response.status).toBe(200);
    expect(response.body.attendance.total).toBe(2);
    expect(response.body.options.classes.map((item: any) => item.id)).toEqual([classId]);
    expect(response.body.options.subjects.map((item: any) => item.id)).toEqual([subjectId]);

    const denied = await request(app).get(
      `/api/dashboard/analytics?from=2026-12-01&to=2026-12-31&classId=${otherClassId}`,
    ).set('Cookie', `sh_session=${teacherToken}`);
    expect(denied.status).toBe(403);
  });

  it('exports aggregate CSV without student identities and rejects invalid periods', async () => {
    const csv = await request(app).get(
      `/api/dashboard/analytics/export.csv?from=2026-12-01&to=2026-12-31&classId=${classId}&subjectId=${subjectId}`,
    ).set('Cookie', `sh_session=${directionToken}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('taux_presence_pourcent');
    expect(csv.text).toContain('presence_hebdomadaire');
    expect(csv.text).toContain('resultats_hebdomadaires');
    expect(csv.text).toContain('2026-12-07');
    expect(csv.text).toContain('70');
    expect(csv.text).not.toContain('Élève');

    const invalid = await request(app).get('/api/dashboard/analytics?from=2026-02-30&to=2026-03-01')
      .set('Cookie', `sh_session=${directionToken}`);
    expect(invalid.status).toBe(400);
  });
});
