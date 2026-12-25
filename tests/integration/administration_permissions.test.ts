import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations, users, students, sessions, personnel, personnelPermissions, documents, auditLogs,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import type { User } from '../../src/types/index.ts';
import { and, eq } from 'drizzle-orm';

describe('School Administration permissions — tenant-scoped read and write controls', () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const orgA = 'org_admin_a_' + suffix;
  const orgB = 'org_admin_b_' + suffix;
  const adminId = 'usr_admin_' + suffix;
  const studentAId = 'std_admin_a_' + suffix;
  const studentBId = 'std_admin_b_' + suffix;
  const staffId = 'per_admin_' + suffix;
  const directionId = 'usr_direction_' + suffix;
  const directionStaffId = 'per_direction_' + suffix;
  const medicalDocumentId = 'doc_medical_' + suffix;
  const disciplineDocumentId = 'doc_discipline_' + suffix;
  const ordinaryDocumentId = 'doc_admin_' + suffix;
  const localOrdinaryDocumentId = 'doc_admin_local_' + suffix;
  let app: any;
  let token = '';
  let directionToken = '';

  const adminUser: User = {
    id: adminId, organizationId: orgA, institutionalId: adminId,
    email: adminId + '@test.ht', role: 'ADMINISTRATION',
    fullName: 'Administration Test', phone: '', avatarUrl: '', isActive: true,
  };
  const directionUser: User = {
    id: directionId, organizationId: orgA, institutionalId: directionId,
    email: directionId + '@test.ht', role: 'DIRECTION',
    fullName: 'Direction Test', phone: '', avatarUrl: '', isActive: true,
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Établissement Administration A', code: 'ADA-' + suffix, status: 'ACTIVE' },
      { id: orgB, name: 'Établissement Administration B', code: 'ADB-' + suffix, status: 'ACTIVE' },
    ]);
    await db.insert(users).values([
      {
        id: adminId, organizationId: orgA, institutionalId: adminId,
        email: adminUser.email, passwordHash: 'test-hash', role: 'ADMINISTRATION',
        fullName: adminUser.fullName, isActive: true,
      },
      {
        id: directionId, organizationId: orgA, institutionalId: directionId,
        email: directionUser.email, passwordHash: 'test-hash', role: 'DIRECTION',
        fullName: directionUser.fullName, isActive: true,
      },
    ]);
    await db.insert(personnel).values({
      id: staffId, organizationId: orgA, userId: adminId,
      matricule: 'ADMIN-' + suffix, firstName: 'Agent', lastName: 'Administration',
      gender: 'F', functionTitle: 'Agent administratif', departmentName: 'Secrétariat',
      contractType: 'CDI', status: 'ACTIVE',
    });
    await db.insert(personnel).values({
      id: directionStaffId, organizationId: orgA, userId: directionId,
      matricule: 'DIR-' + suffix, firstName: 'Direction', lastName: 'Test',
      gender: 'M', functionTitle: 'Directeur', departmentName: 'Direction',
      contractType: 'CDI', status: 'ACTIVE',
    });
    await db.insert(personnelPermissions).values([
      { id: 'perm_students_read_' + suffix, organizationId: orgA, personnelId: staffId, permission: 'students.read', grantedByUserId: adminId },
      { id: 'perm_documents_read_' + suffix, organizationId: orgA, personnelId: staffId, permission: 'documents.read', grantedByUserId: adminId },
      { id: 'perm_health_read_' + suffix, organizationId: orgA, personnelId: directionStaffId, permission: 'student.health.read', grantedByUserId: directionId },
      { id: 'perm_discipline_read_' + suffix, organizationId: orgA, personnelId: directionStaffId, permission: 'student.discipline.read', grantedByUserId: directionId },
    ]);
    await db.insert(students).values([
      { id: studentAId, organizationId: orgA, matricule: 'ADM-A-' + suffix, firstName: 'Élève', lastName: 'Local', gender: 'F', birthDate: '2011-01-10', status: 'ENROLLED' },
      { id: studentBId, organizationId: orgB, matricule: 'ADM-B-' + suffix, firstName: 'Élève', lastName: 'Externe', gender: 'M', birthDate: '2011-02-10', status: 'ENROLLED' },
    ]);
    await db.insert(documents).values([
      { id: medicalDocumentId, organizationId: orgA, title: 'Dossier santé test', category: 'SANTÉ', fileUrl: 'storage://test/medical', studentId: null, uploadedByUserId: adminId },
      { id: disciplineDocumentId, organizationId: orgA, title: 'Dossier disciplinaire test', category: 'DISCIPLINAIRE', fileUrl: 'storage://test/discipline', studentId: null, uploadedByUserId: adminId },
      { id: ordinaryDocumentId, organizationId: orgA, title: 'Document administratif test', category: 'ADMINISTRATIF', fileUrl: 'storage://test/ordinary', studentId: null, uploadedByUserId: adminId },
      { id: localOrdinaryDocumentId, organizationId: orgA, title: 'Document administratif local', category: 'ADMINISTRATIF', fileUrl: '/api/documents/local/admin-ordinary-test.pdf', studentId: null, uploadedByUserId: directionId },
    ]);
    token = await createSession(adminUser);
    directionToken = await createSession(directionUser);
  });

  it('returns only the permissions assigned to the current personnel record', async () => {
    const res = await request(app)
      .get('/api/auth/permissions')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.permissions).toEqual(expect.arrayContaining(['students.read', 'documents.read']));
    expect(res.body.permissions).not.toContain('students.manage');
  });

  it('allows tenant-scoped student and document reads without exposing another school', async () => {
    const studentsRes = await request(app)
      .get('/api/students?paginated=true')
      .set('Authorization', `Bearer ${token}`);
    expect(studentsRes.status).toBe(200);
    expect(studentsRes.body.data.some((item: any) => item.id === studentAId)).toBe(true);
    expect(studentsRes.body.data.some((item: any) => item.id === studentBId)).toBe(false);

    const documentsRes = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${token}`);
    expect(documentsRes.status).toBe(200);
    expect(Array.isArray(documentsRes.body)).toBe(true);
  });

  it('blocks sensitive medical and disciplinary document downloads and records each denial', async () => {
    for (const documentId of [medicalDocumentId, disciplineDocumentId]) {
      const response = await request(app)
        .get(`/api/documents/${documentId}/download`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(403);

      const events = await db.select().from(auditLogs).where(eq(auditLogs.entityId, documentId));
      expect(events.some((event) => event.action === 'DENY_SENSITIVE_DOCUMENT_DOWNLOAD')).toBe(true);
    }
  });

  it('does not apply the sensitive-category denial to ordinary administrative documents', async () => {
    const response = await request(app)
      .get(`/api/documents/${ordinaryDocumentId}/download`)
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(404); // Authorized by category policy; test object intentionally has no physical file.

    const events = await db.select().from(auditLogs).where(eq(auditLogs.entityId, ordinaryDocumentId));
    expect(events.some((event) => event.action === 'DOWNLOAD_DOCUMENT')).toBe(true);
  });

  it('allows Administration to access ordinary tenant documents through the local-file route', async () => {
    const response = await request(app)
      .get('/api/documents/local/admin-ordinary-test.pdf')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(404); // Authorization passed; the fixture intentionally has no physical file.

    const events = await db.select().from(auditLogs).where(eq(auditLogs.entityId, localOrdinaryDocumentId));
    expect(events.some((event) => event.action === 'DOWNLOAD_DOCUMENT')).toBe(true);
  });

  it('blocks Administration from health and discipline routes while explicitly authorized Direction retains read access', async () => {
    for (const route of ['/api/operations/health', '/api/operations/discipline']) {
      const denied = await request(app)
        .get(route)
        .set('Authorization', `Bearer ${token}`);
      expect(denied.status).toBe(403);
    }

    const health = await request(app)
      .get('/api/operations/health')
      .set('Authorization', `Bearer ${directionToken}`);
    expect(health.status).toBe(200);
    expect(Array.isArray(health.body)).toBe(true);

    const discipline = await request(app)
      .get('/api/operations/discipline')
      .set('Authorization', `Bearer ${directionToken}`);
    expect(discipline.status).toBe(200);
    expect(Array.isArray(discipline.body)).toBe(true);
  });

  it('denies write operations and unrelated parent records without their explicit permissions', async () => {
    const studentWrite = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Nouvo', lastName: 'Elèv', gender: 'F', birthDate: '2012-01-01' });
    expect(studentWrite.status).toBe(403);

    const documentWrite = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Document test', category: 'ADMINISTRATIVE', fileData: 'JVBERi0xLjQ=', fileName: 'test.pdf', mimeType: 'application/pdf' });
    expect(documentWrite.status).toBe(403);

    const guardiansRead = await request(app)
      .get('/api/guardians')
      .set('Authorization', `Bearer ${token}`);
    expect(guardiansRead.status).toBe(403);
  });

  afterAll(async () => {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, orgA));
    await db.delete(documents).where(eq(documents.organizationId, orgA));
    await db.delete(sessions).where(eq(sessions.organizationId, orgA));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgB));
    await db.delete(users).where(eq(users.id, adminId));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(organizations).where(and(eq(organizations.id, orgA)));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });
});
