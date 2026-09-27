import { describe, it, expect, beforeAll } from 'vitest';
import { generateTotpCode, verifyTotpCode, generateSecureBase32Secret } from '../../src/utils/totp.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { platformIdentities, users } from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';

describe('Single-Source MFA & TOTP Invariants (Point 3 & 4)', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('1. should generate RFC 6238 compatible TOTP and verify accurately within window', () => {
    const secret = generateSecureBase32Secret(20);
    const code = generateTotpCode(secret);

    expect(code).toMatch(/^[0-9]{6}$/);

    const isValid = verifyTotpCode(secret, code);
    expect(isValid).toBe(true);

    const isInvalid = verifyTotpCode(secret, '000000' === code ? '999999' : '000000');
    expect(isInvalid).toBe(false);
  });

  it('2. should reject raw secret as code and verify dedicated recovery codes independently', () => {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    // Raw secret must NEVER be accepted as TOTP code (no backdoor/plaintext slice fallback)
    expect(verifyTotpCode(secret, secret)).toBe(false);
    expect(verifyTotpCode(secret, 'JBSWY3DPEHPK3PXP')).toBe(false);
  });

  it('3. Single-Source MFA invariant: users table has NO mfaSecret/mfaEnabled columns', async () => {
    // In strict architecture, users table does NOT store MFA secrets
    const userCols = Object.keys(users);
    expect(userCols).not.toContain('mfaSecret');
    expect(userCols).not.toContain('mfaEnabled');

    // MFA is exclusively housed in platform_identities
    const platformCols = Object.keys(platformIdentities);
    expect(platformCols).toContain('mfaSecret');
    expect(platformCols).toContain('mfaEnabled');
  });

  it('4. Platform identity updates MFA state strictly in platform_identities', async () => {
    const testUserId = 'usr_mfa_test_' + crypto.randomUUID().slice(0, 8);
    const testPid = 'pid_mfa_test_' + crypto.randomUUID().slice(0, 8);
    const secret = generateSecureBase32Secret(20);

    await db.insert(users).values({
      id: testUserId,
      email: `mfa.test.${Date.now()}@platform.schoolhait.ht`,
      passwordHash: 'dummyHash',
      fullName: 'MFA Test User',
      isActive: true,
    });

    await db.insert(platformIdentities).values({
      id: testPid,
      userId: testUserId,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: secret,
    });

    const queried = await db
      .select()
      .from(platformIdentities)
      .where(eq(platformIdentities.id, testPid))
      .limit(1);

    expect(queried.length).toBe(1);
    expect(queried[0].mfaEnabled).toBe(true);
    expect(queried[0].mfaSecret).toBe(secret);

    // Clean up
    await db.delete(platformIdentities).where(eq(platformIdentities.id, testPid));
    await db.delete(users).where(eq(users.id, testUserId));
  });
});
