import { describe, expect, it } from 'vitest';
import { isCsrfExemptRequest } from '../../src/server/auth.ts';

describe('CSRF public-route exemptions', () => {
  it('keeps the public school-request endpoint exact', () => {
    expect(isCsrfExemptRequest('POST', '/school-requests')).toBe(true);
    expect(isCsrfExemptRequest('POST', '/school-requests/extra')).toBe(false);
    expect(isCsrfExemptRequest('POST', '/platform-admin/school-requests/req_123/approve')).toBe(false);
    expect(isCsrfExemptRequest('PATCH', '/platform-admin/school-requests/req_123/status')).toBe(false);
  });

  it('allows only the tokenized public bootstrap submission routes', () => {
    expect(isCsrfExemptRequest('POST', '/platform-bootstrap/submit/token_123')).toBe(true);
    expect(isCsrfExemptRequest('POST', '/bootstrap/platform-admin/submit/token_123')).toBe(true);
    expect(isCsrfExemptRequest('POST', '/platform-bootstrap/submit')).toBe(false);
    expect(isCsrfExemptRequest('POST', '/platform-bootstrap/submit/token_123/extra')).toBe(false);
    expect(isCsrfExemptRequest('POST', '/platform-bootstrap/verify/token_123')).toBe(false);
  });

  it('does not exempt authentication mutations from CSRF protection', () => {
    for (const path of [
      '/auth/login',
      '/auth/mfa-verify',
      '/auth/activate',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/reauthenticate',
    ]) {
      expect(isCsrfExemptRequest('POST', path)).toBe(false);
    }
  });

  it('does not exempt non-POST methods or lookalike paths', () => {
    expect(isCsrfExemptRequest('GET', '/school-requests')).toBe(false);
    expect(isCsrfExemptRequest('POST', '/not-school-requests')).toBe(false);
    expect(isCsrfExemptRequest('POST', '/school-requests-evil')).toBe(false);
  });
});
