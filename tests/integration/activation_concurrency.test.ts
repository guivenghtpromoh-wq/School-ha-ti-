import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, activationCodes, users, sessions, auditLogs, students } from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';

describe('Concurrent Activation & Row Locking Security', () => {
  let app: any;
  const testOrgId = 'org_conc_test';
  const rawCode = 'SCH-TEST-ACT-999';
  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const cleanupTestUsers = async () => {
    const rows = await db.select({ id: users.id }).from(users).where(eq(users.organizationId, testOrgId));
    for (const row of rows) {
      await db.delete(sessions).where(eq(sessions.userId, row.id));
      await db.delete(auditLogs).where(eq(auditLogs.userId, row.id));
    }
    await db.delete(students).where(eq(students.organizationId, testOrgId));
    await db.delete(users).where(eq(users.organizationId, testOrgId));
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // Ensure clean state for test organization
    await db.insert(organizations).values({
      id: testOrgId,
      name: 'Lycée Concurrence Test',
      code: 'LCT',
      status: 'ACTIVE',
    }).onConflictDoNothing();

    // Clean up any activation codes or users created in previous runs for this test organization
    await db.delete(activationCodes).where(eq(activationCodes.organizationId, testOrgId));
    await cleanupTestUsers();

    await db.insert(students).values([
      { id: 'stu_conc_1', organizationId: testOrgId, matricule: 'ELV-CONC-001', firstName: 'Eleve', lastName: 'Concurrence', gender: 'M', birthDate: '2008-01-01', status: 'ENROLLED' },
      { id: 'stu_valid_1', organizationId: testOrgId, matricule: 'ELV-VALID-001', firstName: 'Eleve', lastName: 'Valide', gender: 'F', birthDate: '2009-02-02', status: 'ENROLLED' },
    ]);

    await db.insert(activationCodes).values({
      id: 'act_conc_1',
      organizationId: testOrgId,
      codeHash,
      codeMasked: 'SCH-***-999',
      role: 'ELEVE',
      targetIdentifier: 'ELV-CONC-001',
      targetName: 'Eleve Concurrence',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isRevoked: false,
      isUsed: false,
    });
  });

  it('should allow only one activation to succeed when two requests execute concurrently with the same code', async () => {
    // Fire two activation requests in parallel
    const req1 = request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: rawCode,
        identifier: 'ELV-CONC-001',
        password: 'Password123!',
        email: 'concurrent1@test.ht',
      });

    const req2 = request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: rawCode,
        identifier: 'ELV-CONC-001',
        password: 'Password123!',
        email: 'concurrent2@test.ht',
      });

    const [res1, res2] = await Promise.all([req1, req2]);

    const statuses = [res1.status, res2.status].sort();
    // Exactly one must succeed (201) and the other must fail (400)
    expect(statuses).toEqual([201, 400]);

    const successRes = res1.status === 201 ? res1 : res2;
    const failedRes = res1.status === 400 ? res1 : res2;

    expect(successRes.body.user).toBeDefined();
    expect(successRes.body.token).toBeUndefined(); // Token not returned in body
    expect(failedRes.body.error).toMatch(/déjà été utilisé|invalide/i);
  });

  it('should succeed with valid activation code and establish user session', async () => {
    const validRaw = 'SCH-VALID-CODE-001';
    const validHash = crypto.createHash('sha256').update(validRaw).digest('hex');

    await db.insert(activationCodes).values({
      id: 'act_valid_1',
      organizationId: testOrgId,
      codeHash: validHash,
      codeMasked: 'SCH-***-001',
      role: 'ELEVE',
      targetIdentifier: 'ELV-VALID-001',
      targetName: 'Eleve Valide',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isRevoked: false,
      isUsed: false,
    }).onConflictDoNothing();

    const res = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: validRaw,
        identifier: 'ELV-VALID-001',
        password: 'SecurePassword123!',
        email: 'valide@test.ht',
      });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.role).toBe('ELEVE');
    expect(res.body.token).toBeUndefined(); // Security: token must be in cookie only
    const cookieHeaders = res.headers['set-cookie'];
    const cookies = Array.isArray(cookieHeaders) ? cookieHeaders : (cookieHeaders ? [cookieHeaders] : []);
    expect(cookies.some((c: string) => c.includes('sh_session='))).toBe(true);
  });

  it('should reject already used activation code', async () => {
    const usedRaw = 'SCH-ALREADY-USED-002';
    const usedHash = crypto.createHash('sha256').update(usedRaw).digest('hex');

    await db.insert(activationCodes).values({
      id: 'act_used_1',
      organizationId: testOrgId,
      codeHash: usedHash,
      codeMasked: 'SCH-***-002',
      role: 'ELEVE',
      targetIdentifier: 'ELV-USED-002',
      targetName: 'Eleve Already Used',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isRevoked: false,
      isUsed: true,
    }).onConflictDoNothing();

    const res = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: usedRaw,
        identifier: 'ELV-USED-002',
        password: 'Password123!',
        email: 'used@test.ht',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/déjà été utilisé/i);
  });

  it('should reject expired activation code', async () => {
    const expRaw = 'SCH-EXPIRED-CODE-003';
    const expHash = crypto.createHash('sha256').update(expRaw).digest('hex');

    await db.insert(activationCodes).values({
      id: 'act_expired_1',
      organizationId: testOrgId,
      codeHash: expHash,
      codeMasked: 'SCH-***-003',
      role: 'ELEVE',
      targetIdentifier: 'ELV-EXP-003',
      targetName: 'Eleve Expire',
      expiresAt: new Date(Date.now() - 3600 * 1000), // 1 hour in the past
      isRevoked: false,
      isUsed: false,
    }).onConflictDoNothing();

    const res = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: expRaw,
        identifier: 'ELV-EXP-003',
        password: 'Password123!',
        email: 'expired@test.ht',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expiré/i);
  });

  it('should reject revoked activation code', async () => {
    const revRaw = 'SCH-REVOKED-CODE-004';
    const revHash = crypto.createHash('sha256').update(revRaw).digest('hex');

    await db.insert(activationCodes).values({
      id: 'act_revoked_1',
      organizationId: testOrgId,
      codeHash: revHash,
      codeMasked: 'SCH-***-004',
      role: 'ELEVE',
      targetIdentifier: 'ELV-REV-004',
      targetName: 'Eleve Revoque',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isRevoked: true,
      isUsed: false,
    }).onConflictDoNothing();

    const res = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: revRaw,
        identifier: 'ELV-REV-004',
        password: 'Password123!',
        email: 'revoked@test.ht',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/révoqué/i);
  });

  it('should reject incorrect code hash / non-existent activation code', async () => {
    const res = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Host', '127.0.0.1')
      .send({
        code: 'SCH-NON-EXISTENT-CODE-999',
        identifier: 'ELV-NON-EXISTENT',
        password: 'Password123!',
        email: 'fake@test.ht',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalide ou introuvable/i);
  });

  afterAll(async () => {
    await db.delete(activationCodes).where(eq(activationCodes.organizationId, testOrgId));
    await cleanupTestUsers();
    await db.delete(organizations).where(eq(organizations.id, testOrgId));
  });
});
