import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, activationCodes } from '../../src/db/schema.ts';
import crypto from 'crypto';

describe('Concurrent Activation & Row Locking Security', () => {
  let app: any;
  const testOrgId = 'org_conc_test';
  const rawCode = 'SCH-TEST-ACT-999';
  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // Seed test organization and activation code
    await db.insert(organizations).values({
      id: testOrgId,
      name: 'Lycée Concurrence Test',
      code: 'LCT',
      status: 'ACTIVE',
    }).onConflictDoNothing();

    await db.insert(activationCodes).values({
      id: 'act_conc_1',
      organizationId: testOrgId,
      codeHash,
      codeMasked: 'SCH-***-999',
      role: 'ELEVE',
      targetIdentifier: 'ELV-CONC-001',
      targetName: 'Eleve Concurrence',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isRevoked: false,
      isUsed: false,
    }).onConflictDoNothing();
  });

  it('should allow only one activation to succeed when two requests execute concurrently with the same code', async () => {
    // Fire two activation requests in parallel
    const req1 = request(app)
      .post('/api/auth/activate')
      .send({
        code: rawCode,
        password: 'Password123!',
        email: 'concurrent1@test.ht',
      });

    const req2 = request(app)
      .post('/api/auth/activate')
      .send({
        code: rawCode,
        password: 'Password123!',
        email: 'concurrent2@test.ht',
      });

    const [res1, res2] = await Promise.all([req1, req2]);

    const statuses = [res1.status, res2.status].sort();
    // Exactly one must succeed (201) and the other must fail (400)
    expect(statuses).toEqual([201, 400]);

    const successRes = res1.status === 201 ? res1 : res2;
    const failedRes = res1.status === 400 ? res1 : res2;

    expect(successRes.body.user).toBeDefined();
    expect(successRes.body.token).toBeUndefined(); // Token not returned in body
    expect(failedRes.body.error).toMatch(/déjà été utilisé|invalide/i);
  });
});
