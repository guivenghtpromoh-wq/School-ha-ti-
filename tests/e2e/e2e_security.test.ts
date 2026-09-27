import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  students,
  teachers,
  guardians,
  studentGuardians,
  teacherAssignments,
  classes,
  subjects,
  invoices,
  payments,
  receipts,
  documents,
  idempotencyKeys,
  academicYears,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { eq } from 'drizzle-orm';
import { uploadFile } from '../../src/server/storage.ts';
import { User } from '../../src/types/index.ts';

describe('End-to-End (E2E) HTTP Security & Access Control Invariants', () => {
  let app: any;

  const orgA = 'org_e2e_a_' + crypto.randomUUID().slice(0, 8);
  const orgB = 'org_e2e_b_' + crypto.randomUUID().slice(0, 8);

  let dirUserTokenA: string;
  let teacherTokenA: string;
  let student1Token: string;
  let student2Token: string;
  let parentTokenA: string;
  let dirUserTokenB: string;

  let class1Id: string;
  let class2Id: string;
  let student1Id: string;
  let student2Id: string;
  let studentBId: string;
  let invoice1Id: string;
  let invoiceBId: string;
  let doc1Id: string;
  let doc2Id: string;
  let docBId: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // 1. Create two isolated organizations
    await db.insert(organizations).values([
      {
        id: orgA,
        name: 'Collège Excelsior E2E',
        code: 'CE_' + crypto.randomUUID().slice(0, 8),
        status: 'ACTIVE',
      },
      {
        id: orgB,
        name: 'Lycée Toussaint E2E',
        code: 'LT_' + crypto.randomUUID().slice(0, 8),
        status: 'ACTIVE',
      },
    ]);

    // 2. Academic year for Org A
    const yearA = 'year_' + crypto.randomUUID().slice(0, 8);
    await db.insert(academicYears).values({
      id: yearA,
      organizationId: orgA,
      name: '2026-2027',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      isCurrent: true,
      status: 'ACTIVE',
    });

    // 3. Classes in Org A
    class1Id = 'cls_e2e_1_' + crypto.randomUUID().slice(0, 8);
    class2Id = 'cls_e2e_2_' + crypto.randomUUID().slice(0, 8);
    await db.insert(classes).values([
      {
        id: class1Id,
        organizationId: orgA,
        name: '7ème Année Fondamentale A',
        level: 'FONDAMENTALE',
        section: 'A',
      },
      {
        id: class2Id,
        organizationId: orgA,
        name: '8ème Année Fondamentale B',
        level: 'FONDAMENTALE',
        section: 'B',
      },
    ]);

    // 4. Direction Users
    const dirA: User = {
      id: 'usr_dir_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      institutionalId: 'DIR-E2E-A',
      email: 'dir_a_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'DIRECTION',
      fullName: 'Directeur Org A',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c1, ...dirAData } = dirA;
    await db.insert(users).values({ ...dirAData, passwordHash: 'dummy' });
    dirUserTokenA = await createSession(dirA);

    const dirB: User = {
      id: 'usr_dir_b_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgB,
      institutionalId: 'DIR-E2E-B',
      email: 'dir_b_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'DIRECTION',
      fullName: 'Directeur Org B',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c2, ...dirBData } = dirB;
    await db.insert(users).values({ ...dirBData, passwordHash: 'dummy' });
    dirUserTokenB = await createSession(dirB);

    // 5. Teacher in Org A assigned only to Class 1
    const teacherUser: User = {
      id: 'usr_tch_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      institutionalId: 'TCH-E2E-A',
      email: 'tch_a_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'PROFESSEUR',
      fullName: 'Professeur Jean',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c3, ...tchData } = teacherUser;
    await db.insert(users).values({ ...tchData, passwordHash: 'dummy' });
    teacherTokenA = await createSession(teacherUser);

    const teacherRecordId = 'tch_rec_' + crypto.randomUUID().slice(0, 8);
    await db.insert(teachers).values({
      id: teacherRecordId,
      organizationId: orgA,
      userId: teacherUser.id,
      matricule: 'TCH-MAT-' + crypto.randomUUID().slice(0, 8),
      specialty: 'Mathématiques',
    });

    const subjectId = 'sbj_' + crypto.randomUUID().slice(0, 8);
    await db.insert(subjects).values({
      id: subjectId,
      organizationId: orgA,
      name: 'Algèbre',
      code: 'ALG_' + crypto.randomUUID().slice(0, 6),
      coefficient: 3,
    });

    await db.insert(teacherAssignments).values({
      id: 'ta_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      teacherId: teacherRecordId,
      classId: class1Id, // Assigned ONLY to class 1
      subjectId,
    });

    // 6. Student 1 (in Class 1)
    const studentUser1: User = {
      id: 'usr_std_1_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      institutionalId: 'STD-E2E-1-' + crypto.randomUUID().slice(0, 6),
      email: 'std_1_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'ELEVE',
      fullName: 'Élève Un',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c4, ...std1Data } = studentUser1;
    await db.insert(users).values({ ...std1Data, passwordHash: 'dummy' });
    student1Token = await createSession(studentUser1);

    student1Id = 'std_rec_1_' + crypto.randomUUID().slice(0, 8);
    await db.insert(students).values({
      id: student1Id,
      organizationId: orgA,
      userId: studentUser1.id,
      classId: class1Id,
      matricule: 'MAT-1-' + crypto.randomUUID().slice(0, 8),
      firstName: 'Paul',
      lastName: 'Désir',
      gender: 'M',
      birthDate: '2012-04-10',
      status: 'ENROLLED',
    });

    // 7. Student 2 (in Class 2)
    const studentUser2: User = {
      id: 'usr_std_2_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      institutionalId: 'STD-E2E-2-' + crypto.randomUUID().slice(0, 6),
      email: 'std_2_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'ELEVE',
      fullName: 'Élève Deux',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c5, ...std2Data } = studentUser2;
    await db.insert(users).values({ ...std2Data, passwordHash: 'dummy' });
    student2Token = await createSession(studentUser2);

    student2Id = 'std_rec_2_' + crypto.randomUUID().slice(0, 8);
    await db.insert(students).values({
      id: student2Id,
      organizationId: orgA,
      userId: studentUser2.id,
      classId: class2Id,
      matricule: 'MAT-2-' + crypto.randomUUID().slice(0, 8),
      firstName: 'Marie',
      lastName: 'Joseph',
      gender: 'F',
      birthDate: '2011-09-18',
      status: 'ENROLLED',
    });

    // 8. Student in Org B
    studentBId = 'std_rec_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(students).values({
      id: studentBId,
      organizationId: orgB,
      matricule: 'MAT-B-' + crypto.randomUUID().slice(0, 8),
      firstName: 'Cross',
      lastName: 'Student',
      gender: 'M',
      birthDate: '2010-01-01',
      status: 'ENROLLED',
    });

    // 9. Parent in Org A (Linked ONLY to Student 1)
    const parentUser: User = {
      id: 'usr_par_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      institutionalId: 'PAR-E2E-A',
      email: 'par_a_' + crypto.randomUUID().slice(0, 8) + '@test.ht',
      role: 'PARENT',
      fullName: 'Parent Paul',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const { createdAt: _c6, ...parData } = parentUser;
    await db.insert(users).values({ ...parData, passwordHash: 'dummy' });
    parentTokenA = await createSession(parentUser);

    const guardianId = 'grd_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(guardians).values({
      id: guardianId,
      organizationId: orgA,
      userId: parentUser.id,
      relationship: 'Père',
    });

    await db.insert(studentGuardians).values({
      id: 'sg_1_' + crypto.randomUUID().slice(0, 8),
      organizationId: orgA,
      guardianId,
      studentId: student1Id, // Linked ONLY to student 1
      isPrimary: true,
      isFinancial: true,
      emergencyContact: true,
    });

    // 10. Invoices
    invoice1Id = 'inv_1_' + crypto.randomUUID().slice(0, 8);
    await db.insert(invoices).values({
      id: invoice1Id,
      organizationId: orgA,
      studentId: student1Id,
      title: 'Frais Scolarité Octobre',
      amount: '4000.00',
      balance: '4000.00',
      dueDate: '2026-10-31',
      status: 'PENDING',
    });

    invoiceBId = 'inv_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(invoices).values({
      id: invoiceBId,
      organizationId: orgB,
      studentId: studentBId,
      title: 'Frais Org B',
      amount: '5000.00',
      balance: '5000.00',
      dueDate: '2026-10-31',
      status: 'PENDING',
    });

    // 11. Documents with physical dummy storage
    const upload1 = await uploadFile({
      fileName: 'bulletin_std1.pdf',
      buffer: Buffer.from('%PDF-1.4 dummy valid pdf content here'),
      contentType: 'application/pdf',
      organizationId: orgA,
      category: 'BULLETIN',
    });
    doc1Id = 'doc_1_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: doc1Id,
      organizationId: orgA,
      title: 'Bulletin Trimestre 1 - Élève 1',
      category: 'BULLETIN',
      fileUrl: upload1.fileUrl,
      studentId: student1Id,
      uploadedByUserId: dirA.id,
    });

    const upload2 = await uploadFile({
      fileName: 'certificat_std2.pdf',
      buffer: Buffer.from('%PDF-1.4 dummy valid pdf content here 2'),
      contentType: 'application/pdf',
      organizationId: orgA,
      category: 'CERTIFICAT',
    });
    doc2Id = 'doc_2_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: doc2Id,
      organizationId: orgA,
      title: 'Certificat de Scolarité - Élève 2',
      category: 'CERTIFICAT',
      fileUrl: upload2.fileUrl,
      studentId: student2Id,
      uploadedByUserId: dirA.id,
    });

    const uploadB = await uploadFile({
      fileName: 'doc_org_b.pdf',
      buffer: Buffer.from('%PDF-1.4 dummy valid pdf org B'),
      contentType: 'application/pdf',
      organizationId: orgB,
      category: 'DIPLOME',
    });
    docBId = 'doc_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: docBId,
      organizationId: orgB,
      title: 'Diplôme Org B',
      category: 'DIPLOME',
      fileUrl: uploadB.fileUrl,
      studentId: studentBId,
      uploadedByUserId: dirB.id,
    });
  });

  // Test 1: parent → own child only
  it('parent → own child only: should allow parent to view invoices and documents of their linked child', async () => {
    const invRes = await request(app)
      .get(`/api/finance/invoices?studentId=${student1Id}`)
      .set('Authorization', `Bearer ${parentTokenA}`);
    expect(invRes.status).toBe(200);
    expect(Array.isArray(invRes.body)).toBe(true);

    const docRes = await request(app)
      .get(`/api/documents?studentId=${student1Id}`)
      .set('Authorization', `Bearer ${parentTokenA}`);
    expect(docRes.status).toBe(200);
    expect(Array.isArray(docRes.body)).toBe(true);
    expect(docRes.body.some((d: any) => d.id === doc1Id)).toBe(true);
  });

  // Test 2: parent → unrelated child denied
  it('parent → unrelated child denied: should deny parent access to invoices or documents of an unrelated student', async () => {
    const invRes = await request(app)
      .get(`/api/finance/invoices?studentId=${student2Id}`)
      .set('Authorization', `Bearer ${parentTokenA}`);
    expect(invRes.status).toBe(403);

    const docRes = await request(app)
      .get(`/api/documents?studentId=${student2Id}`)
      .set('Authorization', `Bearer ${parentTokenA}`);
    expect(docRes.status).toBe(403);
  });

  // Test 3: student → own data only
  it('student → own data only: should allow student to access their own records', async () => {
    const invRes = await request(app)
      .get(`/api/finance/invoices?studentId=${student1Id}`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(invRes.status).toBe(200);

    const docRes = await request(app)
      .get(`/api/documents?studentId=${student1Id}`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(docRes.status).toBe(200);
  });

  // Test 4: student → another student denied
  it('student → another student denied: should deny student access to another student’s records', async () => {
    const invRes = await request(app)
      .get(`/api/finance/invoices?studentId=${student2Id}`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(invRes.status).toBe(403);

    const docRes = await request(app)
      .get(`/api/documents?studentId=${student2Id}`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(docRes.status).toBe(403);
  });

  // Test 5: teacher → assigned class only
  it('teacher → assigned class only: should allow teacher to view attendance of their assigned class', async () => {
    const res = await request(app)
      .get(`/api/attendance?classId=${class1Id}`)
      .set('Authorization', `Bearer ${teacherTokenA}`);
    expect(res.status).toBe(200);
  });

  // Test 6: teacher → unrelated class denied
  it('teacher → unrelated class denied: should deny teacher access to attendance of unassigned class', async () => {
    const res = await request(app)
      .get(`/api/attendance?classId=${class2Id}`)
      .set('Authorization', `Bearer ${teacherTokenA}`);
    expect(res.status).toBe(403);
  });

  // Test 7: document unauthorized access denied
  it('document unauthorized access denied: student should not be able to download another student’s document', async () => {
    const res = await request(app)
      .get(`/api/documents/${doc2Id}/download`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(res.status).toBe(403);
  });

  // Test 8: file download unauthorized denied
  it('file download unauthorized denied: unauthenticated requests and direct public file access must be denied', async () => {
    // Unauthenticated download must be denied
    const unauthDownload = await request(app).get(`/api/documents/${doc1Id}/download`);
    expect(unauthDownload.status).toBe(401);

    // Direct public /files/:filename route must no longer exist
    const publicAccess = await request(app).get('/files/some_document.pdf');
    expect(publicAccess.status).toBe(404);
  });

  // Test 9: attendance unauthorized class denied
  it('attendance unauthorized class denied: teacher cannot record attendance for an unassigned class', async () => {
    const res = await request(app)
      .post('/api/attendance')
      .set('Authorization', `Bearer ${teacherTokenA}`)
      .send({
        classId: class2Id, // Unassigned class
        date: '2026-10-15',
        records: [{ studentId: student2Id, status: 'PRESENT' }],
      });
    expect(res.status).toBe(403);
  });

  // Test 10: cross-tenant document denied
  it('cross-tenant document denied: direction user cannot download or upload documents across tenants', async () => {
    // Download cross-tenant document
    const resDownload = await request(app)
      .get(`/api/documents/${docBId}/download`)
      .set('Authorization', `Bearer ${dirUserTokenA}`);
    expect(resDownload.status).toBe(403);

    // Upload document targeting cross-tenant student
    const validPdfBase64 = Buffer.from('%PDF-1.4 valid test pdf file bytes').toString('base64');
    const resUpload = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${dirUserTokenA}`)
      .send({
        title: 'Document Tentative Cross-Tenant',
        category: 'ADMINISTRATIF',
        fileData: validPdfBase64,
        fileName: 'test_cross.pdf',
        mimeType: 'application/pdf',
        studentId: studentBId, // Belongs to Org B!
      });
    expect(resUpload.status).toBe(403);
  });

  // Test 11: cross-tenant invoice denied
  it('cross-tenant invoice denied: direction user cannot process payment on an invoice belonging to another tenant', async () => {
    const res = await request(app)
      .post('/api/finance/payments')
      .set('Authorization', `Bearer ${dirUserTokenA}`)
      .send({
        invoiceId: invoiceBId, // Belongs to Org B
        amountReceived: 1000.0,
        paymentMethod: 'CASH',
      });
    expect(res.status).toBe(404);
  });

  // Test 12: concurrent payment idempotency
  it('concurrent payment idempotency: two parallel requests with the same key should produce exactly one payment', async () => {
    const idempotencyKey = 'idem_e2e_' + crypto.randomUUID();

    const paymentData = {
      invoiceId: invoice1Id,
      amountReceived: 1500.0,
      paymentMethod: 'CASH',
    };

    // Fire 2 concurrent HTTP requests with Promise.all
    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/finance/payments')
        .set('Authorization', `Bearer ${dirUserTokenA}`)
        .set('Idempotency-Key', idempotencyKey)
        .send(paymentData),
      request(app)
        .post('/api/finance/payments')
        .set('Authorization', `Bearer ${dirUserTokenA}`)
        .set('Idempotency-Key', idempotencyKey)
        .send(paymentData),
    ]);

    // Both should receive 201 Created
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);

    // Both return identical payment ID and receipt number
    expect(res1.body.paymentId).toBe(res2.body.paymentId);
    expect(res1.body.receiptNumber).toBe(res2.body.receiptNumber);

    // Verify DB integrity: exactly 1 payment record exists
    const storedPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.id, res1.body.paymentId));
    expect(storedPayments.length).toBe(1);

    // Verify the invoice balance was deducted only ONCE: 4000.00 - 1500.00 = 2500.00
    const inv = await db.select().from(invoices).where(eq(invoices.id, invoice1Id)).limit(1);
    expect(parseFloat(inv[0].balance)).toBe(2500.0);
  });

  afterAll(async () => {
    // Clean up all data associated with orgA and orgB
    for (const orgId of [orgA, orgB]) {
      await db.delete(receipts).where(eq(receipts.organizationId, orgId));
      await db.delete(payments).where(eq(payments.organizationId, orgId));
      await db.delete(invoices).where(eq(invoices.organizationId, orgId));
      await db.delete(documents).where(eq(documents.organizationId, orgId));
      await db.delete(teacherAssignments).where(eq(teacherAssignments.organizationId, orgId));
      await db.delete(studentGuardians).where(eq(studentGuardians.organizationId, orgId));
      await db.delete(guardians).where(eq(guardians.organizationId, orgId));
      await db.delete(students).where(eq(students.organizationId, orgId));
      await db.delete(teachers).where(eq(teachers.organizationId, orgId));
      await db.delete(classes).where(eq(classes.organizationId, orgId));
      await db.delete(subjects).where(eq(subjects.organizationId, orgId));
      await db.delete(academicYears).where(eq(academicYears.organizationId, orgId));
      await db.delete(users).where(eq(users.organizationId, orgId));
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
  });
});
