import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  platformIdentities,
  platformPermissions,
  platformBootstrapTokens,
  platformSystemSettings,
  passwordResets,
  documents,
} from '../../src/db/schema.ts';
import { hashPassword, createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
import { validateEnvironment } from '../../src/server/env.ts';
import { eq, sql } from 'drizzle-orm';
import type { User } from '../../src/types/index.ts';

describe('ZIP 15 — Production Readiness & Security Tests (17 Invariants)', () => {
  let app: any;

  const schoolAId = 'org_zip15_a_' + crypto.randomUUID().slice(0, 8);
  const schoolBId = 'org_zip15_b_' + crypto.randomUUID().slice(0, 8);

  let dirUserA: User;
  let dirTokenA: string;
  let dirUserB: User;
  let dirTokenB: string;

  let platformAdminUser: User;
  let platformIdentityId: string;
  let platformAdminToken: string;

  let docSchoolAId: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    const pwdHash = await hashPassword('Zip15SecurePass2026!');

    // 1. Seed two isolated schools
    await db.insert(organizations).values([
      { id: schoolAId, name: 'École Zip15 A', code: 'Z15-A-' + crypto.randomUUID().slice(0, 6), status: 'ACTIVE' },
      { id: schoolBId, name: 'École Zip15 B', code: 'Z15-B-' + crypto.randomUUID().slice(0, 6), status: 'ACTIVE' },
    ]);

    // 2. Users in School A & School B
    dirUserA = {
      id: 'usr_z15_dir_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      institutionalId: 'DIR-Z15-A',
      email: 'directeur.a@zip15.test',
      role: 'DIRECTION',
      fullName: 'Directeur A Zip15',
      phone: '+509 3100-0001',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    dirUserB = {
      id: 'usr_z15_dir_b_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolBId,
      institutionalId: 'DIR-Z15-B',
      email: 'directeur.b@zip15.test',
      role: 'DIRECTION',
      fullName: 'Directeur B Zip15',
      phone: '+509 3100-0002',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    await db.insert(users).values([
      {
        id: dirUserA.id,
        organizationId: dirUserA.organizationId,
        institutionalId: dirUserA.institutionalId,
        email: dirUserA.email,
        role: dirUserA.role,
        fullName: dirUserA.fullName,
        phone: dirUserA.phone,
        passwordHash: pwdHash,
        isActive: true,
      },
      {
        id: dirUserB.id,
        organizationId: dirUserB.organizationId,
        institutionalId: dirUserB.institutionalId,
        email: dirUserB.email,
        role: dirUserB.role,
        fullName: dirUserB.fullName,
        phone: dirUserB.phone,
        passwordHash: pwdHash,
        isActive: true,
      },
    ]);

    await seedDirectionPersonnelPermissions(schoolAId, dirUserA.id, ['personnel.create']);
    dirTokenA = await createSession(dirUserA);
    dirTokenB = await createSession(dirUserB);

    // 3. Platform Admin (scope: PLATFORM, organizationId: null)
    const platUserId = 'usr_plat_zip15_' + crypto.randomUUID().slice(0, 8);
    platformIdentityId = 'pid_zip15_' + crypto.randomUUID().slice(0, 8);

    await db.insert(users).values({
      id: platUserId,
      organizationId: null,
      institutionalId: null,
      email: 'plat.admin@zip15.test',
      passwordHash: pwdHash,
      role: null,
      fullName: 'Platform Admin Zip15',
      isActive: true,
    });

    await db.insert(platformIdentities).values({
      id: platformIdentityId,
      userId: platUserId,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: 'JBSWY3DPEHPK3PXP',
    });

    platformAdminUser = {
      id: platUserId,
      organizationId: null,
      scope: 'PLATFORM',
      platformIdentityId: platformIdentityId,
      institutionalId: null,
      email: 'plat.admin@zip15.test',
      role: null,
      fullName: 'Platform Admin Zip15',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    platformAdminToken = await createSession(platformAdminUser, undefined, {
      scope: 'PLATFORM',
      platformIdentityId: platformIdentityId,
    });

    // 4. Create document in School A
    docSchoolAId = 'doc_z15_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: docSchoolAId,
      organizationId: schoolAId,
      title: 'Document Confidentiel École A',
      category: 'ADMINISTRATIF',
      fileUrl: '/uploads/test_school_a.pdf',
      uploadedByUserId: dirUserA.id,
    });
  });

  // TEST 1: User A in School A cannot read School B personnel
  it('TEST 1: User A in School A cannot read School B data', async () => {
    const res = await request(app)
      .get('/api/personnel')
      .set('Authorization', `Bearer ${dirTokenB}`);

    expect(res.status).toBe(200);
    // User B receives only School B personnel, not School A
    for (const p of res.body) {
      expect(p.organizationId).toBe(schoolBId);
      expect(p.organizationId).not.toBe(schoolAId);
    }
  });

  // TEST 2: User A modifies organizationId in body -> server strictly uses req.user.organizationId
  it('TEST 2: Body organizationId tampering rejected/overridden by server authority', async () => {
    const res = await request(app)
      .post('/api/personnel')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({
        organizationId: schoolBId, // Malicious spoofing attempt
        matricule: 'MAT-ATTACK-' + crypto.randomUUID().slice(0, 4),
        firstName: 'Malicious',
        lastName: 'Creation',
        gender: 'M',
        functionTitle: 'Professeur',
      });

    expect(res.status).toBe(201);
    // Ordinary personnel creation must not assign a contract by default.
    expect(res.body.personnel.contractType).toBe('');
    // Must be bound to School A, NEVER School B
    expect(res.body.personnel.organizationId).toBe(schoolAId);
    expect(res.body.personnel.organizationId).not.toBe(schoolBId);
  });

  // TEST 3: User A modifies organizationId in query -> strictly rejected/scoped
  it('TEST 3: Query parameter organizationId manipulation has zero authority', async () => {
    const res = await request(app)
      .get(`/api/personnel?organizationId=${schoolBId}`)
      .set('Authorization', `Bearer ${dirTokenA}`);

    expect(res.status).toBe(200);
    for (const p of res.body) {
      expect(p.organizationId).toBe(schoolAId);
    }
  });

  // TEST 4: User A replaces resource ID of A with resource of B -> 404/403 (IDOR defense)
  it('TEST 4: Cross-tenant resource ID substitution is strictly rejected', async () => {
    const res = await request(app)
      .get(`/api/documents/${docSchoolAId}`)
      .set('Authorization', `Bearer ${dirTokenB}`);

    expect([403, 404]).toContain(res.status);
  });

  // TEST 5: School user attempts to call a Platform route -> 403 Forbidden
  it('TEST 5: School user calling a Platform route is strictly forbidden (403)', async () => {
    const res = await request(app)
      .get('/api/platform/schools')
      .set('Authorization', `Bearer ${dirTokenA}`);

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Accès réservé exclusivement à l’administration/i);
  });

  // TEST 6: Platform user without specific permission -> 403 Forbidden
  it('TEST 6: Platform user without required permission is rejected (403)', async () => {
    // Platform user has no platform.schools.suspend permission yet
    const res = await request(app)
      .post(`/api/platform/schools/${schoolAId}/suspend`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ reason: 'Non-paiement' });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Permission insuffisante/i);
  });

  // TEST 7: Platform permission associated only to platformIdentityId -> authorized
  it('TEST 7: Platform permission associated exclusively to platformIdentityId authorizes action', async () => {
    // Grant permission bound strictly to platformIdentityId
    await db.insert(platformPermissions).values({
      id: 'perm_z15_' + crypto.randomUUID().slice(0, 8),
      platformIdentityId: platformIdentityId,
      permission: 'platform.schools.suspend',
    });

    const res = await request(app)
      .post(`/api/platform/schools/${schoolAId}/suspend`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .set('X-Reauth-Password', 'Zip15SecurePass2026!')
      .send({ reason: 'Audit administratif' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  // TEST 8: Legacy user_id in platform_permissions is permanently eradicated
  it('TEST 8: platform_permissions.user_id column is permanently eradicated from DB', async () => {
    const columnsRes = await db.execute(
      sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'platform_permissions'`
    );
    const columns = (columnsRes.rows || columnsRes).map((c: any) => c.column_name);

    expect(columns).toContain('platform_identity_id');
    expect(columns).toContain('permission');
    expect(columns).not.toContain('user_id');
  });

  // TEST 9: SESSION_SECRET missing in production -> startup failure
  it('TEST 9: SESSION_SECRET missing or insecure in production causes startup failure', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalSecret = process.env.SESSION_SECRET;

    process.env.NODE_ENV = 'production';
    process.env.SESSION_SECRET = '';

    expect(() => validateEnvironment()).toThrow(/SESSION_SECRET est obligatoire en production/i);

    // Weak secret in production -> startup failure
    process.env.SESSION_SECRET = 'short';
    expect(() => validateEnvironment()).toThrow(/SESSION_SECRET est trop court/i);

    process.env.NODE_ENV = originalEnv;
    process.env.SESSION_SECRET = originalSecret;
  });

  // TEST 10: DATABASE_URL missing in production -> startup failure
  it('TEST 10: DATABASE_URL missing or invalid in production causes startup failure', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalDbUrl = process.env.DATABASE_URL;

    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = '';

    expect(() => validateEnvironment()).toThrow(/DATABASE_URL est obligatoire en production/i);

    process.env.DATABASE_URL = 'mysql://localhost:3306/db';
    expect(() => validateEnvironment()).toThrow(/DATABASE_URL doit être une URL de connexion PostgreSQL valide/i);

    process.env.NODE_ENV = originalEnv;
    process.env.DATABASE_URL = originalDbUrl;
  });

  // TEST: Production cannot silently start with disabled or mismatched Web Push credentials.
  it('requires a valid matching VAPID key pair for production push delivery', () => {
    const previous = {
      nodeEnv: process.env.NODE_ENV,
      vitest: process.env.VITEST,
      publicKey: process.env.WEB_PUSH_VAPID_PUBLIC_KEY,
      privateKey: process.env.WEB_PUSH_VAPID_PRIVATE_KEY,
      subject: process.env.WEB_PUSH_VAPID_SUBJECT,
    };
    const pair = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.VITEST;
      process.env.WEB_PUSH_VAPID_PUBLIC_KEY = '';
      process.env.WEB_PUSH_VAPID_PRIVATE_KEY = '';
      process.env.WEB_PUSH_VAPID_SUBJECT = '';
      expect(() => validateEnvironment()).toThrow(/configuration Web Push VAPID/i);

      process.env.WEB_PUSH_VAPID_PUBLIC_KEY = pair.publicKey.subarray(-65).toString('base64url');
      process.env.WEB_PUSH_VAPID_PRIVATE_KEY = pair.privateKey;
      process.env.WEB_PUSH_VAPID_SUBJECT = 'mailto:push@example.org';
      try {
        validateEnvironment();
      } catch (error) {
        expect(String(error)).not.toMatch(/configuration Web Push VAPID/i);
      }
    } finally {
      if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous.nodeEnv;
      if (previous.vitest === undefined) delete process.env.VITEST;
      else process.env.VITEST = previous.vitest;
      if (previous.publicKey === undefined) delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
      else process.env.WEB_PUSH_VAPID_PUBLIC_KEY = previous.publicKey;
      if (previous.privateKey === undefined) delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
      else process.env.WEB_PUSH_VAPID_PRIVATE_KEY = previous.privateKey;
      if (previous.subject === undefined) delete process.env.WEB_PUSH_VAPID_SUBJECT;
      else process.env.WEB_PUSH_VAPID_SUBJECT = previous.subject;
    }
  });

  // TEST 11: Second Platform bootstrap -> rejected (bootstrap_completed sealed)
  it('TEST 11: Second Platform bootstrap is strictly rejected', async () => {
    // Mark bootstrap completed in system settings
    await db.insert(platformSystemSettings).values({
      key: 'platform_bootstrap_completed',
      value: 'true',
    }).onConflictDoUpdate({
      target: platformSystemSettings.key,
      set: { value: 'true' },
    });

    const dummyToken = crypto.randomBytes(32).toString('hex');
    const res = await request(app).get(`/api/platform-bootstrap/verify/${dummyToken}`);
    expect([400, 403]).toContain(res.status);
  });

  // TEST 12: Bootstrap token reused -> rejected
  it('TEST 12: Reused bootstrap token is strictly rejected', async () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      usedAt: new Date(), // Already used
      revokedAt: null,
      attemptCount: 1,
    });

    const res = await request(app).get(`/api/platform-bootstrap/verify/${rawToken}`);
    expect([400, 403]).toContain(res.status);
  });

  // TEST 13: Bootstrap token expired -> rejected
  it('TEST 13: Expired bootstrap token is strictly rejected', async () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      expiresAt: new Date(Date.now() - 1000 * 60), // Expired 1 min ago
      usedAt: null,
      revokedAt: null,
      attemptCount: 0,
    });

    const res = await request(app).get(`/api/platform-bootstrap/verify/${rawToken}`);
    expect([400, 403]).toContain(res.status);
  });

  // TEST 14: Platform Admin login with unverified MFA -> no full session issued
  it('TEST 14: Platform Admin login requires MFA before issuing full session', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        identifier: 'plat.admin@zip15.test',
        password: 'Zip15SecurePass2026!',
      });

    expect(res.status).toBe(200);
    expect(res.body.mfaRequired).toBe(true);
    expect(res.body).toHaveProperty('mfaChallengeToken');
    // Ensure no session cookie is set prior to MFA validation
    const rawCookies = res.headers['set-cookie'];
    const cookies: string[] = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
    const hasSessionCookie = cookies.some((c: string) => c.startsWith('sh_session='));
    expect(hasSessionCookie).toBe(false);
  });

  // TEST 15: Password reset token used twice -> rejected on second use
  it('TEST 15: Password reset token cannot be used twice (single-use invariant)', async () => {
    const resetRaw = crypto.randomBytes(32).toString('hex');
    const resetHash = crypto.createHash('sha256').update(resetRaw).digest('hex');

    await db.insert(passwordResets).values({
      id: 'rst_z15_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      userId: dirUserA.id,
      tokenHash: resetHash,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      isUsed: false,
    });

    // First reset
    const res1 = await request(app)
      .post('/api/auth/reset-password')
      .send({
        token: resetRaw,
        password: 'BrandNewPassword2026!#',
      });
    expect(res1.status).toBe(200);

    // Second reset with the same token MUST fail
    const res2 = await request(app)
      .post('/api/auth/reset-password')
      .send({
        token: resetRaw,
        password: 'AnotherPassword2026!#',
      });
    expect(res2.status).toBe(400);
    expect(res2.body.error).toMatch(/expiré ou invalide/i);
  });

  // TEST 16: File of School A requested by User B -> rejected
  it('TEST 16: File of School A requested by User B is strictly rejected', async () => {
    const res = await request(app)
      .get(`/api/documents/${docSchoolAId}/download`)
      .set('Authorization', `Bearer ${dirTokenB}`);

    expect([403, 404]).toContain(res.status);
  });

  // TEST 17: Zero demo or fake seed data in production
  it('TEST 17: Zero fake or demo seed data injected in database tables', async () => {
    // Check organizations table has no 'org_platform_root' or demo schools
    const rootOrg = await db.select().from(organizations).where(eq(organizations.id, 'org_platform_root'));
    expect(rootOrg.length).toBe(0);

    // Check users table has no fake 'ADM-ROOT'
    const fakeAdmin = await db.select().from(users).where(eq(users.institutionalId, 'ADM-ROOT'));
    expect(fakeAdmin.length).toBe(0);
  });
});
