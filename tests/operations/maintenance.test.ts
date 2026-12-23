import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, personnel, personnelPermissions, sessions, auditLogs, maintenanceTickets, maintenanceTicketEvents,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('School maintenance workflow (Phase 5 N04)', () => {
  let app: any;
  let token: string;
  const orgA = 'org_maintenance_p5_a';
  const orgB = 'org_maintenance_p5_b';
  const directionId = 'usr_maintenance_p5_dir';
  const staffId = 'usr_maintenance_p5_staff';
  const foreignStaffId = 'usr_maintenance_p5_foreign';
  const csrf = 'csrf_maintenance_p5_test';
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
      { id: orgA, name: 'Maintenance A', code: 'MNA', status: 'ACTIVE' },
      { id: orgB, name: 'Maintenance B', code: 'MNB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: 'DIR-MNA', email: 'direction.maintenance.p5@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction maintenance A', isActive: true },
      { id: staffId, organizationId: orgA, institutionalId: 'STAFF-MNA', email: 'staff.maintenance.p5@test.ht', passwordHash: 'test', role: 'SERVICES_SCOLAIRES', fullName: 'Technicien maintenance A', isActive: true },
      { id: foreignStaffId, organizationId: orgB, institutionalId: 'STAFF-MNB', email: 'staff.maintenance.foreign.p5@test.ht', passwordHash: 'test', role: 'SERVICES_SCOLAIRES', fullName: 'Technicien autre école', isActive: true },
    ]).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, directionId, ['maintenance.read', 'maintenance.manage']);
    token = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-MNA',
      email: 'direction.maintenance.p5@test.ht', role: 'DIRECTION',
      fullName: 'Direction maintenance A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(maintenanceTicketEvents).where(eq(maintenanceTicketEvents.organizationId, orgA));
    await db.delete(maintenanceTickets).where(eq(maintenanceTickets.organizationId, orgA));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(users).where(eq(users.id, staffId));
    await db.delete(users).where(eq(users.id, foreignStaffId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('creates a traceable incident and only accepts a staff member from the same school', async () => {
    const invalidAssignee = await auth().post('/api/operations/maintenance', {
      title: 'Fuite d’eau', description: 'Fuite près du laboratoire',
      asset: 'Laboratoire', assetType: 'ROOM', priority: 'URGENT',
      assignedToUserId: foreignStaffId, dueDate: '2099-02-20', cost: 1250,
    });
    expect(invalidAssignee.status).toBe(400);

    const created = await auth().post('/api/operations/maintenance', {
      title: 'Fuite d’eau', description: 'Fuite près du laboratoire',
      asset: 'Laboratoire', assetType: 'ROOM', priority: 'URGENT',
      assignedToUserId: staffId, dueDate: '2099-02-20', cost: 1250,
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('PENDING');
    expect(created.body.assetType).toBe('ROOM');
    expect(created.body.assignedToUserId).toBe(staffId);
    expect(created.body.cost).toBe('1250.00');

    const personnel = await auth().get('/api/operations/maintenance/personnel');
    expect(personnel.status).toBe(200);
    expect(personnel.body.some((person: any) => person.id === staffId)).toBe(true);
    expect(personnel.body.some((person: any) => person.id === foreignStaffId)).toBe(false);

    const history = await auth().get(`/api/operations/maintenance/${created.body.id}/events`);
    expect(history.status).toBe(200);
    expect(history.body.some((event: any) => event.eventType === 'CREATED')).toBe(true);
  });

  it('enforces valid lifecycle transitions and records each change', async () => {
    const created = await auth().post('/api/operations/maintenance', {
      title: 'Prise électrique', description: 'Prise endommagée',
      asset: 'Salle 4', assetType: 'ROOM', priority: 'HIGH', cost: 200,
    });
    expect(created.status).toBe(201);

    const suspendedBeforeStart = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'SUSPENDED' });
    expect(suspendedBeforeStart.status).toBe(400);

    const started = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'IN_PROGRESS' });
    expect(started.status).toBe(200);
    const suspended = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'SUSPENDED', note: 'Attente de pièces' });
    expect(suspended.status).toBe(200);
    const resumed = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'IN_PROGRESS' });
    expect(resumed.status).toBe(200);
    const completed = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'COMPLETED' });
    expect(completed.status).toBe(200);
    expect(completed.body.completedAt).toBeTruthy();

    const reopened = await auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'IN_PROGRESS' });
    expect(reopened.status).toBe(400);
    const history = await auth().get(`/api/operations/maintenance/${created.body.id}/events`);
    expect(history.body.filter((event: any) => event.eventType === 'STATUS_CHANGED')).toHaveLength(4);
  });

  it('validates real costs and prevents cross-school ticket disclosure', async () => {
    const created = await auth().post('/api/operations/maintenance', {
      title: 'Fenêtre cassée', description: 'Vitre à remplacer',
      asset: 'Bâtiment A', assetType: 'BUILDING', priority: 'MEDIUM',
    });
    expect(created.status).toBe(201);
    const invalidCost = await auth().patch(`/api/operations/maintenance/${created.body.id}/costs`, { actualCost: -10 });
    expect(invalidCost.status).toBe(400);
    const updatedCost = await auth().patch(`/api/operations/maintenance/${created.body.id}/costs`, { actualCost: 475, note: 'Achat de vitre' });
    expect(updatedCost.status).toBe(200);
    expect(updatedCost.body.actualCost).toBe('475.00');

    const foreign = await auth().get('/api/operations/maintenance/unknown-ticket-from-another-school/events');
    expect(foreign.status).toBe(404);
    const listed = await auth().get('/api/operations/maintenance');
    expect(listed.status).toBe(200);
    expect(listed.body.every((ticket: any) => ticket.organizationId === orgA)).toBe(true);
  });

  it('serializes competing status transitions and keeps terminal records closed', async () => {
    const created = await auth().post('/api/operations/maintenance', {
      title: 'Porte bloquée', description: 'Serrure à remplacer',
      asset: 'Entrée principale', assetType: 'BUILDING', priority: 'HIGH',
    });
    expect(created.status).toBe(201);
    const results = await Promise.all([
      auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'IN_PROGRESS' }),
      auth().patch(`/api/operations/maintenance/${created.body.id}/status`, { status: 'CANCELLED' }),
    ]);
    const successful = results.filter((result: any) => result.status === 200);
    const rejected = results.filter((result: any) => result.status === 400);
    // These are two valid transitions from PENDING. If IN_PROGRESS is serialized first,
    // CANCELLED is also valid from IN_PROGRESS; if CANCELLED wins first, IN_PROGRESS
    // must be rejected. Both outcomes are valid serialized executions.
    expect(successful.length).toBeGreaterThanOrEqual(1);
    expect(successful.length).toBeLessThanOrEqual(2);
    expect(rejected.length + successful.length).toBe(2);
    const [finalTicket] = await db.select({ status: maintenanceTickets.status })
      .from(maintenanceTickets)
      .where(eq(maintenanceTickets.id, created.body.id))
      .limit(1);
    expect(['IN_PROGRESS', 'CANCELLED']).toContain(finalTicket.status);
    const history = await auth().get(`/api/operations/maintenance/${created.body.id}/events`);
    const statusEvents = history.body.filter((event: any) => event.eventType === 'STATUS_CHANGED');
    expect(statusEvents).toHaveLength(successful.length);
    if (successful.length === 2) {
      const transitions = statusEvents
        .map((event: any) => [event.previousStatus, event.nextStatus])
        .sort((a: string[], b: string[]) => a[0].localeCompare(b[0]));
      expect(transitions).toEqual([
        ['IN_PROGRESS', 'CANCELLED'],
        ['PENDING', 'IN_PROGRESS'],
      ]);
      expect(finalTicket.status).toBe('CANCELLED');
    }
  });
});
