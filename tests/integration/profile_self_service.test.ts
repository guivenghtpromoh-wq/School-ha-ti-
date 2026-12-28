import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  auditLogs,
  organizations,
  personnel,
  sessions,
  students,
  users,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import type { Role, User } from '../../src/types/index.ts';
import { eq } from 'drizzle-orm';

vi.mock('../../src/server/storage.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/server/storage.ts')>();
  return {
    ...actual,
    uploadFile: vi.fn(async ({ fileName, organizationId }: { fileName: string; organizationId: string }) => ({
      fileUrl: `https://storage.test/${organizationId}/${fileName}`,
    })),
  };
});
import { uploadFile } from '../../src/server/storage.ts';

const SCHOOL_ROLES: Role[] = [
  'DIRECTION',
  'ADMINISTRATION',
  'COMPTABILITE',
  'RH',
  'SERVICES_SCOLAIRES',
  'PROFESSEUR',
  'ELEVE',
  'PARENT',
];

describe('Self-service profile — all school roles', () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const organizationId = 'org_profile_' + suffix;
  const userIds = Object.fromEntries(SCHOOL_ROLES.map((role) => [role, 'usr_profile_' + role.toLowerCase() + '_' + suffix])) as Record<Role, string>;
  const tokens = {} as Record<Role, string>;
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values({
      id: organizationId,
      name: 'Établissement Profil Test',
      code: 'PROF-' + suffix.toUpperCase(),
      status: 'ACTIVE',
    });

    const userRows = SCHOOL_ROLES.map((role) => ({
      id: userIds[role],
      organizationId,
      institutionalId: role + '-' + suffix,
      email: role.toLowerCase() + '-' + suffix + '@profile.test',
      passwordHash: 'not-used-by-session-tests',
      role,
      fullName: 'Compte ' + role,
      phone: '',
      isActive: true,
    }));
    await db.insert(users).values(userRows);

    const personnelRoles: Role[] = [
      'DIRECTION',
      'ADMINISTRATION',
      'COMPTABILITE',
      'RH',
      'SERVICES_SCOLAIRES',
      'PROFESSEUR',
    ];
    await db.insert(personnel).values(personnelRoles.map((role) => ({
      id: 'per_profile_' + role.toLowerCase() + '_' + suffix,
      organizationId,
      userId: userIds[role],
      matricule: 'MAT-' + role + '-' + suffix,
      firstName: 'Compte',
      lastName: role,
      gender: 'M',
      functionTitle: role === 'PROFESSEUR' ? 'Professeur' : role,
      contractType: 'CDI',
      status: 'ACTIVE',
    })));

    await db.insert(students).values({
      id: 'std_profile_' + suffix,
      organizationId,
      userId: userIds.ELEVE,
      matricule: 'ELV-' + suffix,
      firstName: 'Compte',
      lastName: 'ELEVE',
      gender: 'M',
      birthDate: '2010-01-01',
      status: 'ENROLLED',
    });

    for (const role of SCHOOL_ROLES) {
      const user: User = {
        id: userIds[role],
        organizationId,
        institutionalId: role + '-' + suffix,
        email: role.toLowerCase() + '-' + suffix + '@profile.test',
        role,
        fullName: 'Compte ' + role,
        phone: '',
        isActive: true,
      };
      tokens[role] = await createSession(user);
    }
  });

  it('allows every school role to read, update and reload only its own profile', async () => {
    for (const role of SCHOOL_ROLES) {
      const token = tokens[role];
      const fullName = 'Profil modifié ' + role;
      const payload = {
        fullName,
        phone: '+509 3700 0000',
        birthDate: '2008-06-15',
        gender: 'F',
        address: 'Rue de test',
        city: 'Port-au-Prince',
        country: 'Haïti',
        emergencyContact: '+509 3700 0001',
        bio: 'Mise à jour de profil de test.',
      };

      const before = await request(app)
        .get('/api/auth/profile')
        .set('Authorization', `Bearer ${token}`);
      expect(before.status, role + ' profile GET').toBe(200);
      expect(before.body.profile.id).toBe(userIds[role]);

      const update = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(update.status, role + ' profile PUT: ' + JSON.stringify(update.body)).toBe(200);
      expect(update.body.success).toBe(true);
      expect(update.body.profile.fullName).toBe(fullName);
      expect(update.body.profile.phone).toBe(payload.phone);

      const after = await request(app)
        .get('/api/auth/profile')
        .set('Authorization', `Bearer ${token}`);
      expect(after.status, role + ' profile reload').toBe(200);
      expect(after.body.profile.fullName).toBe(fullName);
      expect(after.body.profile.city).toBe(payload.city);
    }
  });

  it('uploads and returns the authenticated user profile photo through the single profile route', async () => {
    const token = tokens.PROFESSEUR;
    const avatarData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=';
    const update = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Compte PROFESSEUR', avatarData });

    expect(update.status, JSON.stringify(update.body)).toBe(200);
    expect(update.body.profile.avatarUrl).toBe(`https://storage.test/${organizationId}/profile-avatar.png`);
    expect(vi.mocked(uploadFile)).toHaveBeenCalledWith(expect.objectContaining({
      organizationId,
      category: 'profile-avatar',
      contentType: 'image/png',
    }));

    const reload = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(reload.body.profile.avatarUrl).toBe(update.body.profile.avatarUrl);

    const invalid = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Compte PROFESSEUR', avatarData: 'data:text/html;base64,PHNjcmlwdD4=' });
    expect(invalid.status).toBe(400);
  });

  it('synchronizes linked student and personnel directory records', async () => {
    const studentToken = tokens.ELEVE;
    await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ fullName: 'Marie Élève', phone: '111', birthDate: '2009-02-03', gender: 'F' })
      .expect(200);

    const studentRows = await db.select().from(students).where(eq(students.userId, userIds.ELEVE));
    expect(studentRows[0].firstName).toBe('Marie');
    expect(studentRows[0].lastName).toBe('Élève');
    expect(studentRows[0].birthDate).toBe('2009-02-03');

    const teacherToken = tokens.PROFESSEUR;
    await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ fullName: 'Jean Professeur', phone: '222', address: 'Adresse professeur', gender: 'M' })
      .expect(200);

    const personnelRows = await db.select().from(personnel).where(eq(personnel.userId, userIds.PROFESSEUR));
    expect(personnelRows[0].firstName).toBe('Jean');
    expect(personnelRows[0].lastName).toBe('Professeur');
    expect(personnelRows[0].phone).toBe('222');
    expect(personnelRows[0].address).toBe('Adresse professeur');
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.organizationId, organizationId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(personnel).where(eq(personnel.organizationId, organizationId));
    await db.delete(students).where(eq(students.organizationId, organizationId));
    await db.delete(users).where(eq(users.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});
