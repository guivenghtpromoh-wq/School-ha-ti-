import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { comparePassword } from '../../src/server/auth.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  activationCodes,
  auditLogs,
  organizations,
  platformIdentities,
  sessions,
  users,
} from '../../src/db/schema.ts';

const { verifyIdToken, revokeRefreshTokens, updateUser } = vi.hoisted(() => ({ verifyIdToken: vi.fn(), revokeRefreshTokens: vi.fn(), updateUser: vi.fn() }));

vi.mock('../../src/server/firebaseAdmin.ts', () => ({
  getFirebaseAdminAuth: () => ({ verifyIdToken, revokeRefreshTokens, updateUser }),
}));

describe('Firebase session exchange security', () => {
  const organizationId = 'org_firebase_auth_test';
  const schoolUserId = 'usr_firebase_school_test';
  const platformUserId = 'usr_firebase_platform_test';
  const schoolUid = 'firebase-school-test-uid';
  const platformUid = 'firebase-platform-test-uid';
  const schoolEmail = 'firebase-school@test.invalid';
  const platformEmail = 'firebase-platform@test.invalid';
  let app: any;
  const previousRequireVerified = process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFirebaseAuthOnly = process.env.FIREBASE_AUTH_ONLY;
  const activatedUserIds: string[] = [];

  const decoded = (overrides: Record<string, unknown> = {}) => ({
    uid: schoolUid,
    email: schoolEmail,
    email_verified: true,
    auth_time: Math.floor(Date.now() / 1000),
    ...overrides,
  });

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL = 'true';
    process.env.FIREBASE_AUTH_ONLY = 'true';
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values({
      id: organizationId,
      name: 'Firebase Auth Integration Test',
      code: 'FBAUTH',
      status: 'ACTIVE',
    }).onConflictDoNothing();

    await db.insert(users).values([
      {
        id: schoolUserId,
        organizationId,
        institutionalId: 'FBAUTH-STUDENT',
        email: schoolEmail,
        firebaseUid: schoolUid,
        passwordHash: 'test-only-placeholder-hash',
        role: 'ELEVE',
        fullName: 'Élève Firebase Test',
        isActive: true,
      },
      {
        id: platformUserId,
        organizationId: null,
        institutionalId: null,
        email: platformEmail,
        firebaseUid: platformUid,
        passwordHash: 'test-only-placeholder-hash',
        role: null,
        fullName: 'Platform Firebase Test',
        isActive: true,
      },
    ]).onConflictDoNothing();

    await db.insert(platformIdentities).values({
      id: 'pid_firebase_test',
      userId: platformUserId,
      status: 'ACTIVE',
      mfaEnabled: true,
    }).onConflictDoNothing();
  });

  beforeEach(() => {
    verifyIdToken.mockReset();
    revokeRefreshTokens.mockReset();
    updateUser.mockReset();
  });

  it('rejects a missing Firebase bearer token', async () => {
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Cookie', 'sh_csrf=test-csrf')
      .set('X-CSRF-Token', 'test-csrf')
      .send({});
    expect(response.status).toBe(401);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('checks Firebase token revocation and rejects invalid or revoked tokens', async () => {
    verifyIdToken.mockRejectedValueOnce(new Error('Firebase ID token has been revoked'));
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer revoked-token')
      .send({});
    expect(response.status).toBe(401);
    expect(verifyIdToken).toHaveBeenCalledWith('revoked-token', true);
  });

  it('rejects an old Firebase authentication time', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded({ auth_time: Math.floor(Date.now() / 1000) - 600 }));
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer stale-token')
      .send({});
    expect(response.status).toBe(401);
    expect(response.body.error).toContain('reconnecter');
  });

  it('rejects an unverified Firebase email when verification is required', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded({ email_verified: false }));
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer unverified-token')
      .send({});
    expect(response.status).toBe(403);
    expect(response.body.error).toContain('vérifier');
  });

  it('rejects a Firebase UID/email pair that does not match an active school profile', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded({ email: 'different@test.invalid' }));
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer mismatched-token')
      .send({});
    expect(response.status).toBe(403);
  });

  it('rejects a school-space category that does not match the PostgreSQL role', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded());
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer wrong-space-token')
      .send({ category: 'PERSONNEL', schoolCode: 'FBAUTH' });
    expect(response.status).toBe(403);
  });

  it('creates an HttpOnly server session only after Firebase and school checks pass', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded());
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer valid-school-token')
      .send({ category: 'STUDENT_GUARDIAN', schoolCode: 'FBAUTH' });

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(schoolUserId);
    expect(verifyIdToken).toHaveBeenCalledWith('valid-school-token', true);
    const rawCookies = response.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
    expect(cookies.some((cookie: string) => cookie.includes('sh_session=') && /HttpOnly/i.test(cookie))).toBe(true);
    expect(cookies.some((cookie: string) => cookie.includes('sh_csrf='))).toBe(true);
  });

  it('revokes Firebase refresh tokens and all existing server sessions after password reset', async () => {
    await db.insert(sessions).values({
      id: 'ses_firebase_reset_test',
      organizationId,
      userId: schoolUserId,
      tokenHash: 'firebase-reset-session-token-hash',
      scope: 'SCHOOL',
      platformIdentityId: null,
      userAgent: 'test-agent',
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60_000),
      isRevoked: false,
    });

    verifyIdToken.mockResolvedValueOnce(decoded());
    revokeRefreshTokens.mockResolvedValueOnce(undefined);
    updateUser.mockResolvedValueOnce({ uid: schoolUid });
    const response = await request(app)
      .post('/api/auth/firebase/revoke-sessions')
      .set('Authorization', 'Bearer fresh-reset-token')
      .send({ newPassword: 'NewFirebasePassword2026!' });

    expect(response.status).toBe(200);
    expect(response.body.sessionsRevoked).toBe(true);
    expect(response.body.passwordHashSynchronized).toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith('fresh-reset-token', true);
    expect(updateUser).toHaveBeenCalledWith(schoolUid, { password: 'NewFirebasePassword2026!' });
    expect(revokeRefreshTokens).toHaveBeenCalledWith(schoolUid);
    const updatedUserRows = await db.select().from(users).where(eq(users.id, schoolUserId)).limit(1);
    expect(await comparePassword('NewFirebasePassword2026!', updatedUserRows[0].passwordHash)).toBe(true);
    const remainingSessions = await db.select().from(sessions).where(eq(sessions.userId, schoolUserId));
    expect(remainingSessions).toHaveLength(0);
  });

  it('links a verified Firebase identity to the institutional activation code and rejects unverified email', async () => {
    const rawCode = 'FBAUTH-DIRECTION-ACT-2026';
    const activationId = 'act_firebase_direction_success';
    const newUid = 'firebase-new-direction-uid';
    const newEmail = 'direction.firebase@test.invalid';
    await db.insert(activationCodes).values({
      id: activationId,
      organizationId,
      codeHash: crypto.createHash('sha256').update(rawCode).digest('hex'),
      codeMasked: 'FBAUTH-****-2026',
      role: 'DIRECTION',
      targetIdentifier: 'DIR-FIREBASE-001',
      targetName: 'Direction Firebase Test',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      isRevoked: false,
      isUsed: false,
    });

    verifyIdToken.mockResolvedValueOnce(decoded({
      uid: newUid,
      email: newEmail,
      email_verified: true,
    }));
    const activated = await request(app)
      .post('/api/auth/activate')
      .set('Authorization', 'Bearer verified-activation-token')
      .send({
        code: rawCode,
        identifier: 'DIR-FIREBASE-001',
        email: newEmail,
        password: 'FirebaseActivation2026!',
      });

    expect(activated.status).toBe(201);
    expect(activated.body.user.email).toBe(newEmail);
    const linkedRows = await db.select().from(users).where(eq(users.firebaseUid, newUid)).limit(1);
    expect(linkedRows).toHaveLength(1);
    expect(linkedRows[0].institutionalId).toBe('DIR-FIREBASE-001');
    activatedUserIds.push(linkedRows[0].id);

    const unverifiedCode = 'FBAUTH-DIRECTION-UNVERIFIED-2026';
    const unverifiedActivationId = 'act_firebase_direction_unverified';
    await db.insert(activationCodes).values({
      id: unverifiedActivationId,
      organizationId,
      codeHash: crypto.createHash('sha256').update(unverifiedCode).digest('hex'),
      codeMasked: 'FBAUTH-****-2026',
      role: 'DIRECTION',
      targetIdentifier: 'DIR-FIREBASE-002',
      targetName: 'Direction Unverified Test',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      isRevoked: false,
      isUsed: false,
    });

    verifyIdToken.mockResolvedValueOnce(decoded({
      uid: 'firebase-unverified-direction-uid',
      email: 'unverified.direction@test.invalid',
      email_verified: false,
    }));
    const rejected = await request(app)
      .post('/api/auth/activate')
      .set('Authorization', 'Bearer unverified-activation-token')
      .send({
        code: unverifiedCode,
        identifier: 'DIR-FIREBASE-002',
        email: 'unverified.direction@test.invalid',
        password: 'FirebaseActivation2026!',
      });
    expect(rejected.status).toBe(403);
    expect(rejected.body.error).toContain('Vérifiez');
  });

  it('routes Platform Admin Firebase login to the mandatory MFA challenge instead of a school session', async () => {
    verifyIdToken.mockResolvedValueOnce(decoded({
      uid: platformUid,
      email: platformEmail,
    }));
    const response = await request(app)
      .post('/api/auth/firebase/session')
      .set('Authorization', 'Bearer platform-token')
      .send({ category: 'PERSONNEL' });

    expect(response.status).toBe(200);
    expect(response.body.mfaRequired).toBe(true);
    expect(response.body.mfaChallengeToken).toBeTruthy();
    const rawCookies = response.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
    expect(cookies.some((cookie: string) => cookie.includes('sh_session='))).toBe(false);
  });

  afterAll(async () => {
    await db.delete(sessions).where(inArray(sessions.userId, [schoolUserId, platformUserId, ...activatedUserIds]));
    await db.delete(auditLogs).where(inArray(auditLogs.userId, [schoolUserId, platformUserId, ...activatedUserIds]));
    await db.delete(platformIdentities).where(eq(platformIdentities.userId, platformUserId));
    await db.delete(users).where(inArray(users.id, [schoolUserId, platformUserId, ...activatedUserIds]));
    await db.delete(activationCodes).where(eq(activationCodes.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    if (previousRequireVerified === undefined) delete process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL;
    else process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL = previousRequireVerified;
    if (previousFirebaseAuthOnly === undefined) delete process.env.FIREBASE_AUTH_ONLY;
    else process.env.FIREBASE_AUTH_ONLY = previousFirebaseAuthOnly;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });
});
