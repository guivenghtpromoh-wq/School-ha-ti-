import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, sessions, competencyFrameworks, competencyDomains, competencies, competencyMasteryLevels, competencyEvaluations, competencyEvidence } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('Competency framework foundation (N03)', () => {
  let app: any;
  let tokenA: string;
  const orgA = 'org_competency_n03_a';
  const orgB = 'org_competency_n03_b';
  const directionId = 'usr_competency_n03_dir';
  const csrf = 'csrf_competency_n03_test';

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Établissement compétences A', code: 'CMPA', status: 'ACTIVE' },
      { id: orgB, name: 'Établissement compétences B', code: 'CMPB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CMP-A',
      email: 'direction.competency.a@test.ht', passwordHash: 'test', role: 'DIRECTION',
      fullName: 'Direction compétences A', isActive: true,
    }).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, directionId, ['academic.competencies.manage']);
    tokenA = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-CMP-A',
      email: 'direction.competency.a@test.ht', role: 'DIRECTION',
      fullName: 'Direction compétences A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(competencyFrameworks).where(eq(competencyFrameworks.id, 'cf_competency_other_tenant'));
    await db.delete(competencyEvidence).where(eq(competencyEvidence.organizationId, orgA));
    await db.delete(competencyEvaluations).where(eq(competencyEvaluations.organizationId, orgA));
    await db.delete(competencies).where(eq(competencies.organizationId, orgA));
    await db.delete(competencyMasteryLevels).where(eq(competencyMasteryLevels.organizationId, orgA));
    await db.delete(competencyDomains).where(eq(competencyDomains.organizationId, orgA));
    await db.delete(competencyFrameworks).where(eq(competencyFrameworks.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  const auth = () => {
    const applyAuth = (test: any) => test
      .set('Cookie', [`sh_session=${tokenA}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => applyAuth(request(app).get(path)),
      post: (path: string) => applyAuth(request(app).post(path)),
    };
  };

  it('creates a tenant-scoped framework and prevents cross-tenant reads', async () => {
    const created = await auth().post('/api/competency-frameworks').send({
      name: 'Compétences fondamentales', description: 'Référentiel de test',
    });
    expect(created.status).toBe(201);
    expect(created.body.organizationId).toBe(orgA);

    const list = await auth().get('/api/competency-frameworks');
    expect(list.status).toBe(200);
    expect(list.body.some((item: any) => item.id === created.body.id)).toBe(true);

    await db.insert(competencyFrameworks).values({
      id: 'cf_competency_other_tenant', organizationId: orgB, name: 'Privé B',
      description: '', status: 'DRAFT', createdByUserId: directionId,
    });
    const inaccessible = await auth().get('/api/competency-frameworks/cf_competency_other_tenant');
    expect(inaccessible.status).toBe(404);
  });
});
