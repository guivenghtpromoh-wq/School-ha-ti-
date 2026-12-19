import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, personnel, personnelPermissions,
  students, healthRecords, healthRecordEvents,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('School health records (Phase 5 N06)', () => {
  let app: any;
  let authorizedToken: string;
  let deniedToken: string;
  let teacherToken: string;
  const orgA = 'org_health_p6_a';
  const orgB = 'org_health_p6_b';
  const directionId = 'usr_health_p6_direction';
  const deniedDirectionId = 'usr_health_p6_denied';
  const teacherId = 'usr_health_p6_teacher';
  const studentId = 'student_health_p6_a';
  const concurrentStudentId = 'student_health_p6_concurrent';
  const foreignStudentId = 'student_health_p6_b';
  const csrf = 'csrf_health_p6_test';

  const auth = (token: string) => {
    const apply = (test: any) => test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      put: (path: string, body: any) => apply(request(app).put(path).send(body)),
      post: (path: string, body: any = {}) => apply(request(app).post(path).send(body)),
    };
  };
  const authorized = () => auth(authorizedToken);
  const denied = () => auth(deniedToken);
  const teacher = () => auth(teacherToken);

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Health School A', code: 'HSA', status: 'ACTIVE' },
      { id: orgB, name: 'Health School B', code: 'HSB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: 'DIR-HSA', email: 'direction.health.p6@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction Santé A', isActive: true },
      { id: deniedDirectionId, organizationId: orgA, institutionalId: 'DIR-HSA-2', email: 'denied.health.p6@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction sans habilitation', isActive: true },
      { id: teacherId, organizationId: orgA, institutionalId: 'PROF-HSA', email: 'teacher.health.p6@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur Santé A', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(personnel).values([
      { id: 'personnel_health_p6_direction', organizationId: orgA, userId: directionId, matricule: 'P-DIR-HSA', firstName: 'Direction', lastName: 'Santé', gender: 'M', functionTitle: 'Direction', status: 'ACTIVE' },
      { id: 'personnel_health_p6_denied', organizationId: orgA, userId: deniedDirectionId, matricule: 'P-DIR-HSA-2', firstName: 'Direction', lastName: 'Sans habilitation', gender: 'F', functionTitle: 'Direction', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(personnelPermissions).values([
      { id: 'perm_health_p6_read', organizationId: orgA, personnelId: 'personnel_health_p6_direction', permission: 'student.health.read', grantedByUserId: directionId },
      { id: 'perm_health_p6_manage', organizationId: orgA, personnelId: 'personnel_health_p6_direction', permission: 'student.health.manage', grantedByUserId: directionId },
    ]).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentId, organizationId: orgA, matricule: 'HSA-001', firstName: 'Élève', lastName: 'Santé', gender: 'F', birthDate: '2012-04-05', status: 'ENROLLED' },
      { id: concurrentStudentId, organizationId: orgA, matricule: 'HSA-002', firstName: 'Élève', lastName: 'Concurrent', gender: 'M', birthDate: '2013-07-09', status: 'ENROLLED' },
      { id: foreignStudentId, organizationId: orgB, matricule: 'HSB-001', firstName: 'Autre', lastName: 'École', gender: 'M', birthDate: '2011-06-10', status: 'ENROLLED' },
    ]).onConflictDoNothing();

    authorizedToken = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-HSA',
      email: 'direction.health.p6@test.ht', role: 'DIRECTION', fullName: 'Direction Santé A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    deniedToken = await createSession({
      id: deniedDirectionId, organizationId: orgA, institutionalId: 'DIR-HSA-2',
      email: 'denied.health.p6@test.ht', role: 'DIRECTION', fullName: 'Direction sans habilitation',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    teacherToken = await createSession({
      id: teacherId, organizationId: orgA, institutionalId: 'PROF-HSA',
      email: 'teacher.health.p6@test.ht', role: 'PROFESSEUR', fullName: 'Professeur Santé A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, deniedDirectionId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, deniedDirectionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, teacherId));
    await db.delete(healthRecordEvents).where(eq(healthRecordEvents.organizationId, orgA));
    await db.delete(healthRecords).where(eq(healthRecords.organizationId, orgA));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(students).where(and(eq(students.organizationId, orgA), eq(students.id, studentId)));
    await db.delete(students).where(and(eq(students.organizationId, orgA), eq(students.id, concurrentStudentId)));
    await db.delete(students).where(and(eq(students.organizationId, orgB), eq(students.id, foreignStudentId)));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(users).where(eq(users.id, deniedDirectionId));
    await db.delete(users).where(eq(users.id, teacherId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('requires an explicit health permission and never exposes medical records to teachers', async () => {
    expect((await denied().get('/api/operations/health')).status).toBe(403);
    expect((await teacher().get('/api/operations/health')).status).toBe(403);
    expect((await teacher().get('/api/operations/health/students')).status).toBe(403);
  });

  it('creates a private record, validates fields and returns only a redacted directory summary', async () => {
    const invalidBloodGroup = await authorized().put(`/api/operations/health/${studentId}`, { bloodGroup: 'X+' });
    expect(invalidBloodGroup.status).toBe(400);
    const tooLong = await authorized().put(`/api/operations/health/${studentId}`, { medicalNotes: 'x'.repeat(3001) });
    expect(tooLong.status).toBe(400);

    const created = await authorized().put(`/api/operations/health/${studentId}`, {
      bloodGroup: 'o+', allergies: 'Arachides — réaction sévère',
      emergencyInstructions: 'Contacter le parent référent immédiatement.',
      medicalNotes: 'Information confidentielle à ne pas exposer dans la liste.',
    });
    expect(created.status).toBe(200);
    expect(created.body.bloodGroup).toBe('O+');
    expect(created.body.createdByUserId).toBe(directionId);

    const list = await authorized().get('/api/operations/health');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].studentName).toBe('Élève Santé');
    expect(list.body[0].hasAllergies).toBe(true);
    expect(list.body[0]).not.toHaveProperty('allergies');
    expect(list.body[0]).not.toHaveProperty('emergencyInstructions');
    expect(list.body[0]).not.toHaveProperty('medicalNotes');

    const detail = await authorized().get(`/api/operations/health/${studentId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.allergies).toBe('Arachides — réaction sévère');
    expect(detail.headers['cache-control']).toContain('no-store');

    const history = await authorized().get(`/api/operations/health/${studentId}/events`);
    expect(history.status).toBe(200);
    expect(history.body[0].eventType).toBe('CREATED');
    expect(history.body[0].changedFields).toContain('medicalNotes');
    expect(history.body[0]).not.toHaveProperty('medicalNotes');
    expect(history.body[0].performerName).toBe('Direction Santé A');
  });

  it('records metadata-only changes and requires a fresh review after an edit', async () => {
    const update = await authorized().put(`/api/operations/health/${studentId}`, {
      bloodGroup: 'A+', allergies: 'Pollen', emergencyInstructions: 'Appeler le parent.',
      medicalNotes: 'Notes révisées.',
    });
    expect(update.status).toBe(200);
    expect(update.body.reviewedAt).toBeNull();

    const reviewed = await authorized().post(`/api/operations/health/${studentId}/review`);
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.reviewedAt).toBeTruthy();
    expect(reviewed.body.reviewedByUserId).toBe(directionId);

    const history = await authorized().get(`/api/operations/health/${studentId}/events`);
    expect(history.body.map((event: any) => event.eventType)).toContain('UPDATED');
    expect(history.body.map((event: any) => event.eventType)).toContain('REVIEWED');
    expect(history.body.every((event: any) => !('allergies' in event) && !('medicalNotes' in event))).toBe(true);
  });

  it('isolates student records across organizations', async () => {
    const foreignRead = await authorized().get(`/api/operations/health/${foreignStudentId}`);
    expect(foreignRead.status).toBe(404);
    const foreignWrite = await authorized().put(`/api/operations/health/${foreignStudentId}`, { bloodGroup: 'A+' });
    expect(foreignWrite.status).toBe(404);
    const records = await db.select().from(healthRecords).where(eq(healthRecords.organizationId, orgA));
    expect(records.every((record: any) => record.studentId !== foreignStudentId)).toBe(true);
  });

  it('serializes simultaneous writes into one record and preserves both metadata events', async () => {
    const responses = await Promise.all([
      authorized().put(`/api/operations/health/${concurrentStudentId}`, { bloodGroup: 'B+', allergies: 'Latex', medicalNotes: 'Version A' }),
      authorized().put(`/api/operations/health/${concurrentStudentId}`, { bloodGroup: 'AB-', allergies: 'Pollen', medicalNotes: 'Version B' }),
    ]);
    expect(responses.map((response) => response.status).every((status) => status === 200)).toBe(true);
    const records = await db.select().from(healthRecords).where(eq(healthRecords.organizationId, orgA));
    expect(records.filter((record: any) => record.studentId === concurrentStudentId)).toHaveLength(1);
    const events = await db.select().from(healthRecordEvents)
      .where(and(eq(healthRecordEvents.organizationId, orgA), eq(healthRecordEvents.studentId, concurrentStudentId)));
    expect(events.filter((event: any) => ['CREATED', 'UPDATED'].includes(event.eventType))).toHaveLength(2);
  });
});
