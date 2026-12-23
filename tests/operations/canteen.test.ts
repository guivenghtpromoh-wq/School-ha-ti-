import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, students, sessions, auditLogs, canteenMenus, canteenSubscriptions } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('School canteen lifecycle (Phase 5 N02)', () => {
  let app: any;
  let token: string;
  const orgA = 'org_canteen_p5_a';
  const orgB = 'org_canteen_p5_b';
  const directionId = 'usr_canteen_p5_dir';
  const studentA1 = 'stu_canteen_p5_a1';
  const studentA2 = 'stu_canteen_p5_a2';
  const studentB = 'stu_canteen_p5_b1';
  const csrf = 'csrf_canteen_p5_test';
  const auth = () => {
    const apply = (test: any) => test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any) => apply(request(app).post(path).send(body)),
      patch: (path: string, body: any) => apply(request(app).patch(path).send(body)),
    };
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Cantine A', code: 'CANTA', status: 'ACTIVE' },
      { id: orgB, name: 'Cantine B', code: 'CANTB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CANTA',
      email: 'direction.canteen.p5@test.ht', passwordHash: 'test', role: 'DIRECTION',
      fullName: 'Direction cantine A', isActive: true,
    }).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, directionId, ['canteen.read', 'canteen.manage']);
    await db.insert(students).values([
      { id: studentA1, organizationId: orgA, matricule: 'CANTA-001', firstName: 'Élève', lastName: 'Un', gender: 'M', birthDate: '2012-01-01', status: 'ENROLLED' },
      { id: studentA2, organizationId: orgA, matricule: 'CANTA-002', firstName: 'Élève', lastName: 'Deux', gender: 'F', birthDate: '2012-02-01', status: 'ENROLLED' },
      { id: studentB, organizationId: orgB, matricule: 'CANTB-001', firstName: 'Élève', lastName: 'Autre', gender: 'M', birthDate: '2012-03-01', status: 'ENROLLED' },
    ]).onConflictDoNothing();
    token = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CANTA',
      email: 'direction.canteen.p5@test.ht', role: 'DIRECTION',
      fullName: 'Direction cantine A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(canteenSubscriptions).where(eq(canteenSubscriptions.organizationId, orgA));
    await db.delete(canteenMenus).where(eq(canteenMenus.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgB));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('validates weekly menus and enforces publication lifecycle', async () => {
    const invalidWeek = await auth().post('/api/operations/canteen/menus', {
      weekDate: '2099-01-06', dayOfWeek: 1, mealDescription: 'Riz et haricots',
    });
    expect(invalidWeek.status).toBe(400);

    const created = await auth().post('/api/operations/canteen/menus', {
      weekDate: '2099-01-05', dayOfWeek: 1, mealDescription: 'Riz, haricots et légumes',
      allergens: 'Arachides',
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('DRAFT');

    const duplicate = await auth().post('/api/operations/canteen/menus', {
      weekDate: '2099-01-05', dayOfWeek: 1, mealDescription: 'Menu dupliqué',
    });
    expect(duplicate.status).not.toBe(201);

    const published = await auth().patch(`/api/operations/canteen/menus/${created.body.id}/status`, { status: 'PUBLISHED' });
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('PUBLISHED');

    const archived = await auth().patch(`/api/operations/canteen/menus/${created.body.id}/status`, { status: 'ARCHIVED' });
    expect(archived.status).toBe(200);
    const cannotRepublish = await auth().patch(`/api/operations/canteen/menus/${created.body.id}/status`, { status: 'PUBLISHED' });
    expect(cannotRepublish.status).toBe(400);
  });

  it('enforces tenant isolation and one active subscription per student', async () => {
    const crossTenant = await auth().post('/api/operations/canteen/subscriptions', {
      studentId: studentB, planType: 'MONTHLY', validUntil: '2099-12-31',
    });
    expect(crossTenant.status).toBe(400);

    const first = await auth().post('/api/operations/canteen/subscriptions', {
      studentId: studentA1, planType: 'MONTHLY', validUntil: '2099-12-31',
    });
    expect(first.status).toBe(201);

    const duplicate = await auth().post('/api/operations/canteen/subscriptions', {
      studentId: studentA1, planType: 'ANNUAL', validUntil: '2099-12-31',
    });
    expect(duplicate.status).toBe(400);

    const suspended = await auth().patch(`/api/operations/canteen/subscriptions/${first.body.id}/status`, { status: 'SUSPENDED' });
    expect(suspended.status).toBe(200);

    const second = await auth().post('/api/operations/canteen/subscriptions', {
      studentId: studentA1, planType: 'DAILY', validUntil: '2099-12-31',
    });
    expect(second.status).toBe(201);

    const cannotReactivate = await auth().patch(`/api/operations/canteen/subscriptions/${first.body.id}/status`, { status: 'ACTIVE' });
    expect(cannotReactivate.status).toBe(400);

    const ended = await auth().patch(`/api/operations/canteen/subscriptions/${second.body.id}/status`, { status: 'ENDED' });
    expect(ended.status).toBe(200);
    const cannotReactivateEnded = await auth().patch(`/api/operations/canteen/subscriptions/${second.body.id}/status`, { status: 'ACTIVE' });
    expect(cannotReactivateEnded.status).toBe(400);
  });
});
