import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, personnel, personnelPermissions,
  students, disciplineIncidents, disciplineIncidentEvents,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('School discipline incidents (Phase 5 N07)', () => {
  let app: any;
  let authorizedToken: string;
  let deniedToken: string;
  let teacherToken: string;
  const orgA = 'org_discipline_p7_a';
  const orgB = 'org_discipline_p7_b';
  const directionId = 'usr_discipline_p7_direction';
  const deniedDirectionId = 'usr_discipline_p7_denied';
  const servicesId = 'usr_discipline_p7_services';
  const teacherId = 'usr_discipline_p7_teacher';
  const foreignReporterId = 'usr_discipline_p7_foreign';
  const studentId = 'student_discipline_p7_a';
  const foreignStudentId = 'student_discipline_p7_b';
  const foreignIncidentId = 'incident_discipline_p7_foreign';
  const csrf = 'csrf_discipline_p7_test';

  const auth = (token: string) => {
    const apply = (test: any) => test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any = {}) => apply(request(app).post(path).send(body)),
      patch: (path: string, body: any = {}) => apply(request(app).patch(path).send(body)),
    };
  };
  const authorized = () => auth(authorizedToken);
  const denied = () => auth(deniedToken);
  const teacher = () => auth(teacherToken);

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Discipline School A', code: 'DSA', status: 'ACTIVE' },
      { id: orgB, name: 'Discipline School B', code: 'DSB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: 'DIR-DSA', email: 'direction.discipline.p7@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction Discipline A', isActive: true },
      { id: deniedDirectionId, organizationId: orgA, institutionalId: 'DIR-DSA-2', email: 'denied.discipline.p7@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction sans accès', isActive: true },
      { id: servicesId, organizationId: orgA, institutionalId: 'SERV-DSA', email: 'services.discipline.p7@test.ht', passwordHash: 'test', role: 'SERVICES_SCOLAIRES', fullName: 'Responsable vie scolaire', isActive: true },
      { id: teacherId, organizationId: orgA, institutionalId: 'PROF-DSA', email: 'teacher.discipline.p7@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Professeur DSA', isActive: true },
      { id: foreignReporterId, organizationId: orgB, institutionalId: 'DIR-DSB', email: 'direction.foreign.discipline.p7@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction école B', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(personnel).values([
      { id: 'personnel_discipline_p7_direction', organizationId: orgA, userId: directionId, matricule: 'P-DIR-DSA', firstName: 'Direction', lastName: 'Discipline', gender: 'M', functionTitle: 'Direction', status: 'ACTIVE' },
      { id: 'personnel_discipline_p7_denied', organizationId: orgA, userId: deniedDirectionId, matricule: 'P-DIR-DSA-2', firstName: 'Direction', lastName: 'Sans accès', gender: 'F', functionTitle: 'Direction', status: 'ACTIVE' },
      { id: 'personnel_discipline_p7_services', organizationId: orgA, userId: servicesId, matricule: 'P-SERV-DSA', firstName: 'Responsable', lastName: 'Vie scolaire', gender: 'M', functionTitle: 'Responsable vie scolaire', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(personnelPermissions).values([
      { id: 'perm_discipline_p7_read', organizationId: orgA, personnelId: 'personnel_discipline_p7_direction', permission: 'student.discipline.read', grantedByUserId: directionId },
      { id: 'perm_discipline_p7_manage', organizationId: orgA, personnelId: 'personnel_discipline_p7_direction', permission: 'student.discipline.manage', grantedByUserId: directionId },
      { id: 'perm_discipline_p7_services_read', organizationId: orgA, personnelId: 'personnel_discipline_p7_services', permission: 'student.discipline.read', grantedByUserId: directionId },
      { id: 'perm_discipline_p7_services_manage', organizationId: orgA, personnelId: 'personnel_discipline_p7_services', permission: 'student.discipline.manage', grantedByUserId: directionId },
    ]).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentId, organizationId: orgA, matricule: 'DSA-001', firstName: 'Élève', lastName: 'Discipline', gender: 'F', birthDate: '2012-04-05', status: 'ENROLLED' },
      { id: foreignStudentId, organizationId: orgB, matricule: 'DSB-001', firstName: 'Autre', lastName: 'École', gender: 'M', birthDate: '2011-06-10', status: 'ENROLLED' },
    ]).onConflictDoNothing();
    await db.insert(disciplineIncidents).values({
      id: foreignIncidentId, organizationId: orgB, studentId: foreignStudentId,
      reportedByUserId: foreignReporterId, incidentDate: '2026-12-03',
      incidentType: 'BEHAVIOR', description: 'Dossier école B', severity: 'MINOR', status: 'RECORDED',
    }).onConflictDoNothing();

    const base = { phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString() };
    authorizedToken = await createSession({ ...base, id: directionId, organizationId: orgA, institutionalId: 'DIR-DSA', email: 'direction.discipline.p7@test.ht', role: 'DIRECTION', fullName: 'Direction Discipline A' } as any);
    deniedToken = await createSession({ ...base, id: deniedDirectionId, organizationId: orgA, institutionalId: 'DIR-DSA-2', email: 'denied.discipline.p7@test.ht', role: 'DIRECTION', fullName: 'Direction sans accès' } as any);
    teacherToken = await createSession({ ...base, id: teacherId, organizationId: orgA, institutionalId: 'PROF-DSA', email: 'teacher.discipline.p7@test.ht', role: 'PROFESSEUR', fullName: 'Professeur DSA' } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, deniedDirectionId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, orgA));
    await db.delete(disciplineIncidentEvents).where(eq(disciplineIncidentEvents.organizationId, orgA));
    await db.delete(disciplineIncidents).where(eq(disciplineIncidents.organizationId, orgA));
    await db.delete(disciplineIncidents).where(eq(disciplineIncidents.organizationId, orgB));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(students).where(and(eq(students.organizationId, orgA), eq(students.id, studentId)));
    await db.delete(students).where(and(eq(students.organizationId, orgB), eq(students.id, foreignStudentId)));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(users).where(eq(users.id, deniedDirectionId));
    await db.delete(users).where(eq(users.id, servicesId));
    await db.delete(users).where(eq(users.id, teacherId));
    await db.delete(users).where(eq(users.id, foreignReporterId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('enforces explicit permissions and blocks teacher access', async () => {
    expect((await denied().get('/api/operations/discipline')).status).toBe(403);
    expect((await teacher().get('/api/operations/discipline')).status).toBe(403);
    expect((await teacher().get('/api/operations/discipline/students')).status).toBe(403);
  });

  it('creates incidents with validated student, category, severity and same-school assignee', async () => {
    const invalid = await authorized().post('/api/operations/discipline', {
      studentId, incidentDate: '2026-02-30', description: 'Description factuelle', severity: 'MAJOR',
    });
    expect(invalid.status).toBe(400);
    const foreign = await authorized().post('/api/operations/discipline', {
      studentId: foreignStudentId, incidentDate: '2026-12-01', description: 'Description factuelle', severity: 'MAJOR',
    });
    expect(foreign.status).toBe(400);
    const foreignAssignee = await authorized().post('/api/operations/discipline', {
      studentId, incidentDate: '2026-12-01', description: 'Test responsable externe.',
      severity: 'MINOR', assignedToUserId: foreignReporterId,
    });
    expect(foreignAssignee.status).toBe(400);
    const created = await authorized().post('/api/operations/discipline', {
      studentId, incidentDate: '2026-12-01', incidentType: 'BEHAVIOR',
      description: 'Description factuelle confidentielle.', severity: 'MODERATE',
      assignedToUserId: servicesId, sanction: 'Entretien avec le responsable légal.',
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('RECORDED');
    expect(created.body.assignedToUserId).toBe(servicesId);
    const id = created.body.id;

    const list = await authorized().get('/api/operations/discipline');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].studentFirstName).toBe('Élève');
    expect(list.body[0]).not.toHaveProperty('description');
    expect(list.body[0]).not.toHaveProperty('sanction');

    const detail = await authorized().get('/api/operations/discipline/' + id);
    expect(detail.status).toBe(200);
    expect(detail.headers['cache-control']).toContain('no-store');
    expect(detail.body.description).toBe('Description factuelle confidentielle.');
    const events = await authorized().get('/api/operations/discipline/' + id + '/events');
    expect(events.status).toBe(200);
    expect(events.body[0].eventType).toBe('CREATED');
    expect(events.body[0].changedFields).toContain('description');
    expect(events.body[0]).not.toHaveProperty('description');
  });

  it('enforces the lifecycle, requires a closure note and makes terminal states irreversible', async () => {
    const created = await authorized().post('/api/operations/discipline', {
      studentId, incidentDate: '2026-12-02', description: 'Incident de test.', severity: 'MINOR',
    });
    const id = created.body.id;
    expect((await authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'RESOLVED' })).status).toBe(400);
    expect((await authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'UNDER_REVIEW' })).status).toBe(200);
    const resolved = await authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'RESOLVED', resolutionNote: 'Situation examinée et clôturée.' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.resolvedByUserId).toBe(directionId);
    expect(resolved.body.resolvedAt).toBeTruthy();
    expect((await authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'UNDER_REVIEW' })).status).toBe(400);
    const events = await authorized().get('/api/operations/discipline/' + id + '/events');
    expect(events.body.map((event: any) => event.toStatus)).toContain('RESOLVED');
  });

  it('serializes simultaneous status transitions so only one transition can win', async () => {
    const created = await authorized().post('/api/operations/discipline', {
      studentId, incidentDate: '2026-12-04', description: 'Incident concurrent.', severity: 'MINOR',
    });
    const id = created.body.id;
    const responses = await Promise.all([
      authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'UNDER_REVIEW' }),
      authorized().patch('/api/operations/discipline/' + id + '/status', { status: 'UNDER_REVIEW' }),
    ]);
    expect(responses.filter((response: any) => response.status === 200)).toHaveLength(1);
    expect(responses.filter((response: any) => response.status === 400)).toHaveLength(1);
    const events = await authorized().get('/api/operations/discipline/' + id + '/events');
    expect(events.body.filter((event: any) => event.eventType === 'STATUS_CHANGED')).toHaveLength(1);
  });

  it('does not expose incidents from another organization', async () => {
    const foreignRead = await authorized().get('/api/operations/discipline/' + foreignIncidentId);
    const foreignHistory = await authorized().get('/api/operations/discipline/' + foreignIncidentId + '/events');
    expect(foreignRead.status).toBe(404);
    expect(foreignHistory.status).toBe(404);
  });
});
