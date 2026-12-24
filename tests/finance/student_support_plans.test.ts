import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, students, sessions, auditLogs, studentSupportPlans, studentSupportGoals, studentSupportActions, studentSupportReviews } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
import { eq } from 'drizzle-orm';

describe('Individual student support plans (N02)', () => {
  let app: any;
  let sessionToken: string;
  let teacherSessionToken: string;
  const orgA = 'org_support_plan_a';
  const orgB = 'org_support_plan_b';
  const csrf = 'csrf_support_plan_test';
  const dirId = 'usr_support_plan_dir';
  const studentId = 'std_support_plan_a';
  const crossStudentId = 'std_support_plan_b';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Établissement accompagnement A', code: 'SUPA', status: 'ACTIVE' },
      { id: orgB, name: 'Établissement accompagnement B', code: 'SUPB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: dirId, organizationId: orgA, institutionalId: 'DIR-SUP-A', email: 'direction.support.a@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction A', isActive: true },
      { id: 'usr_support_plan_other', organizationId: orgB, institutionalId: 'DIR-SUP-B', email: 'direction.support.b@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction B', isActive: true },
      { id: 'usr_support_plan_assignee', organizationId: orgA, institutionalId: 'STAFF-SUP-A', email: 'staff.support.a@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Responsable A', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentId, organizationId: orgA, matricule: 'SUP-A-001', firstName: 'Élève', lastName: 'A', gender: 'F', birthDate: '2012-01-01', status: 'ENROLLED' },
      { id: crossStudentId, organizationId: orgB, matricule: 'SUP-B-001', firstName: 'Élève', lastName: 'B', gender: 'M', birthDate: '2012-01-01', status: 'ENROLLED' },
    ]).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, dirId, ['student.support.read', 'student.support.manage']);
    sessionToken = await createSession({ id: dirId, organizationId: orgA, institutionalId: 'DIR-SUP-A', email: 'direction.support.a@test.ht', role: 'DIRECTION', fullName: 'Direction A', phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString() } as any);
    teacherSessionToken = await createSession({ id: 'usr_support_plan_assignee', organizationId: orgA, institutionalId: 'STAFF-SUP-A', email: 'staff.support.a@test.ht', role: 'PROFESSEUR', fullName: 'Responsable A', phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString() } as any);
  });

  afterAll(async () => {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, orgA));
    await db.delete(sessions).where(eq(sessions.userId, dirId));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_support_plan_assignee'));
    await db.delete(studentSupportReviews).where(eq(studentSupportReviews.organizationId, orgA));
    await db.delete(studentSupportActions).where(eq(studentSupportActions.organizationId, orgA));
    await db.delete(studentSupportGoals).where(eq(studentSupportGoals.organizationId, orgA));
    await db.delete(studentSupportPlans).where(eq(studentSupportPlans.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgA));
  });

  const auth = () => {
    const applyAuth = (test: any) => test
      .set('Cookie', [`sh_session=${sessionToken}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => applyAuth(request(app).get(path)),
      post: (path: string) => applyAuth(request(app).post(path)),
      patch: (path: string) => applyAuth(request(app).patch(path)),
    };
  };

  it('creates, tracks and closes a private plan with tenant isolation', async () => {
    const cross = await auth().post(`/api/students/${crossStudentId}/support-plans`).send({
      title: 'Plan interdit', responsibleUserId: 'usr_support_plan_assignee',
      startDate: '2026-12-18', targetDate: '2027-01-20',
    });
    expect(cross.status).toBe(404);

    const created = await auth().post(`/api/students/${studentId}/support-plans`).send({
      title: 'Accompagnement pédagogique', context: 'Contexte confidentiel',
      responsibleUserId: 'usr_support_plan_assignee', startDate: '2026-12-18', targetDate: '2027-01-20',
    });
    expect(created.status).toBe(201);
    const planId = created.body.id;

    const goal = await auth().post(`/api/students/support-plans/${planId}/goals`).send({
      title: 'Renforcer la lecture', description: 'Séances de lecture suivies',
      successCriteria: 'Critères à examiner avec l’équipe', targetDate: '2027-01-15',
    });
    expect(goal.status).toBe(201);

    const action = await auth().post(`/api/students/support-plans/${planId}/actions`).send({
      title: 'Organiser une séance de tutorat', responsibleUserId: 'usr_support_plan_assignee',
      goalId: goal.body.id, dueDate: '2027-01-05',
    });
    expect(action.status).toBe(201);

    const review = await auth().post(`/api/students/support-plans/${planId}/reviews`).send({
      progressSummary: 'Premier suivi avec la direction.', nextSteps: 'Poursuivre le tutorat.',
    });
    expect(review.status).toBe(201);

    const forbidden = await request(app).get(`/api/students/support-plans/${planId}`)
      .set('Cookie', [`sh_session=${teacherSessionToken}`]);
    expect(forbidden.status).toBe(403);

    const detail = await auth().get(`/api/students/support-plans/${planId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.goals).toHaveLength(1);
    expect(detail.body.actions).toHaveLength(1);
    expect(detail.body.reviews).toHaveLength(1);
    expect(detail.headers['cache-control']).toContain('no-store');

    const closed = await auth().patch(`/api/students/support-plans/${planId}`).send({ status: 'CLOSED' });
    expect(closed.status).toBe(200);
    const cannotAddReview = await auth().post(`/api/students/support-plans/${planId}/reviews`).send({ progressSummary: 'Après clôture' });
    expect(cannotAddReview.status).toBe(409);
  });
});
