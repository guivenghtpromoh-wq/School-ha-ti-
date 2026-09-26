import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  platformIdentities,
  platformBootstrapTokens,
  platformSystemSettings,
  platformPermissions,
} from '../../src/db/schema.ts';
import { eq, sql } from 'drizzle-orm';
import { hashPassword } from '../../src/server/auth.ts';

describe('Mandatory Platform Admin Bootstrap Security & Invariants', () => {
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
  });

  beforeEach(async () => {
    // Clean platform bootstrap state for isolated test execution
    await db.delete(platformBootstrapTokens);
    await db.delete(platformIdentities);
    await db.delete(platformSystemSettings);
    await db.delete(platformPermissions);
    await db.delete(users).where(eq(users.email, 'michelguiveng@gmail.com'));
    await db.delete(users).where(eq(users.id, 'usr_normal_school_user'));
    await db.delete(users).where(eq(users.role, 'PLATFORM_ADMIN'));
  });

  const generateTestToken = async (opts?: { expired?: boolean; used?: boolean; revoked?: boolean }) => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = opts?.expired
      ? new Date(Date.now() - 1000 * 60) // 1 minute ago
      : new Date(Date.now() + 1000 * 60 * 60 * 24); // 24 hours in future

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      expiresAt,
      usedAt: opts?.used ? new Date() : null,
      revokedAt: opts?.revoked ? new Date() : null,
      attemptCount: 0,
    });

    return rawToken;
  };

  it('1. valid token → should verify successfully and accept bootstrap creation', async () => {
    const token = await generateTestToken();

    // Verify token GET
    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${token}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);

    // Submit bootstrap POST
    const submitRes = await request(app)
      .post(`/api/platform-bootstrap/submit/${token}`)
      .send({
        fullName: 'Michel Guiveng Owner',
        email: 'michelguiveng@gmail.com',
        phone: '+509 3700-0000',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        mfaSecret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      });

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.success).toBe(true);

    // Verify user and platform identity were created in DB
    const adminUser = await db.select().from(users).where(eq(users.email, 'michelguiveng@gmail.com')).limit(1);
    expect(adminUser.length).toBe(1);
    expect(adminUser[0].role).toBeNull();
    expect(adminUser[0].organizationId).toBeNull();

    const adminIdentity = await db.select().from(platformIdentities).where(eq(platformIdentities.userId, adminUser[0].id)).limit(1);
    expect(adminIdentity.length).toBe(1);
    expect(adminIdentity[0].status).toBe('ACTIVE');

    // Verify token is now marked used
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenDb = await db.select().from(platformBootstrapTokens).where(eq(platformBootstrapTokens.tokenHash, tokenHash)).limit(1);
    expect(tokenDb[0].usedAt).not.toBeNull();

    // Verify platform_bootstrap_completed is sealed in platform_system_settings
    const settingDb = await db.select().from(platformSystemSettings).where(eq(platformSystemSettings.key, 'platform_bootstrap_completed')).limit(1);
    expect(settingDb.length).toBe(1);
    expect(settingDb[0].value).toBe('true');
  });

  it('2. expired token → rejected', async () => {
    const expiredToken = await generateTestToken({ expired: true });

    // Verify should fail
    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${expiredToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');

    // Submit should fail
    const submitRes = await request(app)
      .post(`/api/platform-bootstrap/submit/${expiredToken}`)
      .send({
        fullName: 'Test Owner',
        email: 'owner@test.ht',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });

    expect(submitRes.status).toBe(400);
    expect(submitRes.body.error).toContain('Lien invalide ou expiré');
  });

  it('3. invalid token → rejected without leaking details', async () => {
    const invalidToken = '0000000000000000000000000000000000000000000000000000000000000000';

    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${invalidToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toBe('Lien invalide ou expiré.');

    const submitRes = await request(app)
      .post(`/api/platform-bootstrap/submit/${invalidToken}`)
      .send({
        fullName: 'Test Owner',
        email: 'owner@test.ht',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });

    expect(submitRes.status).toBe(400);
    expect(submitRes.body.error).toBe('Lien invalide ou expiré.');
  });

  it('4. used token → rejected', async () => {
    const usedToken = await generateTestToken({ used: true });

    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${usedToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');

    const submitRes = await request(app)
      .post(`/api/platform-bootstrap/submit/${usedToken}`)
      .send({
        fullName: 'Test Owner',
        email: 'owner@test.ht',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });

    expect(submitRes.status).toBe(400);
    expect(submitRes.body.error).toContain('Lien invalide ou expiré');
  });

  it('5. revoked token → rejected', async () => {
    const revokedToken = await generateTestToken({ revoked: true });

    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${revokedToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');
  });

  it('6. second use of the same link → strictly rejected (One-Time Token invariant)', async () => {
    const token = await generateTestToken();

    // First use: success with authorized PLATFORM_ADMIN_EMAIL
    const firstSubmit = await request(app)
      .post(`/api/platform-bootstrap/submit/${token}`)
      .send({
        fullName: 'First Platform Admin',
        email: 'michelguiveng@gmail.com',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });
    expect(firstSubmit.status).toBe(201);

    // Second use with the same token: MUST be rejected
    const secondSubmit = await request(app)
      .post(`/api/platform-bootstrap/submit/${token}`)
      .send({
        fullName: 'Attacker Impersonator',
        email: 'michelguiveng@gmail.com',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });
    expect(secondSubmit.status).toBe(400);
  });

  it('7. two simultaneous requests → atomic lock permits only ONE success, rejects second', async () => {
    const token = await generateTestToken();

    // Launch 2 parallel requests simultaneously with the authorized email
    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/platform-bootstrap/submit/${token}`)
        .send({
          fullName: 'Race Admin A',
          email: 'michelguiveng@gmail.com',
          password: 'ValidPlatformPassword2026!#',
          confirmPassword: 'ValidPlatformPassword2026!#',
        }),
      request(app)
        .post(`/api/platform-bootstrap/submit/${token}`)
        .send({
          fullName: 'Race Admin B',
          email: 'michelguiveng@gmail.com',
          password: 'ValidPlatformPassword2026!#',
          confirmPassword: 'ValidPlatformPassword2026!#',
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    // Exactly one must be 201 (success), the other must be 400 (rejected)
    expect(statuses).toEqual([201, 400]);

    // Exactly one platform admin exists in database
    const totalAdmins = await db.select().from(platformIdentities);
    expect(totalAdmins.length).toBe(1);
  });

  it('7b. mauvais email → refus strict (Directive 10 & 47)', async () => {
    const token = await generateTestToken();

    // Try submitting with an unauthorized email address
    const res = await request(app)
      .post(`/api/platform-bootstrap/submit/${token}`)
      .send({
        fullName: 'Unauthorized Admin',
        email: 'attacker@evilcorp.com',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('non autorisée');
  });

  it('8. bootstrap already completed → rejected even with fresh token', async () => {
    // Mark bootstrap completed in database
    await db.insert(platformSystemSettings).values({
      key: 'platform_bootstrap_completed',
      value: 'true',
    });

    const freshToken = await generateTestToken();

    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${freshToken}`);
    expect(verifyRes.status).toBe(400);

    const submitRes = await request(app)
      .post(`/api/platform-bootstrap/submit/${freshToken}`)
      .send({
        fullName: 'Latecomer Admin',
        email: 'late@schoolhait.com',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });

    expect(submitRes.status).toBe(400);
  });

  it('9. Platform Admin already exists → rejected', async () => {
    // Seed an existing platform identity
    const pwd = await hashPassword('Secret123456!');
    const userId = 'usr_plat_test_' + crypto.randomUUID();
    await db.insert(users).values({
      id: userId,
      institutionalId: 'ADM-EXISTING',
      email: 'existing.admin@schoolhait.com',
      passwordHash: pwd,
      role: 'PLATFORM_ADMIN',
      fullName: 'Existing Admin',
      isActive: true,
    });
    await db.insert(platformIdentities).values({
      id: 'pid_existing_' + crypto.randomUUID(),
      userId,
      status: 'ACTIVE',
    });

    const token = await generateTestToken();
    const verifyRes = await request(app).get(`/api/platform-bootstrap/verify/${token}`);
    expect(verifyRes.status).toBe(400);
  });

  it('10. email-only admin bypass denied → platform authorization strictly backed by platform_identities', async () => {
    // Seed a standard school user who happens to have the configuration email
    const pwd = await hashPassword('NormalUserPwd123!');
    const schoolUserEmail = 'michelguiveng@gmail.com';
    const schoolUserId = 'usr_normal_school_user';

    await db.insert(organizations).values({
      id: 'org_normal_school_1',
      name: 'École Test',
      code: 'ECOLE-01',
      status: 'ACTIVE',
      currency: 'HTG',
    }).onConflictDoNothing();

    await db.insert(users).values({
      id: schoolUserId,
      organizationId: 'org_normal_school_1',
      institutionalId: 'PROF-001',
      email: schoolUserEmail,
      passwordHash: pwd,
      role: 'PROFESSEUR',
      fullName: 'Professeur Test',
      isActive: true,
    });

    // Login as this school user
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        category: 'PERSONNEL',
        schoolCode: 'ECOLE-01',
        identifier: schoolUserEmail,
        password: 'NormalUserPwd123!',
      });

    expect(loginRes.status).toBe(200);
    const cookies = loginRes.headers['set-cookie'];

    // Attempt to access Platform Admin route: must be DENIED (403)
    const platformAccessRes = await request(app)
      .get('/api/platform-admin/schools')
      .set('Cookie', cookies);

    expect(platformAccessRes.status).toBe(403);
    expect(platformAccessRes.body.error).toContain('réservé exclusivement à l’administration de la plateforme');
  });
});
