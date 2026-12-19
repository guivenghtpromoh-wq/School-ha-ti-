import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, sessions, platformPermissions, platformIdentities } from '../../src/db/schema.ts';
import { hashPassword, createSession } from '../../src/server/auth.ts';
import { generateTotpForCounter, secretToBuffer } from '../../src/utils/totp.ts';
import { hashRecoveryCode } from '../../src/utils/recoveryCodes.ts';
import { eq } from 'drizzle-orm';

describe('Security Measures: Platform Admin MFA & Critical Actions Reauthentication', () => {
  let app: any;
  const platformAdminEmail = `platform.admin.${crypto.randomUUID()}@test.schoolhait.ht`;
  const platformPassword = 'PlatformSecretPassword2026!';
  const mfaSecretHex = 'JBSWY3DPEHPK3PXP';
  const recoveryCode = 'ABCD-1234-EF56';
  const recoveryCodesHash = JSON.stringify([hashRecoveryCode(recoveryCode.replace(/[\s-]/g, '').toUpperCase())]);
  let platformUserId: string;

  const testSchoolId = 'org_sec_test_' + crypto.randomUUID().slice(0, 8);
  const testSchoolCode = 'SEC-' + crypto.randomInt(1000, 9999);
  const directionPassword = 'DirPassword2026!';
  let directionUserId: string;
  let directionSessionToken: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // 1. Seed test school
    await db
      .insert(organizations)
      .values({
        id: testSchoolId,
        name: 'Collège de Sécurité Test',
        code: testSchoolCode,
        status: 'ACTIVE',
        currency: 'HTG',
      })
      .onConflictDoNothing();

    // 2. Seed Platform Admin (organizationId: null)
    const platPwdHash = await hashPassword(platformPassword);
    platformUserId = 'usr_plat_mfa_test_' + crypto.randomUUID();
    await db.insert(users).values({
      id: platformUserId,
      organizationId: null,
      institutionalId: null,
      email: platformAdminEmail,
      passwordHash: platPwdHash,
      role: null,
      fullName: 'Super Administrateur Plateforme — Test',
      phone: '',
      mfaSecret: '',
      mfaEnabled: true,
      isActive: true,
    });

    const realPlatId = 'pid_mfa_' + crypto.randomUUID();
    await db.insert(platformIdentities).values({
      id: realPlatId,
      userId: platformUserId,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: mfaSecretHex,
      recoveryCodesHash,
    });

    // Grant school suspend permission to Platform Admin
    await db
      .insert(platformPermissions)
      .values({
        id: 'pp_' + crypto.randomUUID(),
        platformIdentityId: realPlatId,
        permission: 'platform.schools.suspend',
      })
      .onConflictDoNothing();

    // 4. Seed Direction user in test school
    directionUserId = 'usr_dir_sec_' + crypto.randomUUID().slice(0, 8);
    const dirPwdHash = await hashPassword(directionPassword);
    await db.insert(users).values({
      id: directionUserId,
      organizationId: testSchoolId,
      institutionalId: 'DIR-SEC-01',
      email: 'directeur.sec@test.ht',
      passwordHash: dirPwdHash,
      role: 'DIRECTION',
      fullName: 'Directeur Sécurité',
      phone: '+509 3100-0000',
      isActive: true,
    });

    directionSessionToken = await createSession({
      id: directionUserId,
      organizationId: testSchoolId,
      institutionalId: 'DIR-SEC-01',
      email: 'directeur.sec@test.ht',
      role: 'DIRECTION',
      fullName: 'Directeur Sécurité',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    });
  });

  describe('1. Platform Admin Mandatory MFA Workflow', () => {
    let challengeToken: string;

    it('should NOT return session directly upon Platform Admin login, but issue an MFA challenge token', async () => {
      const res = await request(app)
        .post('/api/auth/login')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          identifier: platformAdminEmail,
          password: platformPassword,
        });

      expect(res.status).toBe(200);
      expect(res.body.mfaRequired).toBe(true);
      expect(typeof res.body.mfaChallengeToken).toBe('string');
      // Must NOT set the session cookie before MFA verification
      const rawCookies = res.headers['set-cookie'];
      const cookies: string[] = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      const sessionCookie = cookies.find((c: string) => c.startsWith('sh_session='));
      expect(sessionCookie).toBeUndefined();

      challengeToken = res.body.mfaChallengeToken;
    });

    it('should reject invalid or incorrect MFA codes', async () => {
      const res = await request(app)
        .post('/api/auth/mfa-verify')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          mfaChallengeToken: challengeToken,
          mfaCode: '000000', // Invalid TOTP
        });

      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/incorrect|invalide/i);
    });

    it('should accept valid TOTP code and establish authenticated session', async () => {
      // Calculate current RFC 6238 TOTP code using user secret
      const counter = Math.floor(Date.now() / 1000 / 30);
      const validTotp = generateTotpForCounter(secretToBuffer(mfaSecretHex), counter);

      const res = await request(app)
        .post('/api/auth/mfa-verify')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          mfaChallengeToken: challengeToken,
          mfaCode: validTotp,
        });

      expect(res.status).toBe(200);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.scope).toBe('PLATFORM');
      expect(res.body.user.role).toBeNull();
      expect(res.body.user.email).toBe(platformAdminEmail);

      // Verify session cookie was set
      const rawCookies2 = res.headers['set-cookie'];
      const cookies2: string[] = Array.isArray(rawCookies2) ? rawCookies2 : rawCookies2 ? [rawCookies2] : [];
      const sessionCookie = cookies2.find((c: string) => c.startsWith('sh_session='));
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).toContain('HttpOnly');
    });

    it('should accept emergency recovery key during MFA verification', async () => {
      // Get a new challenge token
      const loginRes = await request(app)
        .post('/api/auth/login')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          identifier: platformAdminEmail,
          password: platformPassword,
        });

      const newChallenge = loginRes.body.mfaChallengeToken;
      // Recovery codes are independent of the TOTP secret and stored as SHA-256 hashes.

      const verifyRes = await request(app)
        .post('/api/auth/mfa-verify')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          mfaChallengeToken: newChallenge,
          recoveryCode,
        });

      expect(verifyRes.status, JSON.stringify(verifyRes.body)).toBe(200);
      expect(verifyRes.body.user.email).toBe(platformAdminEmail);
    });
  });

  describe('Platform session scope isolation', () => {
    it('rejects a school-scoped session from platform-admin routes', async () => {
      const res = await request(app)
        .post(`/api/platform-admin/schools/${testSchoolId}/suspend`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${directionSessionToken}`)
        .send({ reason: 'Should be rejected' });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/session dédiée à la plateforme/i);
    });
  });

  describe('2. Critical Action Reauthentication Enforcement', () => {
    let platformSessionToken: string;

    beforeAll(async () => {
      const platIdentityDb2 = await db
        .select()
        .from(platformIdentities)
        .where(eq(platformIdentities.userId, platformUserId))
        .limit(1);
      const activePlatId = platIdentityDb2[0]?.id || ('pid_mfa_' + platformUserId);

      platformSessionToken = await createSession({
        id: platformUserId,
        organizationId: null,
        institutionalId: null,
        email: platformAdminEmail,
        role: null,
        scope: 'PLATFORM',
        platformIdentityId: activePlatId,
        fullName: 'Super Administrateur Plateforme',
        phone: '',
        avatarUrl: '',
        mfaEnabled: true,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    });

    it('should reject suspending a school if reauthentication credentials are missing', async () => {
      const res = await request(app)
        .post(`/api/platform-admin/schools/${testSchoolId}/suspend`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .send({ reason: 'Non-paiement des droits de plateforme' });

      expect(res.status).toBe(428); // Precondition Required
      expect(res.body.code).toBe('REAUTH_REQUIRED');
    });

    it('should reject reauthentication with wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/reauthenticate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .send({ password: 'WrongPassword123' });

      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/incorrect/i);
    });

    it('should issue a 5-minute valid reauth token upon successful password reauthentication', async () => {
      const res = await request(app)
        .post('/api/auth/reauthenticate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .send({ password: platformPassword });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(typeof res.body.reauthToken).toBe('string');
      expect(res.body.expiresIn).toBe(300);

      const reauthToken = res.body.reauthToken;

      // Now attempt suspending the school with the X-Reauth-Token header
      const suspendRes = await request(app)
        .post(`/api/platform-admin/schools/${testSchoolId}/suspend`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .set('X-Reauth-Token', reauthToken)
        .send({ reason: 'Audit de sécurité validé' });

      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.success).toBe(true);
    });

    it('should allow inline password reauthentication via X-Reauth-Password header', async () => {
      // Re-activate school directly in DB
      await db.update(organizations).set({ status: 'ACTIVE' }).where(eq(organizations.id, testSchoolId));

      const res = await request(app)
        .post(`/api/platform-admin/schools/${testSchoolId}/suspend`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .set('X-Reauth-Password', platformPassword)
        .send({ reason: 'Test inline reauth' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('3. Server-Authoritative Public Access Categories (Personnel vs Élève / Parent)', () => {
    beforeAll(async () => {
      await db.update(organizations).set({ status: 'ACTIVE' }).where(eq(organizations.id, testSchoolId));
    });

    it('should reject Direction logging in under STUDENT_GUARDIAN category', async () => {
      const res = await request(app)
        .post('/api/auth/login')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          schoolCode: testSchoolCode,
          identifier: 'DIR-SEC-01',
          password: directionPassword,
          category: 'STUDENT_GUARDIAN',
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/Élève \/ Parent/i);
    });

    it('should allow Direction logging in under PERSONNEL category and determine role authoritatively', async () => {
      const res = await request(app)
        .post('/api/auth/login')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
        .send({
          schoolCode: testSchoolCode,
          identifier: 'DIR-SEC-01',
          password: directionPassword,
          category: 'PERSONNEL',
        });

      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('DIRECTION');
    });
  });
});
