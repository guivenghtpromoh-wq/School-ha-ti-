import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  platformIdentities,
  bootstrapState,
  platformSystemSettings,
  platformPermissions,
  auditLogs,
  sessions,
} from '../../src/db/schema.ts';
import { eq, sql } from 'drizzle-orm';
import { hashPassword } from '../../src/server/auth.ts';
import { generateTotpCode } from '../../src/utils/totp.ts';
import { encryptBootstrapMfaSecret, decryptBootstrapMfaSecret } from '../../src/server/crypto.ts';

describe('Mandatory Platform Admin Bootstrap Security & Invariants', () => {
  let app: any;
  const testMfaSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
  const platformAdminEmail = `platform.admin.bootstrap.${crypto.randomUUID()}@test.schoolhait.ht`;
  let realAdminUser: any = null;
  let realIdentity: any = null;
  let realPermissions: any[] = [];
  let realSettings: any[] = [];
  let originalPlatformAdminEmail: string | undefined;
  let originalBootstrapEncryptionKey: string | undefined;

  beforeAll(async () => {
    originalPlatformAdminEmail = process.env.PLATFORM_ADMIN_EMAIL;
    originalBootstrapEncryptionKey = process.env.BOOTSTRAP_ENCRYPTION_KEY;
    process.env.BOOTSTRAP_ENCRYPTION_KEY = 'test_bootstrap_encryption_key_32_chars_long_entropy_here!';
    process.env.PLATFORM_ADMIN_EMAIL = platformAdminEmail;
    await initDatabase();
    app = await createExpressApp();

    const u = await db.select().from(users).where(eq(users.email, platformAdminEmail));
    if (u.length > 0) {
      realAdminUser = u[0];
      const pi = await db.select().from(platformIdentities).where(eq(platformIdentities.userId, u[0].id));
      if (pi.length > 0) {
        realIdentity = pi[0];
        realPermissions = await db.select().from(platformPermissions).where(eq(platformPermissions.platformIdentityId, pi[0].id));
      }
    }
    realSettings = await db.select().from(platformSystemSettings);
  });

  afterAll(async () => {
    // Clean up test data
    await db.delete(bootstrapState);
    await db.delete(platformPermissions);
    await db.delete(platformIdentities);
    await db.delete(platformSystemSettings);
    const testAdminRows = await db.select({ id: users.id }).from(users).where(eq(users.email, platformAdminEmail));
    const platformAdminRows = await db.select({ id: users.id }).from(users).where(eq(users.role, 'PLATFORM_ADMIN'));
    const cleanupUserIds = new Set([...testAdminRows.map(row => row.id), ...platformAdminRows.map(row => row.id), 'usr_normal_school_user']);
    for (const userId of cleanupUserIds) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
      await db.delete(auditLogs).where(eq(auditLogs.userId, userId));
    }
    await db.delete(users).where(eq(users.email, platformAdminEmail));
    await db.delete(users).where(eq(users.id, 'usr_normal_school_user'));
    await db.delete(organizations).where(eq(organizations.id, 'org_normal_school_1'));

    if (realAdminUser && realIdentity) {
      await db.insert(users).values(realAdminUser);
      await db.insert(platformIdentities).values(realIdentity);
      if (realPermissions.length > 0) {
        await db.insert(platformPermissions).values(realPermissions);
      }
      if (realSettings.length > 0) {
        await db.insert(platformSystemSettings).values(realSettings);
      }
    }

    if (originalPlatformAdminEmail === undefined) delete process.env.PLATFORM_ADMIN_EMAIL;
    else process.env.PLATFORM_ADMIN_EMAIL = originalPlatformAdminEmail;
    if (originalBootstrapEncryptionKey === undefined) delete process.env.BOOTSTRAP_ENCRYPTION_KEY;
    else process.env.BOOTSTRAP_ENCRYPTION_KEY = originalBootstrapEncryptionKey;
  });

  beforeEach(async () => {
    // Delete dependent permission rows before their parent platform identities.
    await db.delete(bootstrapState);
    await db.delete(platformPermissions);
    await db.delete(platformIdentities);
    await db.delete(platformSystemSettings);
    const testAdminRows = await db.select({ id: users.id }).from(users).where(eq(users.email, platformAdminEmail));
    const platformAdminRows = await db.select({ id: users.id }).from(users).where(eq(users.role, 'PLATFORM_ADMIN'));
    const cleanupUserIds = new Set([...testAdminRows.map(row => row.id), ...platformAdminRows.map(row => row.id), 'usr_normal_school_user']);
    for (const userId of cleanupUserIds) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
      await db.delete(auditLogs).where(eq(auditLogs.userId, userId));
    }
    await db.delete(users).where(eq(users.email, platformAdminEmail));
    await db.delete(users).where(eq(users.id, 'usr_normal_school_user'));
    await db.delete(users).where(eq(users.role, 'PLATFORM_ADMIN'));
  });

  const generateTestToken = async (opts?: { expired?: boolean; used?: boolean; revoked?: boolean }) => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = opts?.expired
      ? new Date(Date.now() - 1000 * 60) // 1 minute ago
      : new Date(Date.now() + 1000 * 60 * 60 * 24); // 24 hours in future

    await db.insert(bootstrapState).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      mfaSecretEncrypted: encryptBootstrapMfaSecret(testMfaSecret),
      expiresAt,
      usedAt: opts?.used ? new Date() : null,
      revokedAt: opts?.revoked ? new Date() : null,
      attemptCount: 0,
    });

    return rawToken;
  };

  it('1. valid token → should verify successfully and accept bootstrap creation with valid TOTP', async () => {
    const token = await generateTestToken();

    // Verify token GET
    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${token}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);

    const validTotp = generateTotpCode(testMfaSecret);

    // Submit bootstrap POST (client sends totpCode only, no mfaSecret)
    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Michel Guiveng Owner',
        email: platformAdminEmail,
        phone: '+509 3700-0000',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        totpCode: validTotp,
      });

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.success).toBe(true);
    expect(submitRes.body.recoveryCodes).toBeDefined();
    expect(submitRes.body.recoveryCodes.length).toBe(8);

    // Verify user and platform identity were created in DB
    const adminUser = await db.select().from(users).where(eq(users.email, platformAdminEmail)).limit(1);
    expect(adminUser.length).toBe(1);
    expect(adminUser[0].role).toBeNull();
    expect(adminUser[0].organizationId).toBeNull();

    const adminIdentity = await db.select().from(platformIdentities).where(eq(platformIdentities.userId, adminUser[0].id)).limit(1);
    expect(adminIdentity.length).toBe(1);
    expect(adminIdentity[0].status).toBe('ACTIVE');
    expect(adminIdentity[0].mfaEnabled).toBe(true);
    expect(adminIdentity[0].mfaSecret).toMatch(/^enc:v1:/);
    expect(decryptBootstrapMfaSecret(adminIdentity[0].mfaSecret)).toBe(testMfaSecret);

    // Verify token is now marked used
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenDb = await db.select().from(bootstrapState).where(eq(bootstrapState.tokenHash, tokenHash)).limit(1);
    expect(tokenDb[0].usedAt).not.toBeNull();

    // Verify platform_bootstrap_completed is sealed in platform_system_settings
    const settingDb = await db.select().from(platformSystemSettings).where(eq(platformSystemSettings.key, 'platform_bootstrap_completed')).limit(1);
    expect(settingDb.length).toBe(1);
    expect(settingDb[0].value).toBe('true');
  });

  it('1b. mandatory MFA invariant: missing or invalid TOTP code → strictly rejected', async () => {
    const token = await generateTestToken();

    // Missing totpCode
    const missingMfaRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Michel Guiveng Owner',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
      });
    expect(missingMfaRes.status).toBe(400);

    // Invalid totpCode
    const invalidMfaRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Michel Guiveng Owner',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        totpCode: '000000',
      });
    expect(invalidMfaRes.status).toBe(400);
    expect(invalidMfaRes.body.error).toContain('TOTP invalide');

    // Verify NO platform identity was created
    const adminIdentity = await db.select().from(platformIdentities);
    expect(adminIdentity.length).toBe(0);
  });

  it('1c. client mfaSecret cannot override server secret: only server MFA secret is authoritative', async () => {
    const token = await generateTestToken();
    const attackerSecret = 'ATTACKERCHOSENMFASECRET234567';
    const attackerTotp = generateTotpCode(attackerSecret);

    // 1. Client attempts to provide their own chosen mfaSecret and corresponding TOTP
    const attackRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Michel Guiveng Owner',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        mfaSecret: attackerSecret,
        totpCode: attackerTotp, // code matches attacker's secret, NOT server secret
      });

    // Must be REJECTED because the server validates exclusively against the server-generated secret!
    expect(attackRes.status).toBe(400);
    expect(attackRes.body.error).toContain('TOTP invalide');

    // 2. Submit with valid TOTP generated strictly from the server's secret
    const validServerTotp = generateTotpCode(testMfaSecret);
    const legitimateRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Michel Guiveng Owner',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        mfaSecret: attackerSecret, // even if attacker sends a secret in body, it is IGNORED
        totpCode: validServerTotp,
      });

    expect(legitimateRes.status).toBe(201);
    expect(legitimateRes.body.success).toBe(true);

    // Verify the stored MFA secret in DB matches the server secret, NOT the attacker secret
    const adminUser = await db.select().from(users).where(eq(users.email, platformAdminEmail)).limit(1);
    const adminIdentity = await db.select().from(platformIdentities).where(eq(platformIdentities.userId, adminUser[0].id)).limit(1);
    expect(adminIdentity.length).toBe(1);
    expect(decryptBootstrapMfaSecret(adminIdentity[0].mfaSecret)).toBe(testMfaSecret);
    expect(decryptBootstrapMfaSecret(adminIdentity[0].mfaSecret)).not.toBe(attackerSecret);
  });

  it('2. expired token → rejected', async () => {
    const expiredToken = await generateTestToken({ expired: true });

    // Verify should fail
    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${expiredToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');

    // Submit should fail
    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${expiredToken}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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

    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${invalidToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toBe('Lien invalide ou expiré.');

    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${invalidToken}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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

    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${usedToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');

    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${usedToken}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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

    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${revokedToken}`);
    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.error).toContain('Lien invalide ou expiré');
  });

  it('6. second use of the same link → strictly rejected (One-Time Token invariant)', async () => {
    const token = await generateTestToken();
    const validTotp = generateTotpCode(testMfaSecret);

    // First use: success with authorized PLATFORM_ADMIN_EMAIL and valid TOTP
    const firstSubmit = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'First Platform Admin',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        totpCode: validTotp,
      });
    expect(firstSubmit.status).toBe(201);

    // Second use with the same token: MUST be rejected
    const secondSubmit = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        fullName: 'Attacker Impersonator',
        email: platformAdminEmail,
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        totpCode: validTotp,
      });
    expect(secondSubmit.status).toBe(400);
  });

  it('7. two simultaneous requests → atomic lock permits only ONE success, rejects second', async () => {
    const token = await generateTestToken();
    const validTotp = generateTotpCode(testMfaSecret);

    // Launch 2 parallel requests simultaneously with the authorized email and valid TOTP
    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          fullName: 'Race Admin A',
          email: platformAdminEmail,
          password: 'ValidPlatformPassword2026!#',
          confirmPassword: 'ValidPlatformPassword2026!#',
          totpCode: validTotp,
        }),
      request(app)
        .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          fullName: 'Race Admin B',
          email: platformAdminEmail,
          password: 'ValidPlatformPassword2026!#',
          confirmPassword: 'ValidPlatformPassword2026!#',
          totpCode: validTotp,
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
      .post(`/api/bootstrap/platform-admin/submit/${token}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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

    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${freshToken}`);
    expect(verifyRes.status).toBe(400);

    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${freshToken}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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
      organizationId: null,
      institutionalId: null,
      email: 'existing.admin@schoolhait.com',
      passwordHash: pwd,
      role: null,
      fullName: 'Existing Admin',
      isActive: true,
    });
    await db.insert(platformIdentities).values({
      id: 'pid_existing_' + crypto.randomUUID(),
      userId,
      status: 'ACTIVE',
    });

    const token = await generateTestToken();
    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${token}`);
    expect(verifyRes.status).toBe(400);
  });

  it('10. email-only admin bypass denied → platform authorization strictly backed by platform_identities', async () => {
    // Seed a standard school user who happens to have the configuration email
    const pwd = await hashPassword('NormalUserPwd123!');
    const schoolUserEmail = platformAdminEmail;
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
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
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
