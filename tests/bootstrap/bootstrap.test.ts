import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  users,
  platformIdentities,
  platformBootstrapTokens,
  platformSystemSettings,
  platformPermissions,
} from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import { generateTotpCode } from '../../src/utils/totp.ts';
import { encryptBootstrapMfaSecret, decryptBootstrapMfaSecret } from '../../src/server/crypto.ts';

describe('Platform Admin Bootstrap Lifecycle & Invariants (Points 4, 5, 13, 14)', () => {
  let app: any;
  let realAdminUser: any = null;
  let realIdentity: any = null;
  let realPermissions: any[] = [];
  let realSettings: any[] = [];

  beforeAll(async () => {
    process.env.BOOTSTRAP_ENCRYPTION_KEY = 'test_bootstrap_encryption_key_32_chars_long_entropy_here!';
    await initDatabase();
    app = await createExpressApp();

    const u = await db.select().from(users).where(eq(users.email, 'michelguiveng@gmail.com'));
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
    await db.delete(platformBootstrapTokens);
    await db.delete(platformIdentities);
    await db.delete(platformSystemSettings);
    await db.delete(platformPermissions);
    await db.delete(users).where(eq(users.email, 'michelguiveng@gmail.com'));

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
  });

  beforeEach(async () => {
    // Reset bootstrap tokens and platform identities for isolated test runs
    await db.delete(platformBootstrapTokens);
    await db.delete(platformIdentities);
    await db.delete(platformSystemSettings);
    await db.delete(platformPermissions);
    await db.delete(users).where(eq(users.email, 'michelguiveng@gmail.com'));
  });

  it('1. should issue secure bootstrap state with linked MFA secret', async () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const mfaSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const encryptedSecret = encryptBootstrapMfaSecret(mfaSecret);

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      mfaSecretEncrypted: encryptedSecret,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      attemptCount: 0,
    });

    // Verify token endpoint
    const verifyRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${rawToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);

    // MFA setup endpoint retrieves linked secret
    const mfaRes = await request(app).get(`/api/bootstrap/platform-admin/mfa-setup/${rawToken}`);
    expect(mfaRes.status).toBe(200);
    expect(mfaRes.body.secret).toBe(mfaSecret);
    expect(mfaRes.body.otpAuthUri).toContain(mfaSecret);
  });

  it('2. should reject bootstrap submit if email does not match PLATFORM_ADMIN_EMAIL', async () => {
    process.env.PLATFORM_ADMIN_EMAIL = 'michelguiveng@gmail.com';

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const mfaSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      mfaSecretEncrypted: encryptBootstrapMfaSecret(mfaSecret),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      attemptCount: 0,
    });

    const res = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${rawToken}`)
      .send({
        fullName: 'Unauthorized Admin',
        email: 'attacker@evil.com',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        totpCode: '123456',
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/non autorisée/i);
  });

  it('3. should complete bootstrap with valid TOTP code and seal permanently without accepting client mfaSecret', async () => {
    process.env.PLATFORM_ADMIN_EMAIL = 'michelguiveng@gmail.com';

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const serverMfaSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const validTotp = generateTotpCode(serverMfaSecret);

    await db.insert(platformBootstrapTokens).values({
      id: 'pbt_' + crypto.randomUUID(),
      tokenHash,
      mfaSecretEncrypted: encryptBootstrapMfaSecret(serverMfaSecret),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      attemptCount: 0,
    });

    // Attempt to pass an attacker-chosen mfaSecret: server must ignore or reject client choosing the secret,
    // and strictly verify TOTP against the server-generated secret!
    const submitRes = await request(app)
      .post(`/api/bootstrap/platform-admin/submit/${rawToken}`)
      .send({
        fullName: 'Michel Guiveng Owner',
        email: 'michelguiveng@gmail.com',
        phone: '+509 3700-0000',
        password: 'ValidPlatformPassword2026!#',
        confirmPassword: 'ValidPlatformPassword2026!#',
        mfaSecret: 'ATTACKER_CHOSEN_SECRET_MUST_BE_IGNORED',
        totpCode: validTotp,
      });

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.success).toBe(true);

    // Verify token is marked used and temporary secret in bootstrap_state is cleared
    const tokenDb = await db
      .select()
      .from(platformBootstrapTokens)
      .where(eq(platformBootstrapTokens.tokenHash, tokenHash))
      .limit(1);
    expect(tokenDb[0].usedAt).not.toBeNull();
    expect(tokenDb[0].mfaSecretEncrypted).toBe('');

    // Verify Platform Admin identity exists with server's MFA secret, encrypted with AES-256-GCM
    const adminIdentity = await db.select().from(platformIdentities);
    expect(adminIdentity.length).toBe(1);
    expect(adminIdentity[0].mfaEnabled).toBe(true);
    expect(adminIdentity[0].mfaSecret).toMatch(/^enc:v1:/);
    expect(decryptBootstrapMfaSecret(adminIdentity[0].mfaSecret)).toBe(serverMfaSecret);

    // Second use of the same token must fail
    const replayRes = await request(app).get(`/api/bootstrap/platform-admin/verify/${rawToken}`);
    expect([400, 403]).toContain(replayRes.status);
  });
});
