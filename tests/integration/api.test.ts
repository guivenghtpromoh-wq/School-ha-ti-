import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db, client } from '../../src/db/index.ts';
import { organizations, schoolRequests, virtualClassSessions, virtualClassAttendance, users, personnel, personnelPermissions, documents, sessions, admissions, admissionDocuments, students, activationCodes, auditLogs } from '../../src/db/schema.ts';
import { and, eq } from 'drizzle-orm';
import { deleteFile } from '../../src/server/storage.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('Institutional Setup & API Flow Integration', () => {
  let app: any;
  let tenantADirectionToken: string;
  let tenantBDirectionToken: string;
  let teacherAcademicToken: string;
  let studentAcademicToken: string;
  let parentAcademicToken: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // Seed two establishments to test multiple establishments disambiguation
    await db.insert(organizations).values([
      {
        id: 'org_test_1',
        name: 'Lycée National Test',
        code: 'LNT',
        status: 'ACTIVE',
      },
      {
        id: 'org_test_2',
        name: 'Lycée Classique Test',
        code: 'LCT',
        status: 'ACTIVE',
      },
    ]).onConflictDoNothing();

    await db.insert(users).values([
      { id: 'usr_doc_tenant_a', organizationId: 'org_test_1', institutionalId: 'DIR-DOC-A', email: 'direction.doc.a@test.ht', passwordHash: 'test_hash', role: 'DIRECTION', fullName: 'Direction A', phone: '', isActive: true },
      { id: 'usr_doc_tenant_b', organizationId: 'org_test_2', institutionalId: 'DIR-DOC-B', email: 'direction.doc.b@test.ht', passwordHash: 'test_hash', role: 'DIRECTION', fullName: 'Direction B', phone: '', isActive: true },
    ]).onConflictDoNothing();
    await seedDirectionPersonnelPermissions('org_test_1', 'usr_doc_tenant_a', ['academic.report_cards.manage', 'admissions.read', 'admissions.manage']);
    await seedDirectionPersonnelPermissions('org_test_2', 'usr_doc_tenant_b', ['admissions.read']);
    const [tenantAUser] = await db.select().from(users).where(eq(users.id, 'usr_doc_tenant_a')).limit(1);
    tenantADirectionToken = await createSession(tenantAUser);
    const [tenantBUser] = await db.select().from(users).where(eq(users.id, 'usr_doc_tenant_b')).limit(1);
    tenantBDirectionToken = await createSession(tenantBUser);
    await db.insert(users).values([
      { id: 'usr_teacher_academic', organizationId: 'org_test_1', institutionalId: 'PROF-ACA-A', email: 'teacher.academic@test.ht', passwordHash: 'test_hash', role: 'PROFESSEUR', fullName: 'Professeur Test', phone: '', isActive: true },
      { id: 'usr_student_academic', organizationId: 'org_test_1', institutionalId: 'ELE-ACA-A', email: 'student.academic@test.ht', passwordHash: 'test_hash', role: 'ELEVE', fullName: 'Élève Test', phone: '', isActive: true },
      { id: 'usr_parent_academic', organizationId: 'org_test_1', institutionalId: 'PAR-ACA-A', email: 'parent.academic@test.ht', passwordHash: 'test_hash', role: 'PARENT', fullName: 'Parent Test', phone: '', isActive: true },
    ]).onConflictDoNothing();
    const [teacherUser] = await db.select().from(users).where(eq(users.id, 'usr_teacher_academic')).limit(1);
    const [studentUser] = await db.select().from(users).where(eq(users.id, 'usr_student_academic')).limit(1);
    const [parentUser] = await db.select().from(users).where(eq(users.id, 'usr_parent_academic')).limit(1);
    teacherAcademicToken = await createSession(teacherUser);
    studentAcademicToken = await createSession(studentUser);
    parentAcademicToken = await createSession(parentUser);
    await db.insert(documents).values({
      id: 'doc_private_tenant_b', organizationId: 'org_test_2', title: 'Document privé B', category: 'TEST',
      fileUrl: 'storage://appwrite/private-file-b', studentId: null, uploadedByUserId: 'usr_doc_tenant_b',
    }).onConflictDoNothing();
  });

  it('should return database status', async () => {
    const res = await request(app).get('/api/auth/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('hasOrganization');
  });

  it('should confirm /api/admin/institutional-init is permanently removed (404)', async () => {
    const res = await request(app)
      .post('/api/admin/institutional-init')
      .set('Authorization', 'Bearer dummy_token_for_route_check')
      .send({
        schoolName: 'Lycée National Test',
        schoolCode: 'LNT',
      });

    expect(res.status).toBe(404);
  });

  it('should accept legitimate public school request through the standard workflow', async () => {
    const res = await request(app)
      .post('/api/school-requests')
      .send({
        institutionName: 'Collège de la Trinité',
        institutionType: 'SECONDAIRE',
        address: '12 Rue Capois',
        city: 'Port-au-Prince',
        department: 'Ouest',
        phone: '+509 3700-1122',
        email: 'direction@trinite.edu.ht',
        responsibleName: 'Jean-Baptiste Duval',
        responsibleFunction: 'Directeur Général',
        estimatedStudentCount: 450,
        message: 'Demande d’ouverture de compte institutionnel.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('requestId');
  });

  it('should accept public student pre-registration and convert an accepted request exactly once', async () => {
    const classLookup = await request(app).get('/api/public/admissions/classes/LNT');
    expect(classLookup.status).toBe(200);
    expect(Array.isArray(classLookup.body)).toBe(true);

    const submitted = await request(app)
      .post('/api/public/admissions')
      .send({
        organizationCode: 'LNT',
        candidateFirstName: 'Candidat',
        candidateLastName: 'Admission',
        birthDate: '2012-04-18',
        gender: 'F',
        parentName: 'Responsable Test',
        parentEmail: 'responsable.admission@test.ht',
        parentPhone: '+50937001122',
      });
    expect(submitted.status).toBe(201);
    expect(submitted.body.trackingCode).toBeTruthy();
    expect(submitted.body.admissionId).toBeTruthy();

    const checkTracking = () => request(app).post('/api/public/admissions/status').send({ trackingCode: submitted.body.trackingCode });
    const pending = await checkTracking();
    expect(pending.status).toBe(200);
    expect(pending.body.status).toBe('PENDING');
    expect(pending.body).not.toHaveProperty('candidateFirstName');
    expect(pending.body).not.toHaveProperty('parentEmail');

    const invalidDocument = await request(app)
      .post('/api/public/admissions/documents')
      .send({ trackingCode: submitted.body.trackingCode, category: 'IDENTITY', fileName: 'invalid.pdf', fileData: 'data:application/pdf;base64,SGVsbG8=' });
    expect(invalidDocument.status).toBe(400);

    const validDocument = await request(app)
      .post('/api/public/admissions/documents')
      .send({
        trackingCode: submitted.body.trackingCode,
        category: 'BIRTH_CERTIFICATE',
        fileName: 'birth-certificate.png',
        fileData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6o0AAAAASUVORK5CYII=',
      });
    expect(validDocument.status).toBe(201);
    expect(validDocument.body.fileName).toBe('birth-certificate.png');
    expect(validDocument.body).not.toHaveProperty('storageKey');

    const list = await request(app)
      .get('/api/operations/admissions')
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(list.status).toBe(200);
    const stored = list.body.find((item: any) => item.id === submitted.body.admissionId);
    expect(stored).toBeTruthy();
    expect(stored).not.toHaveProperty('trackingCodeHash');

    const privateDocuments = await request(app)
      .get('/api/operations/admissions/' + submitted.body.admissionId + '/documents')
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(privateDocuments.status).toBe(200);
    expect(privateDocuments.body).toHaveLength(1);
    expect(privateDocuments.body[0].id).toBe(validDocument.body.id);
    const crossTenantDocuments = await request(app)
      .get('/api/operations/admissions/' + submitted.body.admissionId + '/documents')
      .set('Authorization', `Bearer ${tenantBDirectionToken}`);
    expect(crossTenantDocuments.status).toBe(404);
    const privateDownload = await request(app)
      .get('/api/operations/admissions/' + submitted.body.admissionId + '/documents/' + validDocument.body.id + '/download')
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(privateDownload.status).toBe(200);
    expect(privateDownload.headers['content-type']).toContain('image/png');
    expect(privateDownload.body.length).toBeGreaterThan(0);

    const review = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'UNDER_REVIEW' });
    expect(review.status).toBe(200);

    const missingReason = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'NEEDS_INFORMATION' });
    expect(missingReason.status).toBe(400);

    const needsInformation = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'NEEDS_INFORMATION', decisionReason: 'Veuillez joindre un bulletin scolaire.' });
    expect(needsInformation.status).toBe(200);

    const resumed = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'UNDER_REVIEW' });
    expect(resumed.status).toBe(200);

    const accepted = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'ACCEPTED' });
    expect(accepted.status).toBe(200);

    const forbiddenDirectEnrollment = await request(app)
      .patch('/api/operations/admissions/' + submitted.body.admissionId + '/status')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'ENROLLED' });
    expect(forbiddenDirectEnrollment.status).toBe(400);

    const enrolled = await request(app)
      .post('/api/operations/admissions/' + submitted.body.admissionId + '/enroll')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({});
    expect(enrolled.status).toBe(201);
    expect(enrolled.body.student.status).toBe('ENROLLED');
    expect(enrolled.body.student.matricule).toMatch(/^ELV-\d{4}-[A-F0-9]{8}$/);
    expect(enrolled.body.activationCode).toMatch(/^ACT-ELV-/);

    // Exercise the PostgreSQL constraint directly, bypassing application-level checks.
    let duplicateMatriculeError: any = null;
    try {
      await client.query(
        `INSERT INTO students (id, organization_id, matricule, first_name, last_name, gender, birth_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        ['std_duplicate_admission_matricule', 'org_test_1', enrolled.body.student.matricule,
          'Doublon', 'Matricule', 'F', '2013-01-01', 'ENROLLED'],
      );
    } catch (error) { duplicateMatriculeError = error; }
    expect(duplicateMatriculeError).toMatchObject({ code: '23505' });

    const repeated = await request(app)
      .post('/api/operations/admissions/' + submitted.body.admissionId + '/enroll')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({});
    expect(repeated.status).toBe(200);
    expect(repeated.body.alreadyEnrolled).toBe(true);
    expect(repeated.body).not.toHaveProperty('activationCode');

    const finalStatus = await checkTracking();
    expect(finalStatus.status).toBe(200);
    expect(finalStatus.body.status).toBe('ENROLLED');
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

  it('should apply the virtual classroom schema migration', async () => {
    const sessions = await db.select().from(virtualClassSessions).limit(1);
    const attendance = await db.select().from(virtualClassAttendance).limit(1);
    expect(Array.isArray(sessions)).toBe(true);
    expect(Array.isArray(attendance)).toBe(true);
  });

  it('should require authentication for virtual classroom scheduling and attendance', async () => {
    const courseId = 'course_not_authenticated';
    const sessionId = 'session_not_authenticated';
    const list = await request(app).get(`/api/courses/${courseId}/virtual-sessions`);
    const create = await request(app).post(`/api/courses/${courseId}/virtual-sessions`).send({
      title: 'Séance test', scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    const join = await request(app).post(`/api/courses/${courseId}/virtual-sessions/${sessionId}/join`);
    const attendance = await request(app).get(`/api/courses/${courseId}/virtual-sessions/${sessionId}/attendance`);
    for (const response of [list, create, join, attendance]) {
      expect([401, 403]).toContain(response.status);
    }
  });

  it('should require authentication for protected school operation lookups', async () => {
    const endpoints = [
      '/api/operations/library/borrowers',
      '/api/operations/transport/students',
      '/api/operations/transport/assignments',
      '/api/operations/canteen/students',
      '/api/operations/health/students',
      '/api/operations/discipline/students',
      '/api/operations/admissions/classes',
      '/api/operations/inventory/transactions',
      '/api/operations/hr/users',
      '/api/grades/my-results',
      '/api/attendance/my-records',
      '/api/academic/eligible-teachers',
    ];
    for (const endpoint of endpoints) {
      const response = await request(app).get(endpoint);
      expect([401, 403], endpoint).toContain(response.status);
    }
  });

  it('should enforce academic report-card generation permissions for direction, teacher, student and parent', async () => {
    const direction = await request(app)
      .post('/api/report-cards/generate')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({});
    expect(direction.status).toBe(400); // Direction reaches business validation; missing payload is rejected.

    for (const token of [teacherAcademicToken, studentAcademicToken, parentAcademicToken]) {
      const response = await request(app)
        .post('/api/report-cards/generate')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(response.status).toBe(403);
    }
  });

  it('should reject unauthenticated access to WebRTC ICE servers endpoint', async () => {
    const res = await request(app).get('/api/webrtc/ice-servers');
    expect(res.status).toBe(401);
  });

  it('should reject unauthenticated access to documents endpoint', async () => {
    const res = await request(app).get('/api/documents');
    expect(res.status).toBe(401);
  });

  it('should deny cross-tenant document listing and downloads', async () => {
    const list = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(list.status).toBe(200);
    expect(list.body.some((doc: any) => doc.id === 'doc_private_tenant_b')).toBe(false);

    const download = await request(app)
      .get('/api/documents/doc_private_tenant_b/download')
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(download.status).toBe(403);
  });

  afterAll(async () => {
    const [testAdmission] = await db.select({ id: admissions.id, convertedStudentId: admissions.convertedStudentId })
      .from(admissions).where(eq(admissions.parentEmail, 'responsable.admission@test.ht')).limit(1);
    if (testAdmission?.id) {
      const storedDocuments = await db.select({ storageKey: admissionDocuments.storageKey })
        .from(admissionDocuments).where(eq(admissionDocuments.admissionId, testAdmission.id));
      for (const document of storedDocuments) {
        await deleteFile(document.storageKey, 'org_test_1').catch(() => undefined);
      }
      await db.delete(admissionDocuments).where(eq(admissionDocuments.admissionId, testAdmission.id));
    }
    const convertedStudentId = testAdmission?.convertedStudentId || null;
    if (convertedStudentId) {
      const [testStudent] = await db.select({ matricule: students.matricule })
        .from(students).where(eq(students.id, convertedStudentId)).limit(1);
      if (testStudent) {
        await db.delete(activationCodes).where(and(eq(activationCodes.organizationId, 'org_test_1'), eq(activationCodes.targetIdentifier, testStudent.matricule)));
      }
    }
    await db.delete(admissions).where(eq(admissions.parentEmail, 'responsable.admission@test.ht'));
    if (convertedStudentId) await db.delete(students).where(eq(students.id, convertedStudentId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, 'org_test_1'));
    await db.delete(documents).where(eq(documents.id, 'doc_private_tenant_b'));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, 'org_test_1'));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, 'org_test_2'));
    await db.delete(personnel).where(eq(personnel.organizationId, 'org_test_1'));
    await db.delete(personnel).where(eq(personnel.organizationId, 'org_test_2'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_doc_tenant_a'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_doc_tenant_b'));
    await db.delete(users).where(eq(users.id, 'usr_doc_tenant_a'));
    await db.delete(users).where(eq(users.id, 'usr_doc_tenant_b'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_teacher_academic'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_student_academic'));
    await db.delete(sessions).where(eq(sessions.userId, 'usr_parent_academic'));
    await db.delete(users).where(eq(users.id, 'usr_teacher_academic'));
    await db.delete(users).where(eq(users.id, 'usr_student_academic'));
    await db.delete(users).where(eq(users.id, 'usr_parent_academic'));
    await db.delete(organizations).where(eq(organizations.id, 'org_test_1'));
    await db.delete(organizations).where(eq(organizations.id, 'org_test_2'));
    await db.delete(schoolRequests).where(eq(schoolRequests.email, 'direction@trinite.edu.ht'));
  });
});
