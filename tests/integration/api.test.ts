import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db, client } from '../../src/db/index.ts';
import { organizations, academicYears, classes, guardians, studentGuardians, studentEnrollments, studentClassHistory, schoolRequests, virtualClassSessions, virtualClassAttendance, users, personnel, personnelPermissions, documents, sessions, admissions, admissionDocuments, students, activationCodes, auditLogs, studentLifecycleEvents } from '../../src/db/schema.ts';
import { and, eq, sql } from 'drizzle-orm';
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
  let phase3StudentId = '';
  let phase3BulkStudentId = '';
  let phase3GuardianId = '';
  let phase3GuardianUserId = '';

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
    await seedDirectionPersonnelPermissions('org_test_1', 'usr_doc_tenant_a', ['academic.report_cards.manage', 'admissions.read', 'admissions.manage', 'students.read', 'students.manage']);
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

  it('should maintain annual enrollment, family relationships and immutable class-change history', async () => {
    await db.insert(academicYears).values({
      id: 'ay_phase3_test', organizationId: 'org_test_1', name: '2026-2027',
      startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true, status: 'ACTIVE',
    });
    await db.insert(classes).values([
      { id: 'cls_phase3_a', organizationId: 'org_test_1', name: '3e A', level: 'Fondamental', section: 'A', capacity: 35 },
      { id: 'cls_phase3_b', organizationId: 'org_test_1', name: '3e B', level: 'Fondamental', section: 'B', capacity: 35 },
    ]);

    const created = await request(app).post('/api/students')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({
        firstName: 'Élève', lastName: 'Phase Trois', gender: 'F',
        birthDate: '2012-05-14', matricule: 'P3-ENROLL-001', classId: 'cls_phase3_a',
      });
    expect(created.status).toBe(201);
    phase3StudentId = created.body.id;

    const annual = await db.select().from(studentEnrollments)
      .where(eq(studentEnrollments.studentId, phase3StudentId));
    expect(annual).toHaveLength(1);
    expect(annual[0].academicYearId).toBe('ay_phase3_test');
    expect(annual[0].classId).toBe('cls_phase3_a');
    const bulk = await request(app).post('/api/students/bulk-import')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ rows: [{
        firstName: 'Élève', lastName: 'Importé Phase Trois', gender: 'M',
        birthDate: '2011-03-22', classId: 'cls_phase3_a', matricule: 'P3-BULK-002',
      }] });
    expect(bulk.status).toBe(201);
    const [bulkStudent] = await db.select({ id: students.id }).from(students)
      .where(eq(students.matricule, 'P3-BULK-002')).limit(1);
    phase3BulkStudentId = bulkStudent.id;
    const bulkEnrollment = await db.select().from(studentEnrollments)
      .where(eq(studentEnrollments.studentId, phase3BulkStudentId));
    expect(bulkEnrollment).toHaveLength(1);
    expect(bulkEnrollment[0].academicYearId).toBe('ay_phase3_test');
    const bulkHistory = await db.select().from(studentClassHistory)
      .where(eq(studentClassHistory.studentId, phase3BulkStudentId));
    expect(bulkHistory).toHaveLength(1);
    expect(bulkHistory[0].toClassId).toBe('cls_phase3_a');

    const guardian = await request(app).post('/api/guardians')
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({
        fullName: 'Responsable Phase Trois',
        email: 'responsable.phase3@test.ht',
        phone: '+50937001123',
        relationship: 'Mère',
        studentIds: [phase3StudentId],
        isPrimary: true,
        isFinancial: true,
        emergencyContact: true,
      });
    expect(guardian.status).toBe(201);
    phase3GuardianId = guardian.body.id;
    phase3GuardianUserId = guardian.body.userId;

    const relationship = await request(app).put(`/api/students/${phase3StudentId}/guardians/${phase3GuardianId}`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ relationship: 'Tante', isPrimary: true, isFinancial: false, emergencyContact: true });
    expect(relationship.status).toBe(200);
    expect(relationship.body.relationship).toBe('Tante');

    const missingReason = await request(app).put(`/api/students/${phase3StudentId}`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ classId: 'cls_phase3_b' });
    expect(missingReason.status).toBe(400);

    const reassigned = await request(app).put(`/api/students/${phase3StudentId}`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ classId: 'cls_phase3_b', classChangeReason: 'Réorganisation pédagogique de la classe.' });
    expect(reassigned.status).toBe(200);

    const history = (await db.select().from(studentClassHistory)
      .where(eq(studentClassHistory.studentId, phase3StudentId)))
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    expect(history).toHaveLength(2);
    expect(history[0].fromClassId).toBeNull();
    expect(history[0].toClassId).toBe('cls_phase3_a');
    expect(history[1].fromClassId).toBe('cls_phase3_a');
    expect(history[1].toClassId).toBe('cls_phase3_b');

    await db.insert(documents).values({
      id: 'doc_phase3_student', organizationId: 'org_test_1',
      title: 'Certificat de naissance', category: 'CERTIFICAT',
      fileUrl: 'storage://private/student-certificate', studentId: phase3StudentId,
      uploadedByUserId: 'usr_doc_tenant_a',
    });
    const dossier = await request(app).get(`/api/students/${phase3StudentId}/dossier`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(dossier.status).toBe(200);
    expect(dossier.body.student.classId).toBe('cls_phase3_b');
    expect(dossier.body.family[0].relationship).toBe('Tante');
    expect(dossier.body.family[0].emergencyContact).toBe(true);
    expect(dossier.body.enrollments).toHaveLength(1);
    expect(dossier.body.enrollments[0].classId).toBe('cls_phase3_b');
    expect(dossier.body.documents).toHaveLength(1);
    expect(dossier.body.documents[0].title).toBe('Certificat de naissance');
    expect(dossier.body.documents[0]).not.toHaveProperty('fileUrl');

    const crossTenant = await request(app).get(`/api/students/${phase3StudentId}/dossier`)
      .set('Authorization', `Bearer ${tenantBDirectionToken}`);
    expect(crossTenant.status).toBe(404);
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
      '/api/students/nonexistent/lifecycle-events',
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

  it('should require authentication for student lifecycle mutations', async () => {
    const status = await request(app).post('/api/students/nonexistent/lifecycle').send({
      status: 'ACTIVE', reason: 'Test reason', effectiveDate: '2026-12-27',
    });
    const reenroll = await request(app).post('/api/students/nonexistent/re-enroll').send({
      academicYearId: 'missing-year', startDate: '2026-12-27', reason: 'Test reason',
    });
    expect(status.status).toBe(403); // CSRF protection runs before route authentication for POST requests.
    expect(reenroll.status).toBe(403);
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

  it('should expose lifecycle options and history only inside the owning establishment', async () => {
    const history = await request(app).get(`/api/students/${phase3StudentId}/lifecycle-events`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(history.status).toBe(200);
    expect(history.body).toEqual([]);

    const options = await request(app).get(`/api/students/${phase3StudentId}/lifecycle-options`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(options.status).toBe(200);
    expect(options.body.academicYears.some((year: any) => year.id === 'ay_phase3_test')).toBe(true);
    expect(options.body.classes.some((schoolClass: any) => schoolClass.id === 'cls_phase3_a')).toBe(true);

    const crossTenant = await request(app).get(`/api/students/${phase3StudentId}/lifecycle-events`)
      .set('Authorization', `Bearer ${tenantBDirectionToken}`);
    expect(crossTenant.status).toBe(404);
  });

  it('should reject invalid lifecycle transitions and invalid reenrollment years', async () => {
    const transition = await request(app).post(`/api/students/${phase3StudentId}/lifecycle`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'TRANSFERRED', reason: 'Motif de test', effectiveDate: '2026-12-27' });
    expect(transition.status).toBe(400);

    const bypass = await request(app).put(`/api/students/${phase3StudentId}`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'TRANSFERRED' });
    expect(bypass.status).toBe(400);
    expect(bypass.body.error).toMatch(/cycle de vie dédié/i);

    const reenroll = await request(app).post(`/api/students/${phase3StudentId}/re-enroll`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ academicYearId: 'year_other_tenant', startDate: '2026-12-27', reason: 'Motif de test' });
    expect(reenroll.status).toBe(400);
  });

  it('should enforce database immutability for lifecycle events', async () => {
    await expect(db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO student_lifecycle_events
        (id, organization_id, student_id, event_type, from_status, to_status, reason, effective_date, actor_user_id)
        VALUES ('sle_immutable_test', 'org_test_1', ${phase3StudentId}, 'STATUS_CHANGED', 'ENROLLED', 'ACTIVE', 'Test immutabilité', '2026-12-27', 'usr_doc_tenant_a')`);
      await tx.execute(sql`UPDATE student_lifecycle_events SET reason = 'Modification interdite' WHERE id = 'sle_immutable_test'`);
    })).rejects.toThrow(/immutable/i);
  });

  it('revokes linked student sessions and activation codes on suspension and final exit', async () => {
    const lifecycleUserId = 'usr_student_lifecycle_revocation';
    const lifecycleStudentId = 'std_lifecycle_revocation';
    const lifecycleMatricule = 'ELV-LIFECYCLE-REV';
    await db.insert(users).values({
      id: lifecycleUserId, organizationId: 'org_test_1', institutionalId: 'ELE-LIFECYCLE-REV',
      email: 'student.lifecycle.revocation@test.ht', passwordHash: 'test_hash',
      role: 'ELEVE', fullName: 'Élève Révocation', phone: '', isActive: true,
    });
    await db.insert(students).values({
      id: lifecycleStudentId, organizationId: 'org_test_1', userId: lifecycleUserId,
      matricule: lifecycleMatricule, firstName: 'Élève', lastName: 'Révocation',
      gender: 'N', birthDate: '2010-01-01', status: 'ACTIVE',
    });
    await db.insert(activationCodes).values({
      id: 'act_lifecycle_revocation', organizationId: 'org_test_1',
      codeHash: 'hash_lifecycle_revocation_unique', codeMasked: '****-REV',
      role: 'ELEVE', targetIdentifier: lifecycleMatricule, targetName: 'Élève Révocation',
      expiresAt: new Date(Date.now() + 86400000), isRevoked: false, isUsed: false,
    });

    const studentUser = (await db.select().from(users).where(eq(users.id, lifecycleUserId)).limit(1))[0];
    await createSession(studentUser);
    const suspended = await request(app).post(`/api/students/${lifecycleStudentId}/lifecycle`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'SUSPENDED', reason: 'Suspension de contrôle', effectiveDate: '2026-12-27' });
    expect(suspended.status).toBe(200);
    let lifecycleSessions = await db.select().from(sessions).where(eq(sessions.userId, lifecycleUserId));
    expect(lifecycleSessions.length).toBe(1);
    expect(lifecycleSessions.every(session => session.isRevoked)).toBe(true);
    let [code] = await db.select().from(activationCodes).where(eq(activationCodes.id, 'act_lifecycle_revocation')).limit(1);
    expect(code?.isRevoked).toBe(false);

    const reactivated = await request(app).post(`/api/students/${lifecycleStudentId}/lifecycle`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'ACTIVE', reason: 'Fin de suspension', effectiveDate: '2026-12-28' });
    expect(reactivated.status).toBe(200);
    const [activeUser] = await db.select().from(users).where(eq(users.id, lifecycleUserId)).limit(1);
    expect(activeUser?.isActive).toBe(true);
    await createSession(activeUser);

    const transferred = await request(app).post(`/api/students/${lifecycleStudentId}/lifecycle`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`)
      .send({ status: 'TRANSFERRED', reason: 'Transfert vers un autre établissement', effectiveDate: '2026-12-29' });
    expect(transferred.status).toBe(200);
    const [finalUser] = await db.select().from(users).where(eq(users.id, lifecycleUserId)).limit(1);
    expect(finalUser?.isActive).toBe(false);
    lifecycleSessions = await db.select().from(sessions).where(eq(sessions.userId, lifecycleUserId));
    expect(lifecycleSessions.length).toBe(2);
    expect(lifecycleSessions.every(session => session.isRevoked)).toBe(true);
    [code] = await db.select().from(activationCodes).where(eq(activationCodes.id, 'act_lifecycle_revocation')).limit(1);
    expect(code?.isRevoked).toBe(true);

    await db.delete(sessions).where(eq(sessions.userId, lifecycleUserId));
    await db.delete(activationCodes).where(eq(activationCodes.id, 'act_lifecycle_revocation'));
    await db.delete(studentLifecycleEvents).where(eq(studentLifecycleEvents.studentId, lifecycleStudentId));
    await db.delete(students).where(eq(students.id, lifecycleStudentId));
    await db.delete(users).where(eq(users.id, lifecycleUserId));
  });

  it('should export an administrative archive only to authorized users and without private storage URLs', async () => {
    const authorized = await request(app).get(`/api/students/${phase3StudentId}/archive-export`)
      .set('Authorization', `Bearer ${tenantADirectionToken}`);
    expect(authorized.status).toBe(200);
    expect(authorized.headers['content-disposition']).toContain('student-');
    expect(authorized.body.schemaVersion).toBe(1);
    expect(authorized.body.student.id).toBe(phase3StudentId);
    expect(authorized.body).toHaveProperty('family');
    expect(authorized.body).toHaveProperty('enrollments');
    expect(authorized.body).toHaveProperty('classHistory');
    expect(authorized.body).toHaveProperty('lifecycleEvents');
    expect(JSON.stringify(authorized.body)).not.toContain('fileUrl');

    const foreign = await request(app).get(`/api/students/${phase3StudentId}/archive-export`)
      .set('Authorization', `Bearer ${tenantBDirectionToken}`);
    // Cross-tenant resources are intentionally indistinguishable from missing records.
    expect(foreign.status).toBe(404);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, 'usr_student_lifecycle_revocation'));
    await db.delete(activationCodes).where(eq(activationCodes.id, 'act_lifecycle_revocation'));
    await db.delete(studentLifecycleEvents).where(eq(studentLifecycleEvents.studentId, 'std_lifecycle_revocation'));
    await db.delete(students).where(eq(students.id, 'std_lifecycle_revocation'));
    await db.delete(users).where(eq(users.id, 'usr_student_lifecycle_revocation'));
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
    if (phase3BulkStudentId) {
      await db.delete(studentClassHistory).where(eq(studentClassHistory.studentId, phase3BulkStudentId));
      await db.delete(studentEnrollments).where(eq(studentEnrollments.studentId, phase3BulkStudentId));
      await db.delete(activationCodes).where(eq(activationCodes.targetIdentifier, 'P3-BULK-002'));
      await db.delete(students).where(eq(students.id, phase3BulkStudentId));
    }
    if (phase3StudentId) {
      await db.delete(documents).where(eq(documents.id, 'doc_phase3_student'));
      await db.delete(studentClassHistory).where(eq(studentClassHistory.studentId, phase3StudentId));
      await db.delete(studentEnrollments).where(eq(studentEnrollments.studentId, phase3StudentId));
      await db.delete(studentGuardians).where(eq(studentGuardians.studentId, phase3StudentId));
      await db.delete(activationCodes).where(eq(activationCodes.targetIdentifier, 'P3-ENROLL-001'));
      await db.delete(students).where(eq(students.id, phase3StudentId));
    }
    if (phase3GuardianId) {
      await db.delete(activationCodes).where(eq(activationCodes.targetIdentifier, phase3GuardianId));
      await db.delete(guardians).where(eq(guardians.id, phase3GuardianId));
    }
    if (phase3GuardianUserId) await db.delete(users).where(eq(users.id, phase3GuardianUserId));
    await db.delete(classes).where(eq(classes.organizationId, 'org_test_1'));
    await db.delete(academicYears).where(eq(academicYears.id, 'ay_phase3_test'));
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
