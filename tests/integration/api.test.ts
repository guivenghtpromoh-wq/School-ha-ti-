import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase } from '../../src/db/index.ts';

describe('Institutional Setup & API Flow Integration', () => {
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
  });

  it('should return database status', async () => {
    const res = await request(app).get('/api/auth/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('hasOrganization');
  });

  it('should reject unauthorized institutional establishment creation without the setup key', async () => {
    const res = await request(app)
      .post('/api/admin/institutional-init')
      .send({
        schoolName: 'Lycée National Test',
        schoolCode: 'LNT',
        adminFullName: 'Directeur Test',
        adminEmail: 'dir@test.ht',
        adminPassword: 'Password123!',
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Accès refusé');
  });

  it('should require schoolCode when multiple establishments exist on login', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        identifier: 'nonexistent@test.ht',
        password: 'RandomPassword123!',
      });

    // When multiple organizations exist in DB, schoolCode is required
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Veuillez renseigner le code de votre établissement.');
  });

  it('should reject invalid credentials with non-existent account for given schoolCode', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        schoolCode: 'LCT',
        identifier: 'nonexistent@test.ht',
        password: 'RandomPassword123!',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Identifiants invalides.');
  });

  it('should reject unauthenticated access to WebRTC ICE servers endpoint', async () => {
    const res = await request(app).get('/api/webrtc/ice-servers');
    expect(res.status).toBe(401);
  });

  it('should reject unauthenticated access to documents endpoint', async () => {
    const res = await request(app).get('/api/documents');
    expect(res.status).toBe(401);
  });
});
