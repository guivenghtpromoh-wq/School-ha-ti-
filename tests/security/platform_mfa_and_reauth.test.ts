import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, sessions, platformPermissions, platformIdentities } from '../../src/db/schema.ts';
import { hashPassword, createSession } from '../../src/server/auth.ts';
import { generateTotpForCounter, secretToBuffer } from '../../src/utils/totp.ts';
import { encryptBootstrapMfaSecret } from '../../src/server/crypto.ts';
import { generateRecoveryCodes } from '../../src/utils/recoveryCodes.ts';
import { eq } from 'drizzle-orm';

describe('Security Measures: Platform Admin MFA & Critical Actions Reauthentication', () => {
  let app: any;
  const platformAdminEmail = 'admin-test@platform.schoolhait.internal';
  const platformPassword = 'PlatformSecretPassword2026!';
  const mfaSecretHex = '4f8a12bc90de45f187a23c89b7e41d20';
  let recoveryCodesList: string[] = [];
  let platformUserId: string;
  let platformIdentityId: string;

  const testSchoolId = 'org_sec_test_' + crypto.randomUUID().slice(0, 8);
  const testSchoolCode = ('SEC-' + crypto.randomUUID().slice(0, 8)).toUpperCase();
  const directionPassword = 'DirPassword2026!';
  let directionUserId: string;
  let directionSessionToken: string;

  beforeAll(async () => {
    process.env.BOOTSTRAP_ENCRYPTION_KEY = 'test_bootstrap_encryption_key_32_chars_long_entropy_here!';
    process.env.PLATFORM_ADMIN_EMAIL = platformAdminEmail;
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
      });

    // 2. Seed Platform Admin (organizationId: null)
    const platPwdHash = await hashPassword(platformPassword);
    const existingPlat = await db.select().from(users).where(eq(users.email, platformAdminEmail)).limit(1);

    if (existingPlat.length > 0) {
      platformUserId = existingPlat[0].id;
      await db.update(users).set({
        organizationId: null,
        passwordHash: platPwdHash,
        role: null,
        isActive: true,
      }).where(eq(users.id, platformUserId));
    } else {
      platformUserId = 'usr_plat_mfa_test_' + crypto.randomUUID().slice(0, 8);
      await db.insert(users).values({
        id: platformUserId,
        organizationId: null,
        institutionalId: 'PLATFORM-ADMIN-MFA',
        email: platformAdminEmail,
        passwordHash: platPwdHash,
        role: null,
        fullName: 'Super Administrateur Plateforme',
        phone: '+509 3000-0000',
        isActive: true,
      });
    }

    platformIdentityId = 'pid_test_' + crypto.randomUUID().slice(0, 8);

    // Seed dedicated Platform Identity with encrypted mfaSecret and independent hashed recovery codes
    const encryptedSecret = encryptBootstrapMfaSecret(mfaSecretHex);
    const recoveryData = generateRecoveryCodes(8);
    recoveryCodesList = recoveryData.codes;

    await db.insert(platformIdentities).values({
      id: platformIdentityId,
      userId: platformUserId,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: encryptedSecret,
      recoveryCodesHash: recoveryData.hashesJson,
    }).onConflictDoUpdate({
      target: platformIdentities.userId,
      set: { mfaSecret: encryptedSecret, mfaEnabled: true, recoveryCodesHash: recoveryData.hashesJson },
    });

    // Grant school suspend permission to Platform Admin
    await db.insert(platformPermissions).values({
      id: 'pp_' + crypto.randomUUID(),
      platformIdentityId: platformIdentityId,
      userId: platformUserId,
      permission: 'platform.schools.suspend',
    });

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
        .send({
          mfaChallengeToken: challengeToken,
          mfaCode: validTotp,
        });

      expect(res.status).toBe(200);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.role).toBeNull();
      expect(res.body.user.scope).toBe('PLATFORM');
      expect(res.body.user.platformIdentityId).toBeDefined();
      expect(res.body.user.email).toBe(platformAdminEmail);

      // Verify session cookie was set
      const rawCookies2 = res.headers['set-cookie'];
      const cookies2: string[] = Array.isArray(rawCookies2) ? rawCookies2 : rawCookies2 ? [rawCookies2] : [];
      const sessionCookie = cookies2.find((c: string) => c.startsWith('sh_session='));
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).toContain('HttpOnly');
    });

    it('should accept emergency recovery key during MFA verification, invalidate it after use, and reject secret slicing', async () => {
      // 1. Attempting to use a slice of mfaSecret must be strictly rejected
      const loginAttempt1 = await request(app)
        .post('/api/auth/login')
        .send({
          identifier: platformAdminEmail,
          password: platformPassword,
        });
      const challenge1 = loginAttempt1.body.mfaChallengeToken;
      const invalidSlice = mfaSecretHex.slice(0, 16).toUpperCase();

      const rejectSliceRes = await request(app)
        .post('/api/auth/mfa-verify')
        .send({
          mfaChallengeToken: challenge1,
          mfaCode: invalidSlice,
        });
      expect(rejectSliceRes.status).toBe(401);

      // 2. Genuine independent recovery code must be accepted
      const loginAttempt2 = await request(app)
        .post('/api/auth/login')
        .send({
          identifier: platformAdminEmail,
          password: platformPassword,
        });
      const challenge2 = loginAttempt2.body.mfaChallengeToken;
      const validRecoveryCode = recoveryCodesList[0];

      const verifyRes = await request(app)
        .post('/api/auth/mfa-verify')
        .send({
          mfaChallengeToken: challenge2,
          mfaCode: validRecoveryCode,
        });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.user.email).toBe(platformAdminEmail);

      // 3. Re-using the same recovery code must be rejected (single-use invariant)
      const loginAttempt3 = await request(app)
        .post('/api/auth/login')
        .send({
          identifier: platformAdminEmail,
          password: platformPassword,
        });
      const challenge3 = loginAttempt3.body.mfaChallengeToken;

      const reuseRes = await request(app)
        .post('/api/auth/mfa-verify')
        .send({
          mfaChallengeToken: challenge3,
          mfaCode: validRecoveryCode,
        });
      expect(reuseRes.status).toBe(401);
    });
  });

  describe('2. Critical Action Reauthentication Enforcement', () => {
    let platformSessionToken: string;

    beforeAll(async () => {
      platformSessionToken = await createSession({
        id: platformUserId,
        organizationId: null,
        institutionalId: 'PLATFORM-ADMIN-MFA',
        email: platformAdminEmail,
        role: null,
        scope: 'PLATFORM',
        platformIdentityId,
        fullName: 'Super Administrateur Plateforme',
        phone: '',
        avatarUrl: '',
        isActive: true,
        createdAt: new Date().toISOString(),
      }, undefined, {
        scope: 'PLATFORM',
        platformIdentityId,
      });
    });

    it('should reject suspending a school if reauthentication credentials are missing', async () => {
      const res = await request(app)
        .post(`/api/platform-admin/schools/${testSchoolId}/suspend`)
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .send({ reason: 'Non-paiement des droits de plateforme' });

      expect(res.status).toBe(428); // Precondition Required
      expect(res.body.code).toBe('REAUTH_REQUIRED');
    });

    it('should reject reauthentication with wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/reauthenticate')
        .set('Authorization', `Bearer ${platformSessionToken}`)
        .send({ password: 'WrongPassword123' });

      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/incorrect/i);
    });

    it('should issue a 5-minute valid reauth token upon successful password reauthentication', async () => {
      const res = await request(app)
        .post('/api/auth/reauthenticate')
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

  afterAll(async () => {
    await db.delete(platformPermissions).where(eq(platformPermissions.platformIdentityId, platformIdentityId));
    await db.delete(platformIdentities).where(eq(platformIdentities.id, platformIdentityId));
    await db.delete(users).where(eq(users.id, platformUserId));
    await db.delete(users).where(eq(users.id, directionUserId));
    await db.delete(organizations).where(eq(organizations.id, testSchoolId));
  });
});
