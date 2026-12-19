import { describe, expect, it } from 'vitest';
import { isWebSocketSessionConsistent } from '../../server.ts';

const now = Date.parse('2026-12-18T12:00:00.000Z');

type TokenSession = { id: string; scope: 'SCHOOL' | 'PLATFORM'; organizationId: string | null; platformIdentityId: string | null };
type DatabaseSession = { userId: string; scope: 'SCHOOL' | 'PLATFORM'; organizationId: string | null; platformIdentityId: string | null; isRevoked: boolean; expiresAt: Date | string };

function schoolSession(overrides: Partial<TokenSession> = {}): TokenSession {
  return {
    id: 'user-school-a',
    scope: 'SCHOOL' as const,
    organizationId: 'school-a',
    platformIdentityId: null,
    ...overrides,
  };
}

function schoolRow(overrides: Partial<DatabaseSession> = {}): DatabaseSession {
  return {
    userId: 'user-school-a',
    scope: 'SCHOOL' as const,
    organizationId: 'school-a',
    platformIdentityId: null,
    isRevoked: false,
    expiresAt: new Date(now + 60_000),
    ...overrides,
  };
}

describe('WebSocket session binding', () => {
  it('accepts a valid school session bound to the same user and tenant', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow(), now)).toBe(true);
  });

  it('rejects a database session bound to a different user', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ userId: 'other-user' }), now)).toBe(false);
  });

  it('rejects a scope mismatch', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ scope: 'PLATFORM', organizationId: null }), now)).toBe(false);
  });

  it('rejects a tenant mismatch', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ organizationId: 'school-b' }), now)).toBe(false);
  });

  it('rejects platform identity fields on a school session', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ platformIdentityId: 'platform-1' }), now)).toBe(false);
  });

  it('accepts a valid platform session with matching platform identity', () => {
    const token = { id: 'platform-user', scope: 'PLATFORM' as const, organizationId: null, platformIdentityId: 'platform-identity-1' };
    const row = { userId: 'platform-user', scope: 'PLATFORM' as const, organizationId: null, platformIdentityId: 'platform-identity-1', isRevoked: false, expiresAt: new Date(now + 60_000) };
    expect(isWebSocketSessionConsistent(token, row, now)).toBe(true);
  });

  it('rejects a platform identity mismatch or missing identity', () => {
    const token = { id: 'platform-user', scope: 'PLATFORM' as const, organizationId: null, platformIdentityId: 'platform-identity-1' };
    const row = { userId: 'platform-user', scope: 'PLATFORM' as const, organizationId: null, platformIdentityId: 'platform-identity-2', isRevoked: false, expiresAt: new Date(now + 60_000) };
    expect(isWebSocketSessionConsistent(token, row, now)).toBe(false);
    expect(isWebSocketSessionConsistent({ ...token, platformIdentityId: null }, { ...row, platformIdentityId: null }, now)).toBe(false);
  });

  it('rejects revoked and expired sessions', () => {
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ isRevoked: true }), now)).toBe(false);
    expect(isWebSocketSessionConsistent(schoolSession(), schoolRow({ expiresAt: new Date(now) }), now)).toBe(false);
  });
});
