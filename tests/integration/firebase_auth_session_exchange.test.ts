import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { comparePassword, hashPassword } from '../../src/server/auth.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  activationCodes,
  auditLogs,
  organizations,
  platformIdentities,
  personnel,
  personnelPermissions,
  personnelPermissionRequests,
  sessions,
  users,
} from '../../src/db/schema.ts';

const { verifyIdToken, revokeRefreshTokens, updateUser, getUserByEmail, createUser, deleteUser } = vi.hoisted(() => ({ verifyIdToken: vi.fn(), revokeRefreshTokens: vi.fn(), updateUser: vi.fn(), getUserByEmail: vi.fn(), createUser: vi.fn(), deleteUser: vi.fn() }));

vi.mock('../../src/server/firebaseAdmin.ts', () => ({
  getFirebaseAdminAuth: () => ({ verifyIdToken, revokeRefreshTokens, updateUser, getUserByEmail, createUser, deleteUser }),
}));

describe('Firebase session exchange security', () => {
  const organizationId = 'org_firebase_auth_test';
  const schoolUserId = 'usr_firebase_school_test';
  const parentUserId = 'usr_firebase_parent_test';
  const teacherUserId = 'usr_firebase_teacher_test';
  const directorUserId = 'usr_firebase_director_test';
  const platformUserId = 'usr_firebase_platform_test';
  const legacyUserId = 'usr_firebase_legacy_test';
  const schoolUid = 'firebase-school-test-uid';
  const parentUid = 'firebase-parent-test-uid';
  const teacherUid = 'firebase-teacher-test-uid';
  const directorUid = 'firebase-director-test-uid';
  const platformUid = 'firebase-platform-test-uid';
  const schoolEmail = 'firebase-school@test.invalid';
  const parentEmail = 'firebase-parent@test.invalid';
  const teacherEmail = 'firebase-teacher@test.invalid';
  const directorEmail = 'firebase-director@test.invalid';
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
        id: parentUserId,
        organizationId,
        institutionalId: 'FBAUTH-PARENT',
        email: parentEmail,
        firebaseUid: parentUid,
        passwordHash: 'test-only-placeholder-hash',
        role: 'PARENT',
        fullName: 'Parent Firebase Test',
        isActive: true,
      },
      {
        id: teacherUserId,
        organizationId,
        institutionalId: 'FBAUTH-TEACHER',
        email: teacherEmail,
        firebaseUid: teacherUid,
        passwordHash: 'test-only-placeholder-hash',
        role: 'PROFESSEUR',
        fullName: 'Professeur Firebase Test',
        isActive: true,
      },
      {
        id: directorUserId,
        organizationId,
        institutionalId: 'FBAUTH-DIRECTOR',
        email: directorEmail,
        firebaseUid: directorUid,
        passwordHash: 'test-only-placeholder-hash',
        role: 'DIRECTION',
        fullName: 'Direction Firebase Test',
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

    await db.insert(users).values({
      id: legacyUserId,
      organizationId,
      institutionalId: 'FBAUTH-LEGACY',
      email: 'legacy-firebase@test.invalid',
      passwordHash: await hashPassword('LegacyPassword2026!'),
      role: 'ELEVE',
      fullName: 'Ancien compte Firebase Test',
      isActive: true,
    }).onConflictDoNothing();
  });

  beforeEach(() => {
    verifyIdToken.mockReset();
    revokeRefreshTokens.mockReset();
    updateUser.mockReset();
    getUserByEmail.mockReset();
    createUser.mockReset();
    deleteUser.mockReset();
  });

  it('rejects an incorrect historical password without creating a Firebase identity', async () => {
    const response = await request(app)
      .post('/api/auth/firebase/migrate-legacy')
      .set('Cookie', 'sh_csrf=test-csrf')
      .set('X-CSRF-Token', 'test-csrf')
      .send({ identifier: 'FBAUTH-LEGACY', password: 'WrongPassword2026!', schoolCode: 'FBAUTH', category: 'STUDENT_GUARDIAN' });
    expect(response.status).toBe(401);
    expect(createUser).not.toHaveBeenCalled();
  });

  it('does not claim an already-existing Firebase identity by email alone', async () => {
    getUserByEmail.mockResolvedValueOnce({ uid: 'firebase-existing-unverified', email: 'legacy-firebase@test.invalid', emailVerified: false });
    const response = await request(app)
      .post('/api/auth/firebase/migrate-legacy')
      .set('Cookie', 'sh_csrf=test-csrf')
      .set('X-CSRF-Token', 'test-csrf')
      .send({ identifier: 'FBAUTH-LEGACY', password: 'LegacyPassword2026!', schoolCode: 'FBAUTH', category: 'STUDENT_GUARDIAN' });

    expect(response.status).toBe(409);
    expect(createUser).not.toHaveBeenCalled();
    const unchanged = await db.select().from(users).where(eq(users.id, legacyUserId)).limit(1);
    expect(unchanged[0].firebaseUid).toBeNull();
  });

  it('links a legacy account only after bcrypt verification and requires email verification', async () => {
    const firebaseUid = 'firebase-legacy-migrated-uid';
    const notFound = Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
    getUserByEmail.mockRejectedValueOnce(notFound);
    createUser.mockResolvedValueOnce({ uid: firebaseUid, email: 'legacy-firebase@test.invalid', emailVerified: false });

    const response = await request(app)
      .post('/api/auth/firebase/migrate-legacy')
      .set('Cookie', 'sh_csrf=test-csrf')
      .set('X-CSRF-Token', 'test-csrf')
      .send({ identifier: 'FBAUTH-LEGACY', password: 'LegacyPassword2026!', schoolCode: 'FBAUTH', category: 'STUDENT_GUARDIAN' });

    expect(response.status).toBe(200);
    expect(response.body.email).toBe('legacy-firebase@test.invalid');
    expect(response.body.emailVerified).toBe(false);
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({
      email: 'legacy-firebase@test.invalid',
      password: 'LegacyPassword2026!',
      emailVerified: false,
    }));
    const linked = await db.select().from(users).where(eq(users.id, legacyUserId)).limit(1);
    expect(linked[0].firebaseUid).toBe(firebaseUid);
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

  it('completes Firebase session, identity and profile journeys for student, parent, teacher and director', async () => {
    const roles = [
      { id: schoolUserId, uid: schoolUid, email: schoolEmail, role: 'ELEVE', category: 'STUDENT_GUARDIAN' },
      { id: parentUserId, uid: parentUid, email: parentEmail, role: 'PARENT', category: 'STUDENT_GUARDIAN' },
      { id: teacherUserId, uid: teacherUid, email: teacherEmail, role: 'PROFESSEUR', category: 'PERSONNEL' },
      { id: directorUserId, uid: directorUid, email: directorEmail, role: 'DIRECTION', category: 'PERSONNEL' },
    ] as const;

    for (const role of roles) {
      const firebaseToken = `valid-${role.role.toLowerCase()}-token`;
      verifyIdToken.mockResolvedValueOnce(decoded({
        uid: role.uid,
        email: role.email,
        email_verified: true,
      }));

      const exchanged = await request(app)
        .post('/api/auth/firebase/session')
        .set('Authorization', `Bearer ${firebaseToken}`)
        .send({ category: role.category, schoolCode: 'FBAUTH' });

      expect(exchanged.status).toBe(200);
      expect(exchanged.body.user.id).toBe(role.id);
      expect(exchanged.body.user.role).toBe(role.role);
      expect(exchanged.body.user.organizationId).toBe(organizationId);
      expect(verifyIdToken).toHaveBeenCalledWith(firebaseToken, true);

      const rawCookies = exchanged.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
      const sessionCookie = cookies.find((cookie: string) => cookie.startsWith('sh_session='));
      expect(sessionCookie).toBeTruthy();
      const cookieValue = sessionCookie!.split(';')[0];

      const identity = await request(app)
        .get('/api/auth/me')
        .set('Cookie', cookieValue);
      expect(identity.status).toBe(200);
      expect(identity.body.user.id).toBe(role.id);
      expect(identity.body.user.role).toBe(role.role);
      expect(identity.body.organization.id).toBe(organizationId);

      const profile = await request(app)
        .get('/api/auth/profile')
        .set('Cookie', cookieValue);
      expect(profile.status).toBe(200);
      expect(profile.body.profile.id).toBe(role.id);
      expect(profile.body.profile.role).toBe(role.role);
    }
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
    const testUserIds = [schoolUserId, parentUserId, teacherUserId, directorUserId, platformUserId, legacyUserId, ...activatedUserIds];
    await db.delete(sessions).where(inArray(sessions.userId, testUserIds));
    await db.delete(auditLogs).where(inArray(auditLogs.userId, testUserIds));
    await db.delete(platformIdentities).where(eq(platformIdentities.userId, platformUserId));
    const testPersonnel = await db.select({ id: personnel.id }).from(personnel).where(inArray(personnel.userId, testUserIds));
    const testPersonnelIds = testPersonnel.map((record) => record.id);
    // The activation flow may provision a Director profile even when its
    // generated account ID is not part of the fixed fixture list.
    const organizationPersonnel = await db.select({ id: personnel.id }).from(personnel)
      .where(eq(personnel.organizationId, organizationId));
    const allTestPersonnelIds = Array.from(new Set([
      ...testPersonnelIds,
      ...organizationPersonnel.map((record) => record.id),
    ]));
    if (allTestPersonnelIds.length) {
      await db.delete(personnelPermissionRequests).where(inArray(personnelPermissionRequests.personnelId, allTestPersonnelIds));
      await db.delete(personnelPermissions).where(inArray(personnelPermissions.personnelId, allTestPersonnelIds));
      await db.delete(personnel).where(inArray(personnel.id, allTestPersonnelIds));
    }
    await db.delete(users).where(inArray(users.id, testUserIds));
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
