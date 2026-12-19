import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, students, documents, certificateRecords, certificateSequences,
} from '../../src/db/schema.ts';
import { createSession, createReauthToken } from '../../src/server/auth.ts';

process.env.PUBLIC_APP_URL ??= 'https://school-haiti.test';

describe('School certificate register (Phase 9)', () => {
  let app: any;
  let directionToken = '';
  let unrelatedStudentToken = '';
  let studentOwnerToken = '';
  const org = 'org_certificates_p9';
  const directionId = 'usr_certificates_direction';
  const unrelatedStudentUserId = 'usr_certificates_unrelated_student';
  const studentOwnerUserId = 'usr_certificates_student_owner';
  const studentId = 'stu_certificates_p9';
  const transferStudentId = 'stu_certificates_transfer_p9';
  const documentId = 'doc_certificates_p9';
  const csrf = 'csrf_certificates_p9';

  const auth = (token: string) => {
    const apply = (test: any) => test
      .set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any, reauth?: string) => {
        const test = apply(request(app).post(path).send(body));
        return reauth ? test.set('x-reauth-token', reauth) : test;
      },
    };
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: org, name: 'Établissement Certificats Test', code: 'CERTP9', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      {
        id: directionId, organizationId: org, institutionalId: 'DIR-CERT-P9',
        email: 'direction.cert.p9@test.ht', passwordHash: 'test', role: 'DIRECTION',
        fullName: 'Direction Certificats', isActive: true,
      },
      {
        id: unrelatedStudentUserId, organizationId: org, institutionalId: 'ELEVE-CERT-P9',
        email: 'unrelated.student.cert.p9@test.ht', passwordHash: 'test', role: 'ELEVE',
        fullName: 'Élève non lié', isActive: true,
      },
      {
        id: studentOwnerUserId, organizationId: org, institutionalId: 'ELEVE-CERT-OWNER-P9',
        email: 'student.owner.cert.p9@test.ht', passwordHash: 'test', role: 'ELEVE',
        fullName: 'Élève titulaire', isActive: true,
      },
    ]).onConflictDoNothing();
    await db.insert(students).values({
      id: studentId, organizationId: org, userId: studentOwnerUserId, matricule: 'CERT-P9-001',
      firstName: 'Élève', lastName: 'Confidentiel', gender: 'M',
      birthDate: '2012-01-01', classId: null, status: 'ENROLLED',
    }).onConflictDoNothing();
    await db.insert(students).values({
      id: transferStudentId, organizationId: org, userId: null, matricule: 'CERT-P9-002',
      firstName: 'Élève', lastName: 'Transféré', gender: 'F', birthDate: '2011-03-02',
      classId: null, status: 'TRANSFERRED',
    }).onConflictDoNothing();
    await db.insert(documents).values({
      id: documentId, organizationId: org, title: 'Certificat de scolarité',
      category: 'CERTIFICAT', fileUrl: '/api/documents/local/certificat-test.pdf',
      studentId, uploadedByUserId: directionId,
    }).onConflictDoNothing();
    directionToken = await createSession({
      id: directionId, organizationId: org, institutionalId: 'DIR-CERT-P9',
      email: 'direction.cert.p9@test.ht', role: 'DIRECTION',
      fullName: 'Direction Certificats', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    unrelatedStudentToken = await createSession({
      id: unrelatedStudentUserId, organizationId: org, institutionalId: 'ELEVE-CERT-P9',
      email: 'unrelated.student.cert.p9@test.ht', role: 'ELEVE',
      fullName: 'Élève non lié', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    studentOwnerToken = await createSession({
      id: studentOwnerUserId, organizationId: org, institutionalId: 'ELEVE-CERT-OWNER-P9',
      email: 'student.owner.cert.p9@test.ht', role: 'ELEVE',
      fullName: 'Élève titulaire', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, unrelatedStudentUserId));
    await db.delete(sessions).where(eq(sessions.userId, studentOwnerUserId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(certificateRecords).where(eq(certificateRecords.organizationId, org));
    await db.delete(certificateSequences).where(eq(certificateSequences.organizationId, org));
    await db.delete(documents).where(eq(documents.organizationId, org));
    await db.delete(students).where(eq(students.organizationId, org));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('issues a tenant-scoped certificate and verifies it without exposing student identity', async () => {
    const issued = await auth(directionToken).post('/api/certificates', {
      studentId, documentId, certificateType: 'ENROLLMENT',
      title: 'Certificat de scolarité', academicYear: '2026-2027',
    });
    expect(issued.status).toBe(201);
    expect(issued.body.certificateNumber).toMatch(/^CERT-\d{4}-000001$/);
    expect(issued.body.verificationToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.body.archiveDocumentId).toBeTruthy();
    expect(issued.body.pdfPath).toBe('/api/certificates/' + issued.body.id + '/pdf');
    const anonymousPdf = await request(app).get(issued.body.pdfPath);
    expect(anonymousPdf.status).toBe(401);
    const archivedPdf = await auth(directionToken).get(issued.body.pdfPath);
    expect(archivedPdf.status).toBe(200);
    expect(archivedPdf.headers['content-disposition']).toContain(issued.body.certificateNumber + '.pdf');
    const studentOwnerPdf = await auth(studentOwnerToken).get(issued.body.pdfPath);
    expect(studentOwnerPdf.status).toBe(200);
    expect(studentOwnerPdf.headers['content-type']).toContain('application/pdf');
    const unrelatedStudentPdf = await auth(unrelatedStudentToken).get(issued.body.pdfPath);
    expect(unrelatedStudentPdf.status).toBe(403);
    expect(archivedPdf.headers['content-type']).toContain('application/pdf');
    expect(Buffer.isBuffer(archivedPdf.body)).toBe(true);
    expect(archivedPdf.body.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect(archivedPdf.body.toString('latin1')).toContain('Confidentiel');
    await db.update(students).set({ lastName: 'Nom modifié après émission' }).where(eq(students.id, studentId));
    const regeneratedPdf = await auth(directionToken).get(issued.body.pdfPath);
    expect(regeneratedPdf.status).toBe(200);
    expect(regeneratedPdf.body.toString('latin1')).toContain('Confidentiel');
    expect(regeneratedPdf.body.toString('latin1')).not.toContain('Nom modifié après émission');
    const [archiveDocument] = await db.select().from(documents).where(eq(documents.id, issued.body.archiveDocumentId));
    expect(archiveDocument.category).toBe('CERTIFICAT');
    expect(archiveDocument.fileUrl).toBe(issued.body.pdfPath);

    const verified = await request(app).get(issued.body.verificationPath);
    expect(verified.status).toBe(200);
    expect(verified.body.status).toBe('VALID');
    expect(verified.body.organizationName).toBe('Établissement Certificats Test');
    expect(verified.body).not.toHaveProperty('studentId');
    expect(verified.body).not.toHaveProperty('firstName');
    expect(verified.body).not.toHaveProperty('lastName');

    const list = await auth(directionToken).get('/api/certificates');
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(issued.body.id);

    const missingReauth = await auth(directionToken).post(
      `/api/certificates/${issued.body.id}/revoke`,
      { reason: 'Document émis avec une erreur administrative.' },
    );
    expect(missingReauth.status).toBe(428);

    const revoked = await auth(directionToken).post(
      `/api/certificates/${issued.body.id}/revoke`,
      { reason: 'Document émis avec une erreur administrative.' },
      createReauthToken(directionId),
    );
    expect(revoked.status).toBe(200);
    expect(revoked.body.status).toBe('REVOKED');
    const revokedPdf = await auth(directionToken).get(issued.body.pdfPath);
    expect(revokedPdf.status).toBe(200);
    expect(Buffer.from(revokedPdf.body).toString('latin1')).toContain('REVOQUE');

    const revokedVerification = await request(app).get(issued.body.verificationPath);
    expect(revokedVerification.status).toBe(200);
    expect(revokedVerification.body.status).toBe('REVOKED');
    expect(revokedVerification.headers['cache-control']).toContain('no-store');
  });

  it('rejects a certificate document that is not linked to the requested student', async () => {
    const invalid = await auth(directionToken).post('/api/certificates', {
      studentId: 'student_from_another_tenant', documentId,
      certificateType: 'ENROLLMENT', title: 'Certificat invalide',
    });
    expect(invalid.status).toBe(400);
  });

  it('issues a certificate directly from an enrolled student record without requiring a prior upload', async () => {
    const issued = await auth(directionToken).post('/api/certificates', {
      studentId, certificateType: 'ATTENDANCE',
      title: 'Attestation de fréquentation', academicYear: '2026-2027',
    });
    expect(issued.status).toBe(201);
    expect(issued.body.certificateNumber).toMatch(/^CERT-\d{4}-\d{6}$/);
    const verified = await request(app).get(issued.body.verificationPath);
    expect(verified.status).toBe(200);
    expect(verified.body.status).toBe('VALID');
  });


  it('allows a transferred student to receive a transfer certificate', async () => {
    const issued = await auth(directionToken).post('/api/certificates', {
      studentId: transferStudentId, certificateType: 'TRANSFER',
      title: 'Certificat de transfert', academicYear: '2026-2027',
    });
    expect(issued.status).toBe(201);
    const verified = await request(app).get(issued.body.verificationPath);
    expect(verified.status).toBe(200);
    expect(verified.body.status).toBe('VALID');
  });

});
