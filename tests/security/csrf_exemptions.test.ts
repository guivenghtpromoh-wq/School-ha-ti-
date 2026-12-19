import { describe, expect, it } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { csrfProtection, isCsrfExemptRequest } from '../../src/server/auth.ts';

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

  it('blocks cookie-authenticated platform approval routes without a CSRF proof', async () => {
    const app = express();
    app.use(cookieParser());
    app.use('/api', csrfProtection);
    app.post('/api/platform-admin/school-requests/:id/approve', (_req, res) => res.sendStatus(204));

    const response = await request(app)
      .post('/api/platform-admin/school-requests/req_123/approve')
      .set('Cookie', 'sh_session=opaque-session');

    expect(response.status).toBe(403);
  });

  it('keeps the exact public school-request submission reachable', async () => {
    const app = express();
    app.use(cookieParser());
    app.use('/api', csrfProtection);
    app.post('/api/school-requests', (_req, res) => res.sendStatus(201));

    const response = await request(app).post('/api/school-requests');
    expect(response.status).toBe(201);
  });

  it('requires same-origin or a CSRF token for login mutations', async () => {
    const app = express();
    app.use(cookieParser());
    app.use('/api', csrfProtection);
    app.post('/api/auth/login', (_req, res) => res.sendStatus(204));

    const blocked = await request(app).post('/api/auth/login');
    expect(blocked.status).toBe(403);

    const allowed = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://school.test')
      .set('Host', 'school.test');
    expect(allowed.status).toBe(204);
  });
});
