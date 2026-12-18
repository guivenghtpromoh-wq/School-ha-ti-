import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Phase 9 dashboard analytics access control', () => {
  let app: any;
  let directionToken: string;
  let teacherToken: string;
  let accountingToken: string;
  const org = 'org_phase9_dashboard';
  const directionId = 'usr_phase9_dashboard_direction';
  const teacherId = 'usr_phase9_dashboard_teacher';
  const accountingId = 'usr_phase9_dashboard_accounting';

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
    ]).onConflictDoNothing();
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
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(sessions).where(eq(sessions.userId, accountingId));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('returns finance aggregates to Direction only', async () => {
    const direction = await request(app).get('/api/dashboard/stats').set('Cookie', `sh_session=${directionToken}`);
    expect(direction.status).toBe(200);
    expect(direction.body).toHaveProperty('invoicesCount');
    expect(direction.body).toHaveProperty('paymentsCount');
    expect(direction.body).toHaveProperty('totalCashBalance');

    const teacher = await request(app).get('/api/dashboard/stats').set('Cookie', `sh_session=${teacherToken}`);
    expect(teacher.status).toBe(200);
    expect(teacher.body).toHaveProperty('studentsCount');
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
