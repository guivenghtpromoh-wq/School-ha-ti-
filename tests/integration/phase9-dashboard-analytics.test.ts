import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions, students, guardians, studentGuardians, auditLogs } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Phase 9 dashboard analytics access control', () => {
  let app: any;
  let directionToken: string;
  let teacherToken: string;
  let accountingToken: string;
  let studentToken: string;
  let parentToken: string;
  const org = 'org_phase9_dashboard';
  const directionId = 'usr_phase9_dashboard_direction';
  const teacherId = 'usr_phase9_dashboard_teacher';
  const accountingId = 'usr_phase9_dashboard_accounting';
  const studentUserId = 'usr_phase9_dashboard_student';
  const parentUserId = 'usr_phase9_dashboard_parent';
  const studentId = 'std_phase9_dashboard_student';
  const guardianId = 'gua_phase9_dashboard_parent';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: org, name: 'Établissement analytique phase 9', code: 'P9ANA', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: org, institutionalId: 'DIR-P9', email: 'direction.p9.analytics@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction phase 9', isActive: true },
      { id: teacherId, organizationId: org, institutionalId: 'PROF-P9', email: 'teacher.p9.analytics@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur phase 9', isActive: true },
      { id: accountingId, organizationId: org, institutionalId: 'COMP-P9', email: 'accounting.p9.analytics@test.ht', passwordHash: 'test', role: 'COMPTABILITE', fullName: 'Comptabilité phase 9', isActive: true },
      { id: studentUserId, organizationId: org, institutionalId: 'ELEVE-P9', email: 'student.p9.analytics@test.ht', passwordHash: 'test', role: 'ELEVE', fullName: 'Élève phase 9', isActive: true },
      { id: parentUserId, organizationId: org, institutionalId: 'PARENT-P9', email: 'parent.p9.analytics@test.ht', passwordHash: 'test', role: 'PARENT', fullName: 'Parent phase 9', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(students).values({
      id: studentId, organizationId: org, userId: studentUserId, matricule: 'STD-P9',
      firstName: 'Élève', lastName: 'Phase 9', gender: 'F', birthDate: '2010-01-01', status: 'ENROLLED',
    }).onConflictDoNothing();
    await db.insert(guardians).values({
      id: guardianId, organizationId: org, userId: parentUserId, relationship: 'Parent',
    }).onConflictDoNothing();
    await db.insert(studentGuardians).values({
      id: 'sg_phase9_dashboard_parent_student', organizationId: org, studentId, guardianId, isPrimary: true,
    }).onConflictDoNothing();
    directionToken = await createSession({
      id: directionId, organizationId: org, institutionalId: 'DIR-P9', email: 'direction.p9.analytics@test.ht',
      role: 'DIRECTION', scope: 'SCHOOL', fullName: 'Direction phase 9', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    teacherToken = await createSession({
      id: teacherId, organizationId: org, institutionalId: 'PROF-P9', email: 'teacher.p9.analytics@test.ht',
      role: 'PROFESSEUR', scope: 'SCHOOL', fullName: 'Professeur phase 9', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    accountingToken = await createSession({
      id: accountingId, organizationId: org, institutionalId: 'COMP-P9', email: 'accounting.p9.analytics@test.ht',
      role: 'COMPTABILITE', scope: 'SCHOOL', fullName: 'Comptabilité phase 9', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    studentToken = await createSession({
      id: studentUserId, organizationId: org, institutionalId: 'ELEVE-P9', email: 'student.p9.analytics@test.ht',
      role: 'ELEVE', scope: 'SCHOOL', fullName: 'Élève phase 9', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    parentToken = await createSession({
      id: parentUserId, organizationId: org, institutionalId: 'PARENT-P9', email: 'parent.p9.analytics@test.ht',
      role: 'PARENT', scope: 'SCHOOL', fullName: 'Parent phase 9', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(studentGuardians).where(eq(studentGuardians.id, 'sg_phase9_dashboard_parent_student'));
    await db.delete(guardians).where(eq(guardians.id, guardianId));
    await db.delete(students).where(eq(students.id, studentId));
    await db.delete(sessions).where(eq(sessions.userId, studentUserId));
    await db.delete(sessions).where(eq(sessions.userId, parentUserId));
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(sessions).where(eq(sessions.userId, accountingId));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('returns academic analytics only for the student and children linked to the parent', async () => {
    for (const token of [studentToken, parentToken]) {
      const response = await request(app).get('/api/dashboard/analytics').set('Cookie', `sh_session=${token}`);
      expect(response.status).toBe(200);
      expect(response.body.trends.attendance).toEqual([]);
      expect(response.body.trends.grades).toEqual([]);
      expect(response.body.options.classes).toEqual([]);
      expect(response.body.options.subjects).toEqual([]);
      expect(JSON.stringify(response.body)).not.toContain(studentId);
      expect(response.headers['cache-control']).toContain('no-store');
    }
    const accounting = await request(app).get('/api/dashboard/analytics').set('Cookie', `sh_session=${accountingToken}`);
    expect(accounting.status).toBe(403);
  });

  it('returns finance aggregates to Direction only', async () => {
    const direction = await request(app).get('/api/dashboard/stats').set('Cookie', `sh_session=${directionToken}`);
    expect(direction.status).toBe(200);
    expect(direction.body).toHaveProperty('invoicesCount');
    expect(direction.body).toHaveProperty('paymentsCount');
    expect(direction.body).toHaveProperty('totalCashBalance');

    const teacher = await request(app).get('/api/dashboard/stats').set('Cookie', `sh_session=${teacherToken}`);
    expect(teacher.status).toBe(200);
    expect(teacher.body).not.toHaveProperty('studentsCount');
    expect(teacher.body).not.toHaveProperty('teachersCount');
    expect(teacher.body).not.toHaveProperty('classesCount');
    expect(teacher.body).not.toHaveProperty('invoicesCount');
    expect(teacher.body).not.toHaveProperty('paymentsCount');
    expect(teacher.body).not.toHaveProperty('totalCashBalance');
    expect(teacher.headers['cache-control']).toContain('no-store');

    const accounting = await request(app).get('/api/dashboard/stats').set('Cookie', `sh_session=${accountingToken}`);
    expect(accounting.status).toBe(200);
    expect(accounting.body).toHaveProperty('invoicesCount');
    expect(accounting.body).toHaveProperty('paymentsCount');
    expect(accounting.body).toHaveProperty('totalCashBalance');
    expect(accounting.headers['cache-control']).toContain('no-store');
  });
});
