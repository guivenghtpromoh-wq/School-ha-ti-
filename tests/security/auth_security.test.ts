import { describe, it, expect } from 'vitest';
import { hashPassword, comparePassword, createSessionToken, verifySessionToken } from '../../src/server/auth.ts';
import { Role, User } from '../../src/types/index.ts';

describe('Authentication & Security Invariants', () => {
  it('should hash passwords with secure bcrypt salt rounds and verify them', async () => {
    const rawPassword = 'SuperSecurePassword2026!';
    const hash = await hashPassword(rawPassword);

    expect(hash).not.toBe(rawPassword);
    expect(hash.startsWith('$2')).toBe(true);

    const isMatch = await comparePassword(rawPassword, hash);
    expect(isMatch).toBe(true);

    const isWrongMatch = await comparePassword('WrongPassword', hash);
    expect(isWrongMatch).toBe(false);
  });

  it('should sign and verify valid session tokens', () => {
    const mockUser: User = {
      id: 'usr_test_123',
      organizationId: 'org_test_789',
      institutionalId: 'PROF-001',
      email: 'teacher@schoolhait.ht',
      role: 'PROFESSEUR',
      fullName: 'Jean Enseignant',
      phone: '+509 3700-0000',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const token = createSessionToken(mockUser);
    expect(typeof token).toBe('string');
    expect(token.includes('.')).toBe(true);

    const verified = verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.id).toBe(mockUser.id);
    expect(verified?.organizationId).toBe(mockUser.organizationId);
    expect(verified?.role).toBe(mockUser.role);
  });

  it('should reject malformed session token framing', () => {
    const mockUser: User = {
      id: 'usr_framing_test',
      organizationId: 'org_framing_test',
      institutionalId: 'ELV-FRAME',
      email: 'framing@schoolhait.test',
      role: 'ELEVE',
      fullName: 'Test Élève',
      isActive: true,
    };
    const token = createSessionToken(mockUser);
    expect(verifySessionToken(token + '.extra')).toBeNull();
    expect(verifySessionToken('')).toBeNull();
    expect(verifySessionToken('not-a-token')).toBeNull();
  });

  it('should reject tampered session tokens', () => {
    const mockUser: User = {
      id: 'usr_student_456',
      organizationId: 'org_school_1',
      institutionalId: 'ELV-001',
      email: 'student@schoolhait.ht',
      role: 'ELEVE',
      fullName: 'Marie Eleve',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const token = createSessionToken(mockUser);
    const [payloadB64, signature] = token.split('.');

    // Tamper with payload to escalate role to DIRECTION
    const payloadJson = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    payloadJson.role = 'DIRECTION';
    const forgedPayloadB64 = Buffer.from(JSON.stringify(payloadJson)).toString('base64url');
    const forgedToken = forgedPayloadB64 + '.' + signature;

    const result = verifySessionToken(forgedToken);
    expect(result).toBeNull(); // Cryptographic HMAC mismatch must reject token
  });
});
