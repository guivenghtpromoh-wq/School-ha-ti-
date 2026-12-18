import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions, auditLogs, students, studentRiskAlertCases, studentRiskAlertEvents } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Early warning case lifecycle', () => {
  let app: any;
  let token = '';
  const org = 'org_risk_case_test';
  const directionId = 'usr_risk_case_direction';
  const staffId = 'usr_risk_case_staff';
  const studentUserId = 'usr_risk_case_student';
  const studentId = 'stu_risk_case_test';
  const caseId = 'risk_case_test_001';
  const csrf = 'csrf_risk_case_test';

  const auth = (method: 'get' | 'post' | 'patch', path: string, body?: any) => {
    const test = (request(app) as any)[method](path);
    if (body !== undefined) test.send(body);
    return test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({ id: org, name: 'Risk case test', code: 'RISKCASE', status: 'ACTIVE' }).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: org, institutionalId: 'DIR-RISK-CASE', email: 'risk.case.direction@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction', isActive: true },
      { id: staffId, organizationId: org, institutionalId: 'STAFF-RISK-CASE', email: 'risk.case.staff@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Responsable', isActive: true },
      { id: studentUserId, organizationId: org, institutionalId: 'STU-RISK-CASE', email: 'risk.case.student@test.ht', passwordHash: 'test', role: 'ELEVE', fullName: 'Élève connecté', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(students).values({ id: studentId, organizationId: org, userId: null, matricule: 'RISK-CASE-001', firstName: 'Élève', lastName: 'Test', gender: 'F', birthDate: '2012-02-01', classId: null, status: 'ENROLLED' }).onConflictDoNothing();
    await db.insert(studentRiskAlertCases).values({
      id: caseId, organizationId: org, studentId, indicator: 'ABSENCES',
      observedValue: 3, threshold: 3, windowDays: 7, explanation: 'Trois absences sur sept jours.',
      status: 'OPEN', firstDetectedAt: new Date(), lastDetectedAt: new Date(), occurrenceCount: 1,
    }).onConflictDoNothing();
    token = await createSession({ id: directionId, organizationId: org, institutionalId: 'DIR-RISK-CASE', email: 'risk.case.direction@test.ht', role: 'DIRECTION', fullName: 'Direction', phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString() } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(studentRiskAlertEvents).where(eq(studentRiskAlertEvents.organizationId, org));
    await db.delete(studentRiskAlertCases).where(eq(studentRiskAlertCases.organizationId, org));
    await db.delete(students).where(eq(students.organizationId, org));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('supports assignment, intervention history and irreversible closure', async () => {
    const list = await auth('get', '/api/students/at-risk/cases');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');

    const assigned = await auth('patch', '/api/students/at-risk/cases/' + caseId, { assignedToUserId: staffId });
    expect(assigned.status).toBe(200);
    const invalidAssignee = await auth('patch', '/api/students/at-risk/cases/' + caseId, { assignedToUserId: studentUserId });
    expect(invalidAssignee.status).toBe(400);
    const acknowledged = await auth('patch', '/api/students/at-risk/cases/' + caseId, { status: 'ACKNOWLEDGED' });
    expect(acknowledged.body.status).toBe('ACKNOWLEDGED');

    const note = await auth('post', '/api/students/at-risk/cases/' + caseId + '/events', { note: 'Rencontre planifiée avec la famille.' });
    expect(note.status).toBe(201);
    await auth('patch', '/api/students/at-risk/cases/' + caseId, { status: 'IN_PROGRESS' });
    const missingResolution = await auth('patch', '/api/students/at-risk/cases/' + caseId, { status: 'RESOLVED' });
    expect(missingResolution.status).toBe(400);
    const resolved = await auth('patch', '/api/students/at-risk/cases/' + caseId, { status: 'RESOLVED', resolutionNote: 'Situation suivie et objectifs atteints.' });
    expect(resolved.body.resolvedAt).toBeTruthy();

    const events = await auth('get', '/api/students/at-risk/cases/' + caseId + '/events');
    expect(events.body.map((event: any) => event.eventType)).toEqual(['ASSIGNED', 'STATUS_CHANGED', 'NOTE_ADDED', 'STATUS_CHANGED', 'STATUS_CHANGED']);

    const reopen = await auth('patch', '/api/students/at-risk/cases/' + caseId, { status: 'OPEN' });
    expect(reopen.status).toBe(409);
    const closedNote = await auth('post', '/api/students/at-risk/cases/' + caseId + '/events', { note: 'Note après clôture.' });
    expect(closedNote.status).toBe(409);
  });
});
