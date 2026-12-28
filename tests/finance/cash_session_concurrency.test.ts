import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, cashRegisters, cashSessions, sessions, auditLogs } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('Cash session opening concurrency', () => {
  const organizationId = 'org_cash_session_' + crypto.randomUUID();
  const userId = 'usr_cash_session_' + crypto.randomUUID();
  const registerId = 'register_' + crypto.randomUUID();
  const csrfToken = 'csrf_cash_session_' + crypto.randomUUID();
  let app: any;
  let sessionToken: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: organizationId, name: 'Cash Session Test', code: 'CS' + crypto.randomInt(100000, 999999), status: 'ACTIVE',
    });
    await db.insert(users).values({
      id: userId, organizationId, institutionalId: 'DIR-' + crypto.randomUUID(),
      email: userId + '@test.invalid', passwordHash: 'not-used', role: 'DIRECTION',
      fullName: 'Direction Test', isActive: true,
    });
    await seedDirectionPersonnelPermissions(organizationId, userId, ['finance.cash.read', 'finance.cash.manage']);
    await db.insert(cashRegisters).values({ id: registerId, organizationId, name: 'Caisse de test', isOpen: false, currentBalance: '0.00' });
    sessionToken = await createSession({
      id: userId, organizationId, scope: 'SCHOOL', institutionalId: 'DIR-TEST',
      email: userId + '@test.invalid', role: 'DIRECTION', fullName: 'Direction Test',
      phone: '', avatarUrl: '', bio: '', publicKeyE2ee: '', keyVersion: 1, keyFingerprint: '',
      mfaEnabled: false, isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  it('creates exactly one open session when two opening requests race', async () => {
    const makeRequest = () => request(app)
      .post('/api/finance/registers/open')
      .set('Cookie', [`sh_session=${sessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .send({ cashRegisterId: registerId, openingBalance: 125.50 });
    const responses = await Promise.all([makeRequest(), makeRequest()]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const openSessions = await db.select().from(cashSessions).where(eq(cashSessions.cashRegisterId, registerId));
    expect(openSessions).toHaveLength(1);
    expect(openSessions[0].status).toBe('OPEN');
  });

  afterAll(async () => {
    await db.delete(cashSessions).where(eq(cashSessions.cashRegisterId, registerId));
    await db.delete(cashRegisters).where(eq(cashRegisters.id, registerId));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, organizationId));
    await db.delete(personnel).where(eq(personnel.organizationId, organizationId));
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});