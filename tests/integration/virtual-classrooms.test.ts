import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
import {
  organizations, users, personnel, personnelPermissions, sessions, classes, subjects, teachers, courses, students,
  virtualClassSessions, virtualClassAttendance, auditLogs,
} from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';

describe('Virtual classroom sessions and attendance', () => {
  let app: any;
  const orgId = 'org_virtual_class_test';
  const directionId = 'usr_virtual_direction';
  const unprivilegedDirectionId = 'usr_virtual_direction_unprivileged';
  const studentUserId = 'usr_virtual_student';
  const outsiderUserId = 'usr_virtual_outsider';
  const classId = 'cls_virtual_test';
  const subjectId = 'sub_virtual_test';
  const teacherId = 'tch_virtual_test';
  const courseId = 'crs_virtual_test';
  const studentId = 'std_virtual_test';
  const outsiderClassId = 'cls_virtual_outsider';
  const outsiderStudentId = 'std_virtual_outsider';
  const csrf = 'virtual_class_csrf_test_token';
  let directionToken: string;
  let unprivilegedDirectionToken: string;
  let studentToken: string;
  let outsiderToken: string;
  let sessionId = '';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values({
      id: orgId, name: 'Établissement de test virtuel', code: 'VCLASS-TEST', status: 'ACTIVE',
    }).onConflictDoNothing();

    await db.insert(users).values([
      {
        id: directionId, organizationId: orgId, institutionalId: 'DIR-VCLASS-TEST',
        email: 'direction.virtual.test@example.invalid', passwordHash: 'not-used',
        role: 'DIRECTION', fullName: 'Direction Test Virtuel', phone: '', isActive: true,
      },
      {
        id: unprivilegedDirectionId, organizationId: orgId, institutionalId: 'DIR-VCLASS-NOGRANT',
        email: 'direction.unprivileged.virtual.test@example.invalid', passwordHash: 'not-used',
        role: 'DIRECTION', fullName: 'Direction Sans Habilitation', phone: '', isActive: true,
      },
      {
        id: studentUserId, organizationId: orgId, institutionalId: 'ELV-VCLASS-TEST',
        email: 'student.virtual.test@example.invalid', passwordHash: 'not-used',
        role: 'ELEVE', fullName: 'Élève Test Virtuel', phone: '', isActive: true,
      },
      {
        id: outsiderUserId, organizationId: orgId, institutionalId: 'ELV-VCLASS-OUTSIDER',
        email: 'student.outsider.virtual.test@example.invalid', passwordHash: 'not-used',
        role: 'ELEVE', fullName: 'Élève Hors Classe', phone: '', isActive: true,
      },
    ]).onConflictDoNothing();

    await seedDirectionPersonnelPermissions(orgId, directionId, ['academic.courses.read', 'academic.attendance.read', 'academic.courses.manage', 'academic.attendance.take']);
    await seedDirectionPersonnelPermissions(orgId, unprivilegedDirectionId, []);
    unprivilegedDirectionToken = await createSession({
      id: unprivilegedDirectionId, organizationId: orgId, institutionalId: 'DIR-VCLASS-NOGRANT',
      email: 'direction.unprivileged.virtual.test@example.invalid', role: 'DIRECTION',
      fullName: 'Direction Sans Habilitation', phone: '', isActive: true,
    } as any);
    directionToken = await createSession({
      id: directionId, organizationId: orgId, institutionalId: 'DIR-VCLASS-TEST',
      email: 'direction.virtual.test@example.invalid', role: 'DIRECTION',
      fullName: 'Direction Test Virtuel', phone: '', isActive: true,
    } as any);
    studentToken = await createSession({
      id: studentUserId, organizationId: orgId, institutionalId: 'ELV-VCLASS-TEST',
      email: 'student.virtual.test@example.invalid', role: 'ELEVE',
      fullName: 'Élève Test Virtuel', phone: '', isActive: true,
    } as any);
    outsiderToken = await createSession({
      id: outsiderUserId, organizationId: orgId, institutionalId: 'ELV-VCLASS-OUTSIDER',
      email: 'student.outsider.virtual.test@example.invalid', role: 'ELEVE',
      fullName: 'Élève Hors Classe', phone: '', isActive: true,
    } as any);

    await db.insert(classes).values({
      id: classId, organizationId: orgId, name: 'Classe virtuelle test', level: 'Secondaire',
    }).onConflictDoNothing();
    await db.insert(classes).values({
      id: outsiderClassId, organizationId: orgId, name: 'Autre classe virtuelle', level: 'Secondaire',
    }).onConflictDoNothing();
    await db.insert(subjects).values({
      id: subjectId, organizationId: orgId, name: 'Sciences', code: 'SCI-VCLASS',
    }).onConflictDoNothing();
    await db.insert(teachers).values({
      id: teacherId, organizationId: orgId, userId: directionId, matricule: 'TCH-VCLASS',
    }).onConflictDoNothing();
    await db.insert(courses).values({
      id: courseId, organizationId: orgId, classId, subjectId, teacherId,
      title: 'Cours virtuel de test', description: '', status: 'PUBLISHED',
    }).onConflictDoNothing();
    await db.insert(students).values({
      id: studentId, organizationId: orgId, userId: studentUserId, matricule: 'ELV-VCLASS',
      firstName: 'Élève', lastName: 'Test', gender: 'M', birthDate: '2010-01-01',
      classId, status: 'ENROLLED',
    }).onConflictDoNothing();
    await db.insert(students).values({
      id: outsiderStudentId, organizationId: orgId, userId: outsiderUserId, matricule: 'ELV-VCLASS-OUTSIDER',
      firstName: 'Élève', lastName: 'Hors Classe', gender: 'F', birthDate: '2010-02-01',
      classId: outsiderClassId, status: 'ENROLLED',
    }).onConflictDoNothing();
  });

  it('creates a course-scoped session and records a student participation once', async () => {
    const create = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions')
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({
        title: 'Séance de sciences',
        description: 'Séance d’intégration de test.',
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        durationMinutes: 45,
        meetingUrl: 'https://meet.example.invalid/virtual-test',
      });

    expect(create.status).toBe(201);
    sessionId = create.body.id;
    expect(create.body.status).toBe('SCHEDULED');

    const studentList = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions')
      .set('Cookie', [`sh_session=${studentToken}`]);
    expect(studentList.status).toBe(200);
    expect(studentList.body[0].myAttendance).toBeNull();

    const leaveBeforeJoin = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/leave')
      .set('Cookie', [`sh_session=${studentToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    expect(leaveBeforeJoin.status).toBe(200);
    expect(leaveBeforeJoin.body.alreadyClosed).toBe(true);

    const start = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/status')
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'IN_PROGRESS' });
    expect(start.status).toBe(200);
    expect(start.body.status).toBe('IN_PROGRESS');

    for (let attempt = 0; attempt < 2; attempt++) {
      const join = await request(app)
        .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/join')
        .set('Cookie', [`sh_session=${studentToken}`, `sh_csrf=${csrf}`])
        .set('x-csrf-token', csrf);
      expect(join.status).toBe(200);
    }

    const records = await db.select().from(virtualClassAttendance).where(eq(virtualClassAttendance.sessionId, sessionId));
    expect(records).toHaveLength(1);
    expect(records[0].userId).toBe(studentUserId);
    expect(records[0].status).toBe('PRESENT');

    const register = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance')
      .set('Cookie', [`sh_session=${directionToken}`]);
    expect(register.status).toBe(200);
    expect(register.body).toHaveLength(1);
    expect(register.body[0].fullName).toBe('Élève Test Virtuel');
    expect(register.body[0].status).toBe('PRESENT');

    const markAbsent = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance/' + studentUserId)
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'ABSENT' });
    expect(markAbsent.status).toBe(200);
    expect(markAbsent.body.status).toBe('ABSENT');

    const restorePresent = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance/' + studentUserId)
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'PRESENT' });
    expect(restorePresent.status).toBe(200);
    expect(restorePresent.body.status).toBe('PRESENT');
  });

  it('allows baseline course reads but denies virtual-class participation and attendance details without grants', async () => {
    const deniedJoin = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/join')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    expect(deniedJoin.status).toBe(403);

    const deniedLeave = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/leave')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    expect(deniedLeave.status).toBe(403);

    const allowedCourses = await request(app)
      .get('/api/courses')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`]);
    expect(allowedCourses.status).toBe(200);

    const allowedSessions = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`]);
    expect(allowedSessions.status).toBe(200);

    const allowedLessons = await request(app)
      .get('/api/courses/' + courseId + '/lessons')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`]);
    expect(allowedLessons.status).toBe(200);

    const deniedSessionAttendance = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance')
      .set('Cookie', [`sh_session=${unprivilegedDirectionToken}`]);
    expect(deniedSessionAttendance.status).toBe(403);
  });

  it('denies a student from another class access to the course virtual room and attendance APIs', async () => {
    const sessionsList = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions')
      .set('Cookie', [`sh_session=${outsiderToken}`]);
    expect([403, 404]).toContain(sessionsList.status);

    const join = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/join')
      .set('Cookie', [`sh_session=${outsiderToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    expect([403, 404]).toContain(join.status);
  });

  it('prevents students from reading the full attendance register and rejects invalid schedule data', async () => {
    const register = await request(app)
      .get('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance')
      .set('Cookie', [`sh_session=${studentToken}`]);
    expect(register.status).toBe(403);

    const studentMark = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/attendance/' + studentUserId)
      .set('Cookie', [`sh_session=${studentToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'ABSENT' });
    expect(studentMark.status).toBe(403);

    const invalid = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions')
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ title: 'Séance invalide', scheduledAt: 'not-a-date', durationMinutes: 45 });
    expect(invalid.status).toBe(400);
  });

  it('allows the student to leave and the teacher-facing control to close the session', async () => {
    const start = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/status')
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'IN_PROGRESS' });
    expect(start.status).toBe(200);
    expect(start.body.status).toBe('IN_PROGRESS');

    const leave = await request(app)
      .post('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/leave')
      .set('Cookie', [`sh_session=${studentToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    expect(leave.status).toBe(200);
    expect(leave.body.status).toBe('LEFT');

    const close = await request(app)
      .patch('/api/courses/' + courseId + '/virtual-sessions/' + sessionId + '/status')
      .set('Cookie', [`sh_session=${directionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .send({ status: 'COMPLETED' });
    expect(close.status).toBe(200);
    expect(close.body.status).toBe('COMPLETED');
  });

  afterAll(async () => {
    await db.delete(virtualClassAttendance).where(eq(virtualClassAttendance.sessionId, sessionId || ''));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgId));
    await db.delete(personnel).where(eq(personnel.organizationId, orgId));
    await db.delete(virtualClassSessions).where(eq(virtualClassSessions.courseId, courseId));
    await db.delete(courses).where(eq(courses.id, courseId));
    await db.delete(students).where(eq(students.id, studentId));
    await db.delete(students).where(eq(students.id, outsiderStudentId));
    await db.delete(teachers).where(eq(teachers.id, teacherId));
    await db.delete(subjects).where(eq(subjects.id, subjectId));
    await db.delete(classes).where(eq(classes.id, classId));
    await db.delete(classes).where(eq(classes.id, outsiderClassId));
    for (const userId of [directionId, unprivilegedDirectionId, studentUserId, outsiderUserId]) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
      await db.delete(auditLogs).where(eq(auditLogs.userId, userId));
    }
    await db.delete(users).where(eq(users.organizationId, orgId));
    await db.delete(organizations).where(eq(organizations.id, orgId));
  });
});
