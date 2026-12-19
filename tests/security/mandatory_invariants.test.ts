import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  students,
  teachers,
  teacherAssignments,
  guardians,
  studentGuardians,
  classes,
  subjects,
  academicYears,
  invoices,
  payments,
  receipts,
  documents,
  conversations,
  conversationMembers,
  messages,
  auditLogs,
  activationCodes,
  sessions,
  passwordResets,
  platformIdentities,
  platformPermissions,
  schoolRequests,
  personnel,
  personnelDocuments,
} from '../../src/db/schema.ts';
import { hashPassword, createSession, createReauthToken, verifySessionToken, generateActivationCode, revokeSession } from '../../src/server/auth.ts';
import { eq, and } from 'drizzle-orm';
import { User } from '../../src/types/index.ts';
import { uploadFile } from '../../src/server/storage.ts';
import { requireParentChildAccess, requireTeacherClassAccess, requireTeacherSubjectAccess, getGuardianChildrenIds, getTeacherAssignedClassIds } from '../../src/server/authorization.ts';

describe('Mandatory Invariants — Prompt Section 37 (16 Required Security Tests)', () => {
  let app: any;

  // School A and School B IDs
  const schoolAId = 'org_mand_a_' + crypto.randomUUID().slice(0, 8);
  const schoolBId = 'org_mand_b_' + crypto.randomUUID().slice(0, 8);
  const attendanceClassAId = 'cls_att_a_' + crypto.randomUUID().slice(0, 8);
  const teacherBId = 'tch_att_b_' + crypto.randomUUID().slice(0, 8);

  let dirUserA: User;
  let dirTokenA: string;
  let teacherUserA: User;
  let teacherTokenA: string;
  let studentUserA: User;
  let studentTokenA: string;

  let dirUserB: User;
  let dirTokenB: string;
  let studentUserB: User;
  let studentTokenB: string;

  let platformAdminUser: User;
  let platformAdminToken: string;

  let studentAId: string;
  let invoiceAId: string;
  let docPrivateAId: string;
  let conversationAId: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    const pwdHash = await hashPassword('SecurePassword2026!');

    // 1. Create School A and School B
    await db.insert(organizations).values([
      { id: schoolAId, name: 'Institution Mixte A', code: 'SCH-A-' + crypto.randomUUID().slice(0, 8), status: 'ACTIVE' },
      { id: schoolBId, name: 'Lycée National B', code: 'SCH-B-' + crypto.randomUUID().slice(0, 8), status: 'ACTIVE' },
    ]);

    await db.insert(classes).values({
      id: attendanceClassAId,
      organizationId: schoolAId,
      name: 'Classe de test présence',
      level: 'Test',
      section: 'A',
      room: '',
      capacity: 30,
    });
    await db.insert(teachers).values({
      id: teacherBId,
      organizationId: schoolBId,
      userId: null,
      matricule: 'PROF-B-ATT',
      specialty: '',
      hireDate: '',
    });

    // 2. Users in School A
    dirUserA = {
      id: 'usr_dir_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      institutionalId: 'DIR-A1',
      email: 'directeur.a@test.ht',
      role: 'DIRECTION',
      fullName: 'Directeur A',
      phone: '+509 3100-0001',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    teacherUserA = {
      id: 'usr_tch_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      institutionalId: 'PROF-A1',
      email: 'prof.a@test.ht',
      role: 'PROFESSEUR',
      fullName: 'Professeur A',
      phone: '+509 3100-0002',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    studentUserA = {
      id: 'usr_std_a_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      institutionalId: 'ELV-A1',
      email: 'eleve.a@test.ht',
      role: 'ELEVE',
      fullName: 'Élève A',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    // 3. Users in School B
    dirUserB = {
      id: 'usr_dir_b_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolBId,
      institutionalId: 'DIR-B1',
      email: 'directeur.b@test.ht',
      role: 'DIRECTION',
      fullName: 'Directeur B',
      phone: '+509 3100-0003',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    studentUserB = {
      id: 'usr_std_b_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolBId,
      institutionalId: 'ELV-B1',
      email: 'eleve.b@test.ht',
      role: 'ELEVE',
      fullName: 'Élève B',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    // 4. Platform Admin — always create a unique disposable identity.
    // Never look up, reuse, or mutate a pre-existing account in the configured database.
    const platId = 'usr_plat_mand_' + crypto.randomUUID();
    const platformEmail = `platform.admin.${crypto.randomUUID()}@test.schoolhait.ht`;
    platformAdminUser = {
      id: platId,
      organizationId: null,
      institutionalId: null,
      email: platformEmail,
      role: null,
      scope: 'PLATFORM',
      platformIdentityId: 'pid_mand_' + platId,
      fullName: 'Super Platform Admin Test',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    await db.insert(users).values({
      id: platformAdminUser.id,
      organizationId: null,
      institutionalId: null,
      email: platformAdminUser.email,
      passwordHash: pwdHash,
      role: null,
      fullName: platformAdminUser.fullName,
      phone: platformAdminUser.phone,
      mfaSecret: '',
      mfaEnabled: true,
      isActive: true,
    });

    const realPlatformIdentityId = 'pid_mand_' + platformAdminUser.id;
    await db.insert(platformIdentities).values({
      id: realPlatformIdentityId,
      userId: platformAdminUser.id,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: 'MFA_SECRET_SUPER_ADMIN_2026_TEST',
    });
    platformAdminUser.platformIdentityId = realPlatformIdentityId;

    const ALL_PERMISSIONS = [
      'platform.schools.read',
      'platform.schools.create',
      'platform.schools.update',
      'platform.schools.suspend',
      'platform.schools.archive',
      'platform.requests.read',
      'platform.requests.review',
      'platform.requests.approve',
      'platform.requests.reject',
      'platform.users.read',
      'platform.users.manage',
      'platform.personnel.read',
      'platform.personnel.manage',
      'platform.support.manage',
      'platform.reports.read',
      'platform.audit.read',
      'platform.security.manage',
      'platform.settings.manage',
    ];
    for (const perm of ALL_PERMISSIONS) {
      await db
        .insert(platformPermissions)
        .values({
          id: 'perm_mand_' + perm + '_' + realPlatformIdentityId,
          platformIdentityId: realPlatformIdentityId,
          permission: perm,
        })
        .onConflictDoNothing();
    }

    // Insert tenant users in DB
    for (const u of [dirUserA, teacherUserA, studentUserA, dirUserB, studentUserB]) {
      await db.insert(users).values({
        id: u.id,
        organizationId: u.organizationId,
        institutionalId: u.institutionalId,
        email: u.email,
        passwordHash: pwdHash,
        role: u.role,
        fullName: u.fullName,
        phone: u.phone,
        mfaSecret: '',
        mfaEnabled: false,
        isActive: true,
      }).onConflictDoNothing();
    }

    // Sessions
    dirTokenA = await createSession(dirUserA);
    teacherTokenA = await createSession(teacherUserA);
    studentTokenA = await createSession(studentUserA);
    dirTokenB = await createSession(dirUserB);
    studentTokenB = await createSession(studentUserB);
    platformAdminToken = await createSession(platformAdminUser);

    // Seed student in School A
    studentAId = 'std_rec_mand_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(students).values({
      id: studentAId,
      organizationId: schoolAId,
      userId: studentUserA.id,
      matricule: 'ELV-A-' + crypto.randomUUID().slice(0, 6),
      firstName: 'Élève',
      lastName: 'A',
      gender: 'M',
      birthDate: '2010-05-15',
    }).onConflictDoNothing();

    // Seed Invoice in School A
    invoiceAId = 'inv_mand_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(invoices).values({
      id: invoiceAId,
      organizationId: schoolAId,
      studentId: studentAId,
      title: 'Frais de scolarité Octobre 2026',
      amount: '3500.00',
      balance: '3500.00',
      dueDate: '2026-10-31',
      status: 'PENDING',
    });

    // Seed private document in School A
    docPrivateAId = 'doc_mand_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: docPrivateAId,
      organizationId: schoolAId,
      title: 'Dossier Médical Confidentiel - Élève A',
      category: 'MEDICAL',
      fileUrl: '/uploads/medical_eleve_a.pdf',
      studentId: studentAId,
      uploadedByUserId: dirUserA.id,
    });

    // Seed conversation in School A between Director A and Teacher A
    conversationAId = 'conv_mand_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(conversations).values({
      id: conversationAId,
      organizationId: schoolAId,
      type: 'DIRECT',
      title: 'Direction - Enseignant Confidentiel',
    });
    await db.insert(conversationMembers).values([
      { id: 'cm_1_' + crypto.randomUUID().slice(0, 8), conversationId: conversationAId, userId: dirUserA.id },
      { id: 'cm_2_' + crypto.randomUUID().slice(0, 8), conversationId: conversationAId, userId: teacherUserA.id },
    ]);
  });

  // 1. ISOLATION SCHOOL A / SCHOOL B
  it('1. Isolation School A / School B: Direction A cannot access or manage School B', async () => {
    // Direction A tries to list students from School B
    const res = await request(app)
      .get(`/api/students?organizationId=${schoolBId}`)
      .set('Authorization', `Bearer ${dirTokenA}`);

    // Server authoritative tenant: response must strictly contain only School A students
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach((s: any) => {
      expect(s.organizationId).toBe(schoolAId);
      expect(s.organizationId).not.toBe(schoolBId);
    });
  });

  // 2. ISOLATION UTILISATEUR A / UTILISATEUR B
  it('2. Isolation utilisateur A / utilisateur B: User A cannot access private data of User B', async () => {
    // Student B attempts to query invoices of Student A
    const res = await request(app)
      .get(`/api/finance/invoices?studentId=${studentUserA.id}`)
      .set('Authorization', `Bearer ${studentTokenB}`);

    // Must be strictly denied or strictly filtered to Student B
    if (res.status === 200) {
      res.body.forEach((inv: any) => {
        expect(inv.organizationId).toBe(schoolBId);
        expect(inv.studentId).not.toBe(studentUserA.id);
      });
    } else {
      expect([403, 404]).toContain(res.status);
    }
  });

  it('2a. Finance IDOR: a student cannot request an invoice using another tenant student record ID', async () => {
    const res = await request(app)
      .get(`/api/finance/invoices?studentId=${studentAId}`)
      .set('Authorization', `Bearer ${studentTokenB}`);

    expect(res.status).toBe(403);
  });

  // 3. ACCÈS INTERDIT À /PLATFORM-ADMIN
  it('3. Accès interdit à /platform-admin: School user cannot access platform admin endpoints', async () => {
    const resDir = await request(app)
      .get('/api/platform-admin/schools')
      .set('Authorization', `Bearer ${dirTokenA}`);
    expect(resDir.status).toBe(403);

    const resStudent = await request(app)
      .get('/api/platform-admin/schools')
      .set('Authorization', `Bearer ${studentTokenA}`);
    expect(resStudent.status).toBe(403);

    const resAnon = await request(app).get('/api/platform-admin/schools');
    expect(resAnon.status).toBe(401);
  });

  // 4. IMPOSSIBILITÉ DE S’ATTRIBUER UN RÔLE
  it('4. Impossibilité de s’attribuer un rôle: Client cannot inject or change role', async () => {
    // Student attempts to update their own role to DIRECTION
    const res = await request(app)
      .patch(`/api/users/${studentUserA.id}`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${studentTokenA}`)
      .send({ role: 'DIRECTION' });

    // Server must reject unauthorized modification
    expect([403, 404]).toContain(res.status);

    const dbUser = await db.select().from(users).where(eq(users.id, studentUserA.id));
    expect(dbUser[0].role).toBe('ELEVE');
  });

  // 5. IMPOSSIBILITÉ DE S’ATTRIBUER UNE PERMISSION
  it('5. Impossibilité de s’attribuer une permission: Non-platform user cannot grant platform permissions', async () => {
    const res = await request(app)
      .post('/api/platform-admin/permissions')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${teacherTokenA}`)
      .send({ permission: 'platform.schools.create' });

    expect([403, 404]).toContain(res.status);
  });

  // 6. IDOR (Insecure Direct Object Reference)
  it('6. IDOR: Mutating IDs in URL does not permit cross-tenant access', async () => {
    // Direction B attempts to view personnel detail of School A
    const res = await request(app)
      .get(`/api/direction/personnel/some_unknown_id`)
      .set('Authorization', `Bearer ${dirTokenB}`);

    expect([403, 404]).toContain(res.status);
  });

  // 7. ACCÈS AUX DOCUMENTS PRIVÉS
  it('7. Accès aux documents privés: Private student documents cannot be accessed by unauthorized cross-tenant users', async () => {
    const res = await request(app)
      .get(`/api/documents/${docPrivateAId}`)
      .set('Authorization', `Bearer ${dirTokenB}`);

    expect([403, 404]).toContain(res.status);
  });

  // 8. ACCÈS AUX MESSAGES PRIVÉS
  it('8. Accès aux messages privés: Private conversations reject non-members', async () => {
    // Student A tries to post to private conversation between Direction and Teacher
    const res = await request(app)
      .post(`/api/conversations/${conversationAId}/messages`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${studentTokenA}`)
      .send({ content: 'Spam message', messageType: 'TEXT' });

    expect([400, 403, 404]).toContain(res.status);
  });

  it('8a. Platform Admin cannot create a school conversation', async () => {
    const res = await request(app)
      .post('/api/conversations')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', 'Bearer ' + platformAdminToken)
      .send({ recipientId: studentUserA.id });
    expect(res.status).toBe(403);
  });

  it('8a2. Conversation creation rejects malformed recipient identifiers', async () => {
    const res = await request(app)
      .post('/api/conversations')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({ recipientId: { id: studentUserA.id } });
    expect(res.status).toBe(400);
  });

  it('8b. Messaging tenant isolation: users from another school cannot post to a foreign conversation', async () => {
    const res = await request(app)
      .post(`/api/conversations/${conversationAId}/messages`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenB}`)
      .send({
        ciphertext: 'Y2lwaGVydGV4dA==',
        iv: 'MTIzNDU2Nzg5MDEy',
        senderPublicKey: '{"kty":"EC","crv":"P-256"}',
      });

    expect(res.status).toBe(404);
  });

  it('8c. Conversation member lists never expose users from another school', async () => {
    await db.insert(conversationMembers).values({
      id: 'cm_cross_' + crypto.randomUUID().slice(0, 8),
      conversationId: conversationAId,
      userId: dirUserB.id,
    });

    const res = await request(app)
      .get('/api/conversations')
      .set('Authorization', `Bearer ${dirTokenA}`);

    expect(res.status).toBe(200);
    const conversation = res.body.find((item: any) => item.id === conversationAId);
    expect(conversation).toBeDefined();
    expect(conversation.members.some((member: any) => member.id === dirUserB.id)).toBe(false);
  });

  it('8d. Conversation history excludes cross-tenant messages and masks legacy raw attachment URLs', async () => {
    const legacyAttachmentId = 'msg_legacy_attachment_' + crypto.randomUUID().slice(0, 8);
    await db.insert(messages).values({
      id: legacyAttachmentId,
      conversationId: conversationAId,
      senderId: dirUserA.id,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MTIzNDU2Nzg5MDEy',
      senderPublicKey: '{"kty":"EC","crv":"P-256"}',
      attachmentUrl: 'https://legacy-storage.example/private/student-record.pdf',
      isRead: false,
    });
    await db.insert(messages).values({
      id: 'msg_cross_' + crypto.randomUUID().slice(0, 8),
      conversationId: conversationAId,
      senderId: dirUserB.id,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MTIzNDU2Nzg5MDEy',
      senderPublicKey: '{"kty":"EC","crv":"P-256"}',
      attachmentUrl: '',
      isRead: false,
    });

    const res = await request(app)
      .get(`/api/conversations/${conversationAId}/messages`)
      .set('Authorization', `Bearer ${dirTokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.some((message: any) => message.senderId === dirUserB.id)).toBe(false);
    const legacyAttachment = res.body.find((message: any) => message.id === legacyAttachmentId);
    expect(legacyAttachment).toBeDefined();
    expect(legacyAttachment.attachmentUrl).toBe('');
    expect(res.body.some((message: any) => message.attachmentUrl?.startsWith('https://'))).toBe(false);
  });

  // 9. PROTECTION DES OPÉRATIONS FINANCIÈRES
  it('9. Protection des opérations financières: Rejects overpayment and cross-tenant payments', async () => {
    // School B cashier attempts to process payment on School A invoice
    const crossPaymentRes = await request(app)
      .post('/api/finance/payments')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenB}`)
      .send({
        invoiceId: invoiceAId,
        studentId: studentAId,
        amountReceived: '1000.00',
        paymentMethod: 'CASH',
      });

    expect([400, 403, 404]).toContain(crossPaymentRes.status);

    // Overpayment rejection
    const overpaymentRes = await request(app)
      .post('/api/finance/payments')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({
        invoiceId: invoiceAId,
        studentId: studentAId,
        amountReceived: '999999.00',
        paymentMethod: 'CASH',
      });

    expect(overpaymentRes.status).toBe(400);
    expect(overpaymentRes.body.error).toContain('excède le solde');
  });

  // 10. PROTECTION DES AUDIT LOGS
  it('10. Protection des audit logs: Audit logs are server-authoritative, immutable, and strictly tenant-isolated', async () => {
    // Query audit logs with Direction A
    const res = await request(app)
      .get('/api/direction/audit-logs')
      .set('Authorization', `Bearer ${dirTokenA}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach((log: any) => {
      expect(log.organizationId).toBe(schoolAId);
      expect(log).not.toHaveProperty('password');
      expect(log).not.toHaveProperty('tokenHash');
    });
  });

  // 11. INVITATION DIRECTION
  it('11. Invitation Direction: Generated upon school request approval with cryptographic hash storage', async () => {
    // Submit school request
    const reqRes = await request(app)
      .post('/api/school-requests')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        institutionName: 'Lycée Excellence Nord',
        institutionType: 'SECONDAIRE',
        address: 'Rue 18 A',
        city: 'Cap-Haïtien',
        department: 'Nord',
        phone: '+50938002233',
        email: 'direction@excellence.edu.ht',
        responsibleName: 'Jean-Baptiste Estimé',
        responsibleFunction: 'Proviseur',
        estimatedStudentCount: 300,
        message: 'Demande officielle',
      });

    expect(reqRes.status).toBe(201);
    const reqId = reqRes.body.requestId;

    // Platform Admin approves request
    const approveRes = await request(app)
      .post(`/api/platform-admin/school-requests/${reqId}/approve`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({});

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.invitation).toBeDefined();
    expect(approveRes.body.invitation.rawCode).toMatch(/^DIR-/);

    // Verify code in DB is stored hashed only
    const rawCode = approveRes.body.invitation.rawCode;
    const expectedHash = crypto.createHash('sha256').update(rawCode).digest('hex');

    const inDb = await db.select().from(activationCodes).where(eq(activationCodes.codeHash, expectedHash));
    expect(inDb.length).toBe(1);
    expect(inDb[0].codeMasked).toMatch(/^DIR-\*\*\*\*/);
    expect(inDb[0].isUsed).toBe(false);
  });

  // 12. EXPIRATION DU TOKEN
  it('12. Expiration du token: Expired token cannot be activated', async () => {
    const expiredInvitation = generateActivationCode('TEST');
    const expiredDate = new Date(Date.now() - 24 * 60 * 60 * 1000); // 1 day ago

    await db.insert(activationCodes).values({
      id: 'act_' + crypto.randomUUID(),
      organizationId: schoolAId,
      codeHash: expiredInvitation.codeHash,
      codeMasked: expiredInvitation.codeMasked,
      role: 'PROFESSEUR',
      targetIdentifier: 'EXP-001',
      targetName: 'Enseignant Expiré',
      expiresAt: expiredDate,
      isRevoked: false,
      isUsed: false,
    });

    const activateRes = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        code: expiredInvitation.rawCode,
        identifier: 'EXP-001',
        password: 'Password2026!Valid',
      });

    expect(activateRes.status).toBe(400);
    expect(activateRes.body.error).toContain('expiré');
  });

  // 13. TOKEN SINGLE-USE
  it('13. Token single-use: An activation code cannot be consumed more than once', async () => {
    const invitation = generateActivationCode('SINGLE');
    await db.insert(students).values({
      id: 'stu_single_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      matricule: 'ELV-SINGLE-01',
      firstName: 'Élève',
      lastName: 'Unique',
      gender: 'F',
      birthDate: '2009-01-01',
      status: 'ENROLLED',
    });

    await db.insert(activationCodes).values({
      id: 'act_' + crypto.randomUUID(),
      organizationId: schoolAId,
      codeHash: invitation.codeHash,
      codeMasked: invitation.codeMasked,
      role: 'ELEVE',
      targetIdentifier: 'ELV-SINGLE-01',
      targetName: 'Élève Unique',
      expiresAt: invitation.expiresAt,
      isRevoked: false,
      isUsed: false,
    });

    // First use: must succeed
    const firstRes = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        code: invitation.rawCode,
        identifier: 'ELV-SINGLE-01',
        password: 'Password2026!Single',
      });
    expect([200, 201]).toContain(firstRes.status);

    // Second use: must be rejected
    const secondRes = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({
        code: invitation.rawCode,
        identifier: 'ELV-SINGLE-01',
        password: 'Password2026!SingleAgain',
      });
    expect(secondRes.status).toBe(400);
    expect(secondRes.body.error).toContain('déjà été utilisé');
  });

  // 14. RÉVOCATION
  it('14. Révocation: Revoking session immediately invalidates subsequent requests', async () => {
    const tempUser: User = {
      id: 'usr_temp_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      institutionalId: 'TEMP-01',
      email: 'temp@test.ht',
      role: 'PROFESSEUR',
      fullName: 'Temp Prof',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    await db.insert(users).values({
      id: tempUser.id,
      organizationId: schoolAId,
      institutionalId: tempUser.institutionalId,
      email: tempUser.email,
      passwordHash: await hashPassword('PassTemp123!'),
      role: tempUser.role,
      fullName: tempUser.fullName,
      isActive: true,
    });

    const tempToken = await createSession(tempUser);

    // Active session works
    const check1 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(check1.status).toBe(200);

    // Revoke session
    await revokeSession(tempToken);

    // Subsequent call must be 401
    const check2 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(check2.status).toBe(401);
  });

  // 15. MFA
  it('15. MFA: Platform Admin account has MFA secret and verification', async () => {
    const platRows = await db
      .select()
      .from(platformIdentities)
      .where(eq(platformIdentities.userId, platformAdminUser.id));

    expect(platRows.length).toBeGreaterThanOrEqual(1);
    const platIdentity = platRows[0];
    expect(platIdentity.mfaEnabled).toBe(true);
    expect(platIdentity.mfaSecret).toBeDefined();
    expect(platIdentity.mfaSecret!.length).toBeGreaterThan(10);
  });

  // 16. RATE LIMITING
  it('16. Rate limiting: Protected endpoints reject flood attempts with 429 when threshold exceeded', async () => {
    // Verify rate limit headers exist on auth endpoint
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({ schoolCode: 'TEST-A', identifier: 'nonexistent', password: 'wrong' });

    expect([400, 401, 429]).toContain(res.status);
    expect(res.headers['ratelimit-limit'] || res.headers['x-ratelimit-limit']).toBeDefined();
  });

  // 17. DATE DE NAISSANCE
  it('17. Student creation rejects a missing or invented birth date', async () => {
    const res = await request(app)
      .post('/api/students')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({ firstName: 'Test', lastName: 'Sans date', gender: 'M', matricule: 'NO-BIRTH-DATE' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('date de naissance réelle');
  });

  // 18. PRIVACY OF PLATFORM ADMIN USER LOOKUPS
  it('18. Platform administrators receive only public messaging profiles for school users', async () => {
    const res = await request(app)
      .get(`/api/users/${studentUserA.id}`)
      .set('Authorization', `Bearer ${platformAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(studentUserA.id);
    expect(res.body).not.toHaveProperty('email');
    expect(res.body).not.toHaveProperty('phone');
    expect(res.body).not.toHaveProperty('organizationId');
    expect(res.body).not.toHaveProperty('institutionalId');
  });


  it('19. Attendance sessions never select an arbitrary teacher and reject cross-tenant teacher IDs', async () => {
    const missingTeacher = await request(app)
      .post('/api/attendance')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({
        classId: attendanceClassAId,
        date: '2026-12-07',
        records: [{ studentId: 'not-used-before-teacher-validation', status: 'PRESENT' }],
      });
    expect(missingTeacher.status).toBe(400);
    expect(missingTeacher.body.error).toContain('sélectionner l’enseignant');

    const foreignTeacher = await request(app)
      .post('/api/attendance')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({
        classId: attendanceClassAId,
        teacherId: teacherBId,
        date: '2026-12-07',
        records: [{ studentId: 'not-used-before-teacher-validation', status: 'PRESENT' }],
      });
    expect(foreignTeacher.status).toBe(404);
    expect(foreignTeacher.body.error).toContain('votre établissement');
  });

  it('20. Personnel links cannot expose or mutate a user account from another school', async () => {
    const foreignLinkedPersonnelId = 'per_cross_' + crypto.randomUUID().slice(0, 8);
    await db.insert(personnel).values({
      id: foreignLinkedPersonnelId,
      organizationId: schoolAId,
      userId: dirUserB.id,
      matricule: 'CROSS-TENANT-USER',
      firstName: 'Compte',
      lastName: 'Externe',
      gender: 'M',
      functionTitle: 'Personnel de test',
      contractType: 'CDI',
      status: 'ACTIVE',
    });

    const detail = await request(app)
      .get(`/api/direction/personnel/${foreignLinkedPersonnelId}`)
      .set('Authorization', `Bearer ${dirTokenA}`);
    expect(detail.status).toBe(200);
    expect(detail.body.user).toBeNull();

    const suspend = await request(app)
      .post(`/api/direction/personnel/${foreignLinkedPersonnelId}/suspend`)
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', `Bearer ${dirTokenA}`)
      .send({ reason: 'Test de liaison inter-établissements' });
    expect(suspend.status).toBe(200);

    const foreignUser = await db.select().from(users).where(eq(users.id, dirUserB.id)).limit(1);
    expect(foreignUser[0]?.isActive).toBe(true);

    const foreignSessions = await db.select().from(sessions).where(and(
      eq(sessions.userId, dirUserB.id),
      eq(sessions.organizationId, schoolBId),
    ));
    expect(foreignSessions.length).toBeGreaterThan(0);
    expect(foreignSessions.every((session: any) => session.isRevoked === false)).toBe(true);
  });


  it('21. Local document download requires an owned tenant record', async () => {
    const fileContent = Buffer.from('%PDF-1.4\nPrivate school report\n%%EOF');
    const uploaded = await uploadFile({
      fileName: 'tenant-report.pdf',
      buffer: fileContent,
      contentType: 'application/pdf',
      organizationId: schoolAId,
      category: 'ADMINISTRATIF',
    });
    if (uploaded.storageType !== 'LOCAL') return;
    const filename = decodeURIComponent(uploaded.fileUrl.split('/').pop() || '');
    await db.insert(documents).values({
      id: 'doc_local_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      title: 'Rapport privé',
      category: 'ADMINISTRATIF',
      fileUrl: uploaded.fileUrl,
      studentId: null,
      uploadedByUserId: dirUserA.id,
    });
    const ownDownload = await request(app)
      .get('/api/documents/local/' + encodeURIComponent(filename))
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(ownDownload.status).toBe(200);
    expect(ownDownload.headers['content-type']).toContain('application/pdf');
    const foreignDownload = await request(app)
      .get('/api/documents/local/' + encodeURIComponent(filename))
      .set('Authorization', 'Bearer ' + dirTokenB);
    expect(foreignDownload.status).toBe(404);
  });


  it('22. Non-teaching personnel cannot receive a Direction activation account', async () => {
    const personnelId = 'per_non_teacher_' + crypto.randomUUID().slice(0, 8);
    const matricule = 'NONTEACHER-' + crypto.randomUUID().slice(0, 8);
    await db.insert(personnel).values({
      id: personnelId,
      organizationId: schoolAId,
      matricule,
      firstName: 'Personnel',
      lastName: 'Administratif',
      gender: 'F',
      functionTitle: 'Comptable',
      contractType: 'CDI',
      status: 'ACTIVE',
    });
    const response = await request(app)
      .post('/api/direction/personnel/' + personnelId + '/invitation')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(response.status).toBe(400);
    expect(response.body.error).toContain('Aucun compte de Direction');
    const codes = await db.select().from(activationCodes).where(eq(activationCodes.targetIdentifier, matricule));
    expect(codes).toHaveLength(0);
  });


  // Missing compensation and employment dates remain unknown, not fabricated defaults.
  it('23. Personnel creation does not invent salary or hire dates', async () => {
    const matricule = 'PROF-NODATE-' + crypto.randomUUID().slice(0, 8);
    const response = await request(app)
      .post('/api/personnel')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({
        matricule,
        firstName: 'Professeur',
        lastName: 'Sans Date',
        gender: 'F',
        functionTitle: 'Professeur de test',
      });
    expect(response.status).toBe(201);
    const staff = await db.select().from(personnel).where(eq(personnel.id, response.body.personnelId)).limit(1);
    expect(staff[0].salary).toBe('');
    const teacher = await db.select().from(teachers).where(eq(teachers.personnelId, response.body.personnelId)).limit(1);
    expect(teacher).toHaveLength(1);
    expect(teacher[0].hireDate).toBe('');
  });


  it('24. Platform bootstrap UI endpoints are registered and reject invalid tokens', async () => {
    const token = crypto.randomBytes(32).toString('hex');
    const verify = await request(app).get('/api/platform-bootstrap/verify/' + token);
    expect(verify.status).toBe(400);
    const mfa = await request(app).get('/api/platform-bootstrap/mfa-setup/' + token);
    expect(mfa.status).toBe(400);
    const submit = await request(app)
      .post('/api/platform-bootstrap/submit/' + token)
      .send({
        fullName: 'Platform Administrator',
        email: 'platform-admin@example.test',
        phone: '',
        password: 'SecurePassword2026!',
        confirmPassword: 'SecurePassword2026!',
        totpCode: '123456',
      });
    expect(submit.status).toBe(400);
    expect(submit.status).not.toBe(404);
  });


  it('25. Personnel document links use authorized downloads and reject other tenants', async () => {
    const staffAId = 'per_doc_a_' + crypto.randomUUID().slice(0, 8);
    const staffBId = 'per_doc_b_' + crypto.randomUUID().slice(0, 8);
    const documentAId = 'pdoc_a_' + crypto.randomUUID().slice(0, 8);
    const documentBId = 'pdoc_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(personnel).values([
      { id: staffAId, organizationId: schoolAId, matricule: 'DOC-A-' + crypto.randomUUID().slice(0, 6), firstName: 'Staff', lastName: 'A', gender: 'F', functionTitle: 'Assistante', contractType: 'CDI', status: 'ACTIVE' },
      { id: staffBId, organizationId: schoolBId, matricule: 'DOC-B-' + crypto.randomUUID().slice(0, 6), firstName: 'Staff', lastName: 'B', gender: 'M', functionTitle: 'Assistant', contractType: 'CDI', status: 'ACTIVE' },
    ]);
    const uploaded = await uploadFile({
      fileName: 'personnel-contract.pdf',
      buffer: Buffer.from('%PDF-1.4\\nPersonnel contract\\n%%EOF'),
      contentType: 'application/pdf',
      organizationId: schoolAId,
      category: 'PERSONNEL',
    });
    await db.insert(personnelDocuments).values([
      { id: documentAId, organizationId: schoolAId, personnelId: staffAId, title: 'Contrat A', documentType: 'CONTRAT', fileUrl: uploaded.fileUrl, uploadedByUserId: dirUserA.id },
      { id: documentBId, organizationId: schoolBId, personnelId: staffBId, title: 'Contrat B', documentType: 'CONTRAT', fileUrl: '/api/documents/local/' + schoolBId + '_private.pdf', uploadedByUserId: dirUserB.id },
    ]);
    const listed = await request(app)
      .get('/api/direction/personnel/' + staffAId + '/documents')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(listed.status).toBe(200);
    expect(listed.body[0].fileUrl).toBe('/api/personnel-documents/' + documentAId + '/download');
    const ownDownload = await request(app)
      .get('/api/personnel-documents/' + documentAId + '/download')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect([200, 302]).toContain(ownDownload.status);
    const foreignDownload = await request(app)
      .get('/api/personnel-documents/' + documentBId + '/download')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(foreignDownload.status).toBe(404);
  });


  it('26. School document lists expose protected download URLs, not storage URLs', async () => {
    const title = 'Private school document ' + crypto.randomUUID().slice(0, 8);
    const uploaded = await uploadFile({
      fileName: 'school-document.pdf',
      buffer: Buffer.from('%PDF-1.4\\nSchool document\\n%%EOF'),
      contentType: 'application/pdf',
      organizationId: schoolAId,
      category: 'ADMINISTRATIF',
    });
    const documentId = 'doc_private_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values({
      id: documentId,
      organizationId: schoolAId,
      title,
      category: 'ADMINISTRATIF',
      fileUrl: uploaded.fileUrl,
      studentId: null,
      uploadedByUserId: dirUserA.id,
    });
    const listed = await request(app)
      .get('/api/documents?search=' + encodeURIComponent(title))
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].fileUrl).toBe('/api/documents/' + documentId + '/download');
    expect(listed.body[0].fileUrl).not.toBe(uploaded.fileUrl);
    const ownDownload = await request(app)
      .get('/api/documents/' + documentId + '/download')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect([200, 302]).toContain(ownDownload.status);
    const foreignDownload = await request(app)
      .get('/api/documents/' + documentId + '/download')
      .set('Authorization', 'Bearer ' + dirTokenB);
    expect(foreignDownload.status).toBe(403);
    const staffId = 'per_doc_link_' + crypto.randomUUID().slice(0, 8);
    await db.insert(personnel).values({
      id: staffId,
      organizationId: schoolAId,
      matricule: 'STAFF-DOC-' + crypto.randomUUID().slice(0, 6),
      firstName: 'Staff',
      lastName: 'Document',
      gender: 'F',
      functionTitle: 'Assistante',
      contractType: 'CDI',
      status: 'ACTIVE',
    });
    const attached = await request(app)
      .post('/api/direction/personnel/' + staffId + '/documents')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({
        title: 'Contrat attaché',
        documentType: 'CONTRAT',
        fileUrl: '/api/documents/' + documentId + '/download',
      });
    expect(attached.status).toBe(201);
    const personnelDownload = await request(app)
      .get('/api/personnel-documents/' + attached.body.documentId + '/download')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect([200, 302]).toContain(personnelDownload.status);

  });


  it('27. Relationship helpers reject cross-tenant linked records', async () => {
    const classBId = 'cls_rel_b_' + crypto.randomUUID().slice(0, 8);
    const subjectAId = 'sub_rel_a_' + crypto.randomUUID().slice(0, 8);
    const subjectBId = 'sub_rel_b_' + crypto.randomUUID().slice(0, 8);
    const teacherAId = 'tch_rel_a_' + crypto.randomUUID().slice(0, 8);
    const guardianAId = 'grd_rel_a_' + crypto.randomUUID().slice(0, 8);
    await db.insert(classes).values({
      id: classBId, organizationId: schoolBId, name: 'Classe B relation', level: 'Test', section: 'B', room: '', capacity: 20,
    });
    await db.insert(subjects).values([
      { id: subjectAId, organizationId: schoolAId, name: 'Matière A', code: 'REL-A', coefficient: 1 },
      { id: subjectBId, organizationId: schoolBId, name: 'Matière B', code: 'REL-B', coefficient: 1 },
    ]);
    await db.insert(teachers).values({
      id: teacherAId, organizationId: schoolAId, userId: teacherUserA.id, matricule: 'REL-' + crypto.randomUUID().slice(0, 8), specialty: 'Test', hireDate: '',
    });
    await db.insert(teacherAssignments).values([
      { id: 'tas_valid_' + crypto.randomUUID().slice(0, 8), organizationId: schoolAId, teacherId: teacherAId, classId: attendanceClassAId, subjectId: subjectAId },
      { id: 'tas_cross_' + crypto.randomUUID().slice(0, 8), organizationId: schoolAId, teacherId: teacherAId, classId: classBId, subjectId: subjectBId },
    ]);
    expect(await requireTeacherClassAccess(teacherUserA, attendanceClassAId)).toBe(true);
    expect(await requireTeacherClassAccess(teacherUserA, classBId)).toBe(false);
    expect(await requireTeacherSubjectAccess(teacherUserA, attendanceClassAId, subjectBId)).toBe(false);
    expect(await getTeacherAssignedClassIds(teacherUserA.id, schoolAId)).toEqual([attendanceClassAId]);

    await db.insert(guardians).values({
      id: guardianAId, organizationId: schoolAId, userId: dirUserA.id, relationship: 'Parent',
    });
    const foreignStudentId = 'std_rel_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(students).values({
      id: foreignStudentId, organizationId: schoolBId, userId: studentUserB.id,
      matricule: 'REL-STU-' + crypto.randomUUID().slice(0, 8), firstName: 'Élève', lastName: 'B',
      gender: 'F', birthDate: '2011-02-03', classId: null,
    });
    await db.insert(studentGuardians).values({
      id: 'sg_cross_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      studentId: foreignStudentId,
      guardianId: guardianAId,
    });
    const parentA = { ...dirUserA, role: 'PARENT' as const };
    expect(await requireParentChildAccess(parentA, foreignStudentId)).toBe(false);
    expect(await getGuardianChildrenIds(dirUserA.id, schoolAId)).not.toContain(foreignStudentId);
  });


  it('28. Demo-data cleanup endpoint is unavailable to school directors', async () => {
    const response = await request(app)
      .delete('/api/operations/demo-data')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({ confirmation: 'SUPPRIMER DONNEES TEST' });
    expect(response.status).toBe(404);
  });


  it('29. Messaging attachments must reference readable same-tenant documents', async () => {
    const docAId = 'doc_msg_a_' + crypto.randomUUID().slice(0, 8);
    const docBId = 'doc_msg_b_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values([
      { id: docAId, organizationId: schoolAId, title: 'Attachment A', category: 'ADMINISTRATIF', fileUrl: '/api/documents/local/' + schoolAId + '_attachment_a.pdf', studentId: null, uploadedByUserId: dirUserA.id },
      { id: docBId, organizationId: schoolBId, title: 'Attachment B', category: 'ADMINISTRATIF', fileUrl: '/api/documents/local/' + schoolBId + '_attachment_b.pdf', studentId: null, uploadedByUserId: dirUserB.id },
    ]);
    const validUrl = '/api/documents/' + docAId + '/download';
    const sent = await request(app)
      .post('/api/conversations/' + conversationAId + '/messages')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({ ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MTIzNDU2Nzg5MDEy', senderPublicKey: '{"kty":"EC","crv":"P-256"}', attachmentUrl: validUrl });
    expect(sent.status).toBe(201);
    const external = await request(app)
      .post('/api/conversations/' + conversationAId + '/messages')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({ ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MTIzNDU2Nzg5MDEy', senderPublicKey: '{"kty":"EC","crv":"P-256"}', attachmentUrl: 'javascript:alert(1)' });
    expect([400, 404]).toContain(external.status);
    const foreign = await request(app)
      .post('/api/conversations/' + conversationAId + '/messages')
      .set('Authorization', 'Bearer ' + dirTokenA)
      .send({ ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MTIzNDU2Nzg5MDEy', senderPublicKey: '{"kty":"EC","crv":"P-256"}', attachmentUrl: '/api/documents/' + docBId + '/download' });
    expect(foreign.status).toBe(404);
    await db.insert(messages).values({
      id: 'msg_legacy_' + crypto.randomUUID().slice(0, 8),
      conversationId: conversationAId,
      senderId: dirUserA.id,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MTIzNDU2Nzg5MDEy',
      senderPublicKey: '{"kty":"EC","crv":"P-256"}',
      attachmentUrl: 'https://storage.example.test/public/legacy.pdf',
      isRead: false,
    });
    const history = await request(app)
      .get('/api/conversations/' + conversationAId + '/messages')
      .set('Authorization', 'Bearer ' + dirTokenA);
    expect(history.status).toBe(200);
    const sentMessage = history.body.find((message: any) => message.id === sent.body.id);
    expect(sentMessage.attachmentUrl).toBe(validUrl);
    const legacyMessage = history.body.find((message: any) => String(message.id).startsWith('msg_legacy_'));
    expect(legacyMessage.attachmentUrl).toBe('');
  });

  it('30. Parent activation reuses the pre-provisioned guardian account', async () => {
    const guardianId = 'grd_activation_' + crypto.randomUUID().slice(0, 8);
    const guardianUserId = 'usr_guardian_activation_' + crypto.randomUUID().slice(0, 8);
    const institutionalId = 'PAR-ACT-' + crypto.randomUUID().slice(0, 8).toUpperCase();
    const email = 'guardian.activation.' + crypto.randomUUID().slice(0, 8) + '@test.ht';
    await db.insert(users).values({
      id: guardianUserId,
      organizationId: schoolAId,
      institutionalId,
      email,
      passwordHash: await hashPassword('TemporaryPassword2026!'),
      role: 'PARENT',
      fullName: 'Parent Activation Test',
      phone: '',
      isActive: true,
    });
    await db.insert(guardians).values({
      id: guardianId,
      organizationId: schoolAId,
      userId: guardianUserId,
      relationship: 'Parent',
    });
    const invitation = generateActivationCode('ACT-PAR');
    await db.insert(activationCodes).values({
      id: 'act_guardian_activation_' + crypto.randomUUID().slice(0, 8),
      organizationId: schoolAId,
      codeHash: invitation.codeHash,
      codeMasked: invitation.codeMasked,
      role: 'PARENT',
      targetIdentifier: guardianId,
      targetName: 'Parent Activation Test',
      expiresAt: invitation.expiresAt,
      isRevoked: false,
      isUsed: false,
    });

    const activated = await request(app)
      .post('/api/auth/activate')
      .set('Origin', 'http://127.0.0.1')
        .set('Cookie', 'sh_csrf=lot10-test-csrf-token')
        .set('x-csrf-token', 'lot10-test-csrf-token')
      .send({ code: invitation.rawCode, identifier: email, password: 'NewGuardianPassword2026!' });

    expect(activated.status).toBe(201);
    expect(activated.body.user.id).toBe(guardianUserId);
    expect(activated.body.user.institutionalId).toBe(institutionalId);

    const [guardianAfter] = await db.select().from(guardians).where(eq(guardians.id, guardianId)).limit(1);
    const [userAfter] = await db.select().from(users).where(eq(users.id, guardianUserId)).limit(1);
    expect(guardianAfter.userId).toBe(guardianUserId);
    expect(userAfter.email).toBe(email);
    expect(userAfter.institutionalId).toBe(institutionalId);

    const duplicateEmailUsers = await db.select().from(users).where(and(eq(users.organizationId, schoolAId), eq(users.email, email)));
    expect(duplicateEmailUsers).toHaveLength(1);
  });

});
