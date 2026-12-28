import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, students, sessions, auditLogs, transportVehicles, transportRoutes, transportAssignments } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('School transport lifecycle (Phase 5 N01)', () => {
  let app: any;
  let token: string;
  const orgA = 'org_transport_p5_a';
  const orgB = 'org_transport_p5_b';
  const directionId = 'usr_transport_p5_dir';
  const studentA1 = 'stu_transport_p5_a1';
  const studentA2 = 'stu_transport_p5_a2';
  const studentB = 'stu_transport_p5_b1';
  const csrf = 'csrf_transport_p5_test';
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
      { id: orgA, name: 'Transport A', code: 'TRPA', status: 'ACTIVE' },
      { id: orgB, name: 'Transport B', code: 'TRPB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-TRPA',
      email: 'direction.transport.p5@test.ht', passwordHash: 'test', role: 'DIRECTION',
      fullName: 'Direction transport A', isActive: true,
    }).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentA1, organizationId: orgA, matricule: 'TRPA-001', firstName: 'Élève', lastName: 'Un', gender: 'M', birthDate: '2012-01-01', status: 'ENROLLED' },
      { id: studentA2, organizationId: orgA, matricule: 'TRPA-002', firstName: 'Élève', lastName: 'Deux', gender: 'F', birthDate: '2012-02-01', status: 'ENROLLED' },
      { id: studentB, organizationId: orgB, matricule: 'TRPB-001', firstName: 'Élève', lastName: 'Autre', gender: 'M', birthDate: '2012-03-01', status: 'ENROLLED' },
    ]).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, directionId, ['transport.read', 'transport.manage']);
    token = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-TRPA',
      email: 'direction.transport.p5@test.ht', role: 'DIRECTION',
      fullName: 'Direction transport A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(transportAssignments).where(eq(transportAssignments.organizationId, orgA));
    await db.delete(transportRoutes).where(eq(transportRoutes.organizationId, orgA));
    await db.delete(transportVehicles).where(eq(transportVehicles.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgB));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('enforces vehicle capacity, tenant isolation and safe lifecycle transitions', async () => {
    const vehicle = await auth().post('/api/operations/transport/vehicles', {
      plateNumber: 'HT-TRP-501', model: 'Minibus', capacity: 1,
      driverName: 'Chauffeur Test', driverPhone: '+50900000000',
    });
    expect(vehicle.status).toBe(201);

    const duplicatePlate = await auth().post('/api/operations/transport/vehicles', {
      plateNumber: 'ht-trp-501', model: 'Autre minibus', capacity: 12,
      driverName: 'Autre chauffeur', driverPhone: '+50900000001',
    });
    expect(duplicatePlate.status).not.toBe(201);

    const route = await auth().post('/api/operations/transport/routes', {
      name: 'Centre-ville', stops: 'Arrêt A; Arrêt B', scheduleTime: '07:00',
      vehicleId: vehicle.body.id,
    });
    expect(route.status).toBe(201);
    expect(route.body.status).toBe('ACTIVE');

    const first = await auth().post('/api/operations/transport/assignments', { studentId: studentA1, routeId: route.body.id });
    expect(first.status).toBe(201);

    const full = await auth().post('/api/operations/transport/assignments', { studentId: studentA2, routeId: route.body.id });
    expect(full.status).toBe(400);
    expect(full.body.error).toContain('capacité');

    const crossTenant = await auth().post('/api/operations/transport/assignments', { studentId: studentB, routeId: route.body.id });
    expect(crossTenant.status).toBe(400);

    const routeBlocked = await auth().patch(`/api/operations/transport/routes/${route.body.id}/status`, { status: 'INACTIVE' });
    expect(routeBlocked.status).toBe(400);

    const vehicleBlocked = await auth().patch(`/api/operations/transport/vehicles/${vehicle.body.id}/status`, { status: 'MAINTENANCE' });
    expect(vehicleBlocked.status).toBe(400);

    const suspended = await auth().patch(`/api/operations/transport/assignments/${first.body.id}/status`, { status: 'SUSPENDED' });
    expect(suspended.status).toBe(200);

    const second = await auth().post('/api/operations/transport/assignments', { studentId: studentA2, routeId: route.body.id });
    expect(second.status).toBe(201);

    const ended = await auth().patch(`/api/operations/transport/assignments/${second.body.id}/status`, { status: 'ENDED' });
    expect(ended.status).toBe(200);
    const cannotReactivateEnded = await auth().patch(`/api/operations/transport/assignments/${second.body.id}/status`, { status: 'ACTIVE' });
    expect(cannotReactivateEnded.status).toBe(400);
    const routeInactive = await auth().patch(`/api/operations/transport/routes/${route.body.id}/status`, { status: 'INACTIVE' });
    expect(routeInactive.status).toBe(200);
    const vehicleMaintenance = await auth().patch(`/api/operations/transport/vehicles/${vehicle.body.id}/status`, { status: 'MAINTENANCE' });
    expect(vehicleMaintenance.status).toBe(200);
    const cannotReactivateRoute = await auth().patch(`/api/operations/transport/routes/${route.body.id}/status`, { status: 'ACTIVE' });
    expect(cannotReactivateRoute.status).toBe(400);
  });

  it('serializes concurrent assignments against the same vehicle capacity', async () => {
    const vehicle = await auth().post('/api/operations/transport/vehicles', {
      plateNumber: 'HT-TRP-502', model: 'Bus compact', capacity: 1,
      driverName: 'Chauffeur Test 2', driverPhone: '+50900000002',
    });
    const route = await auth().post('/api/operations/transport/routes', {
      name: 'Route concurrence', stops: 'Arrêt C', scheduleTime: '08:00',
      vehicleId: vehicle.body.id,
    });
    expect(vehicle.status).toBe(201);
    expect(route.status).toBe(201);
    const results = await Promise.all([
      auth().post('/api/operations/transport/assignments', { studentId: studentA1, routeId: route.body.id }),
      auth().post('/api/operations/transport/assignments', { studentId: studentA2, routeId: route.body.id }),
    ]);
    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status !== 201)).toHaveLength(1);
  });
});
