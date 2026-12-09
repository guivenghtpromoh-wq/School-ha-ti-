import { describe, it, expect } from 'vitest';
import { verifyWebSocketOrigin } from '../../server.ts';

describe('WebSocket Origin Security & Invariants (Section 3)', () => {
  const allowedOriginsConfig = 'https://app.schoolhait.ht,https://admin.schoolhait.ht';

  describe('1. Development environment', () => {
    it('should permit localhost and 127.0.0.1 in development', () => {
      const resLocalhost = verifyWebSocketOrigin('http://localhost:3000', 'localhost:3000', {
        isProd: false,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resLocalhost.allowed).toBe(true);

      const res127 = verifyWebSocketOrigin('http://127.0.0.1:3000', '127.0.0.1:3000', {
        isProd: false,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(res127.allowed).toBe(true);
    });

    it('should reject unknown external origins in development', () => {
      const resUnknown = verifyWebSocketOrigin('https://malicious-attacker.example', 'localhost:3000', {
        isProd: false,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resUnknown.allowed).toBe(false);
      expect(resUnknown.reason).toMatch(/not permitted in development/i);
    });

    it('should permit explicitly allowed origins in development', () => {
      const resAllowed = verifyWebSocketOrigin('https://app.schoolhait.ht', 'localhost:3000', {
        isProd: false,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resAllowed.allowed).toBe(true);
    });

    it('should permit no origin header in development (non-browser tools)', () => {
      const resNone = verifyWebSocketOrigin(undefined, 'localhost:3000', {
        isProd: false,
      });
      expect(resNone.allowed).toBe(true);
    });
  });

  describe('2. Production environment — Strict ALLOWED_WS_ORIGINS enforcement', () => {
    it('should permit origins explicitly listed in ALLOWED_WS_ORIGINS', () => {
      const res1 = verifyWebSocketOrigin('https://app.schoolhait.ht', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(res1.allowed).toBe(true);

      const res2 = verifyWebSocketOrigin('https://admin.schoolhait.ht', 'admin.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(res2.allowed).toBe(true);
    });

    it('should NEVER automatically permit localhost or 127.0.0.1 in production', () => {
      const resLocalhost = verifyWebSocketOrigin('http://localhost:3000', 'localhost:3000', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resLocalhost.allowed).toBe(false);
      expect(resLocalhost.reason).toMatch(/not permitted in production/i);

      const res127 = verifyWebSocketOrigin('http://127.0.0.1:3000', '127.0.0.1:3000', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(res127.allowed).toBe(false);
      expect(res127.reason).toMatch(/not permitted in production/i);
    });

    it('should reject unlisted external origins in production (Cross-Site WebSocket Hijacking)', () => {
      const resEvil = verifyWebSocketOrigin('https://malicious-attacker.com', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resEvil.allowed).toBe(false);
      expect(resEvil.reason).toMatch(/not permitted in production/i);
    });

    it('should require Origin header in production', () => {
      const resMissing = verifyWebSocketOrigin(undefined, 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resMissing.allowed).toBe(false);
      expect(resMissing.reason).toMatch(/required in production/i);
    });
  });

  describe('3. RFC 6454 Origin Format — Strict No-Path/No-Query Invariant', () => {
    it('should reject an origin containing a path (e.g. https://app.schoolhait.ht/login)', () => {
      const resWithPath = verifyWebSocketOrigin('https://app.schoolhait.ht/login', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resWithPath.allowed).toBe(false);
      expect(resWithPath.reason).toMatch(/path, query, or hash/i);
    });

    it('should reject an origin with a trailing slash (e.g. https://app.schoolhait.ht/)', () => {
      const resWithSlash = verifyWebSocketOrigin('https://app.schoolhait.ht/', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resWithSlash.allowed).toBe(false);
      expect(resWithSlash.reason).toMatch(/path, query, or hash/i);
    });

    it('should reject an origin containing a query string (e.g. https://app.schoolhait.ht?token=xxx)', () => {
      const resWithQuery = verifyWebSocketOrigin('https://app.schoolhait.ht?token=xxx', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resWithQuery.allowed).toBe(false);
      expect(resWithQuery.reason).toMatch(/path, query, or hash/i);
    });

    it('should reject malformed or non-URL origin strings', () => {
      const resMalformed = verifyWebSocketOrigin('not-a-valid-origin', 'app.schoolhait.ht', {
        isProd: true,
        allowedOrigins: allowedOriginsConfig,
      });
      expect(resMalformed.allowed).toBe(false);
      expect(resMalformed.reason).toMatch(/invalid origin/i);
    });
  });
});
