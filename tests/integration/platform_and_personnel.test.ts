import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, platformIdentities, platformPermissions, schoolRequests, personnel, personnelPermissions, personnelPermissionRequests, activationCodes, documents, students, teachers, guardians } from '../../src/db/schema.ts';
import { hashPassword, createSession, createReauthToken } from '../../src/server/auth.ts';
import { and, eq } from 'drizzle-orm';
import crypto from 'crypto';

describe('Platform Admin & Personnel Module Full-Lifecycle Tests', () => {
  let app: any;
  let platformAdminUser: any;
  let platformAdminSessionToken: string;
  let directionUser: any;
  let directionSessionToken: string;
  let directionPersonnelId: string;
  let createdSchoolRequestId: string;
  let generatedDirectionCode: string;
  let approvedOrgId: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // 1. Provision test Platform Admin (Global Platform Identity with organizationId: null)
    const pwdHash = await hashPassword('AdminPass2026!Strong');
    const existingPlat = await db.select().from(users).where(eq(users.email, 'platform.admin@test.schoolhait.ht')).limit(1);
    
    if (existingPlat.length > 0) {
      platformAdminUser = {
        ...existingPlat[0],
        organizationId: null,
        institutionalId: null,
        passwordHash: pwdHash,
        role: null,
        scope: 'PLATFORM',
        platformIdentityId: 'pid_test_01',
        isActive: true,
      };
      await db.update(users).set({
        organizationId: null,
        institutionalId: null,
        role: null,
        passwordHash: pwdHash,
        isActive: true,
      }).where(eq(users.id, platformAdminUser.id));
    } else {
      platformAdminUser = {
        id: 'usr_plat_test_01',
        organizationId: null,
        institutionalId: null,
        email: 'platform.admin@test.schoolhait.ht',
        passwordHash: pwdHash,
        role: null,
        scope: 'PLATFORM',
        platformIdentityId: 'pid_test_01',
        fullName: 'Super Administrateur Plateforme',
        phone: '+50930000000',
        avatarUrl: '',
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      await db
        .insert(users)
        .values({
          id: platformAdminUser.id,
          organizationId: null,
          institutionalId: null,
          email: platformAdminUser.email,
          passwordHash: platformAdminUser.passwordHash,
          role: null,
          fullName: platformAdminUser.fullName,
          phone: platformAdminUser.phone,
          isActive: true,
        })
        .onConflictDoNothing();
    }

    const platIdentityDb = await db
      .select()
      .from(platformIdentities)
      .where(eq(platformIdentities.userId, platformAdminUser.id))
      .limit(1);

    let realPlatformIdentityId = 'pid_test_01';
    if (platIdentityDb.length > 0) {
      realPlatformIdentityId = platIdentityDb[0].id;
      await db
        .update(platformIdentities)
        .set({ status: 'ACTIVE', mfaEnabled: true, mfaSecret: 'TEST_MFA_SECRET_BASE32' })
        .where(eq(platformIdentities.id, realPlatformIdentityId));
    } else {
      await db
        .insert(platformIdentities)
        .values({
          id: realPlatformIdentityId,
          userId: platformAdminUser.id,
          status: 'ACTIVE',
          mfaEnabled: true,
          mfaSecret: 'TEST_MFA_SECRET_BASE32',
        })
        .onConflictDoNothing();
    }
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
          id: 'perm_test_' + perm + '_' + realPlatformIdentityId,
          platformIdentityId: realPlatformIdentityId,
          permission: perm,
        })
        .onConflictDoNothing();
    }

    platformAdminSessionToken = await createSession(platformAdminUser);

    // Seed dummy direction user for permission rejection test
    await db
      .insert(organizations)
      .values({
        id: 'org_test_1',
        name: 'School Test 1',
        code: 'TEST1',
        status: 'ACTIVE',
        currency: 'HTG',
      })
      .onConflictDoNothing();

    await db
      .insert(users)
      .values({
        id: 'usr_dummy_dir',
        organizationId: 'org_test_1',
        institutionalId: 'DIR-999',
        email: 'dir.dummy@test.ht',
        passwordHash: pwdHash,
        role: 'DIRECTION',
        fullName: 'Directeur Lambda',
        phone: '',
        isActive: true,
      })
      .onConflictDoNothing();
  });

  it('1. Public user can submit a school request without creating an establishment', async () => {
    const res = await request(app)
      .post('/api/school-requests')
      .send({
        institutionName: 'Institution Mixte Sainte-Rose',
        institutionType: 'SECONDAIRE',
        address: '14, Rue Capois',
        city: 'Port-au-Prince',
        department: 'Ouest',
        phone: '+50937001122',
        email: 'direction@sainterose.edu.ht',
        responsibleName: 'Rose-Marie Pierre',
        responsibleFunction: 'Directrice Générale',
        estimatedStudentCount: 450,
        message: 'Demande officielle d’intégration au système SCHOOL HAÏT.',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.requestId).toBeDefined();
    createdSchoolRequestId = res.body.requestId;

    // Verify in DB that request exists with PENDING status
    const reqDb = await db.select().from(schoolRequests).where(eq(schoolRequests.id, createdSchoolRequestId));
    expect(reqDb.length).toBe(1);
    expect(reqDb[0].status).toBe('PENDING');
    expect(reqDb[0].approvedOrganizationId).toBeNull();
  });

  it('2. Platform Admin endpoints strictly reject unauthenticated or non-admin requests', async () => {
    // Unauthenticated
    const unauthRes = await request(app).get('/api/platform-admin/schools');
    expect(unauthRes.status).toBe(401);

    // Forbidden for school direction
    const dummyUser = {
      id: 'usr_dummy_dir',
      organizationId: 'org_test_1',
      institutionalId: 'DIR-999',
      email: 'dir.dummy@test.ht',
      role: 'DIRECTION' as const,
      fullName: 'Directeur Lambda',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const dummyToken = await createSession(dummyUser);

    const forbiddenRes = await request(app)
      .get('/api/platform-admin/schools')
      .set('Authorization', `Bearer ${dummyToken}`);

    expect(forbiddenRes.status).toBe(403);
  });

  it('3. Platform Admin can list school requests and view platform stats', async () => {
    const statsRes = await request(app)
      .get('/api/platform-admin/stats')
      .set('Authorization', `Bearer ${platformAdminSessionToken}`);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body).toHaveProperty('totalSchools');
    expect(statsRes.body).toHaveProperty('pendingRequests');
    expect(statsRes.body.pendingRequests).toBeGreaterThanOrEqual(1);

    const listRes = await request(app)
      .get('/api/platform-admin/school-requests')
      .set('Authorization', `Bearer ${platformAdminSessionToken}`);

    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    const found = listRes.body.find((r: any) => r.id === createdSchoolRequestId);
    expect(found).toBeDefined();
  });

  it('4. Platform Admin atomically approves a school request, provisioning the establishment and single-use Direction invitation', async () => {
    const approveRes = await request(app)
      .post(`/api/platform-admin/school-requests/${createdSchoolRequestId}/approve`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({});

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.success).toBe(true);
    expect(approveRes.body.organization).toBeDefined();
    expect(approveRes.body.invitation).toBeDefined();

    approvedOrgId = approveRes.body.organization.id;
    generatedDirectionCode = approveRes.body.invitation.rawCode;
    expect(generatedDirectionCode).toMatch(/^DIR-/);

    // Verify school_request is marked APPROVED in DB
    const reqDb = await db.select().from(schoolRequests).where(eq(schoolRequests.id, createdSchoolRequestId));
    expect(reqDb[0].status).toBe('APPROVED');
    expect(reqDb[0].approvedOrganizationId).toBe(approvedOrgId);

    // Verify organization exists in DB
    const orgDb = await db.select().from(organizations).where(eq(organizations.id, approvedOrgId));
    expect(orgDb.length).toBe(1);
    expect(orgDb[0].name).toBe('Institution Mixte Sainte-Rose');

    // Simulate a legacy direct grant on an unlinked bootstrap profile.
    const [existingDirectionProfile] = await db.select({ id: personnel.id }).from(personnel).where(and(
      eq(personnel.organizationId, approvedOrgId),
      eq(personnel.matricule, 'DIR-001'),
    )).limit(1);
    let bootstrapPersonnelId = existingDirectionProfile?.id;
    if (!bootstrapPersonnelId) {
      bootstrapPersonnelId = 'per_bootstrap_dir_' + crypto.randomUUID().slice(0, 8);
      await db.insert(personnel).values({
        id: bootstrapPersonnelId,
        organizationId: approvedOrgId,
        userId: null,
        matricule: 'DIR-001',
        firstName: 'Direction',
        lastName: 'Initiale',
        gender: 'N',
        functionTitle: 'Directeur',
        departmentName: 'Direction',
        contractType: 'CDI',
        status: 'ACTIVE',
      });
    }
    await db.insert(personnelPermissions).values({
      id: 'ppm_bootstrap_' + crypto.randomUUID().slice(0, 8),
      organizationId: approvedOrgId,
      personnelId: bootstrapPersonnelId,
      permission: 'students.manage',
      grantedByUserId: platformAdminUser.id,
    }).onConflictDoNothing();
  });

  it('5. Direction activates their account using the generated invitation code and sets their own password', async () => {
    const activateRes = await request(app)
      .post('/api/auth/activate')
      .send({
        code: generatedDirectionCode,
        identifier: 'direction@sainterose.edu.ht',
        password: 'DirectionSecure2026!Pass',
        email: 'direction@sainterose.edu.ht',
        phone: '+50937001122',
      });

    expect([200, 201]).toContain(activateRes.status);
    expect(activateRes.body.success).toBe(true);
    expect(activateRes.body.user).toBeDefined();
    expect(activateRes.body.user.role).toBe('DIRECTION');
    expect(activateRes.body.user.organizationId).toBe(approvedOrgId);

    directionUser = activateRes.body.user;
    const [linkedDirectionPersonnel] = await db.select({ id: personnel.id }).from(personnel).where(and(
      eq(personnel.organizationId, approvedOrgId),
      eq(personnel.userId, directionUser.id),
    )).limit(1);
    expect(linkedDirectionPersonnel).toBeDefined();
    directionPersonnelId = linkedDirectionPersonnel.id;
    directionSessionToken = await createSession(directionUser);

    const defaultDirectionPermissions = await request(app)
      .get('/api/direction/permissions')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(defaultDirectionPermissions.status).toBe(200);
    expect(defaultDirectionPermissions.body.permissions).toEqual([
      'personnel.read', 'personnel.create', 'students.manage', 'guardians.manage',
      'academic.structure.manage', 'academic.timetables.manage', 'maintenance.read', 'maintenance.manage',
    ]);
    const [legacyDirectGrant] = await db.select().from(personnelPermissions).where(and(
      eq(personnelPermissions.personnelId, directionPersonnelId),
      eq(personnelPermissions.permission, 'students.manage'),
    )).limit(1);
    expect(legacyDirectGrant.revokedAt).toBeTruthy();

    // Verify single-use token cannot be reused
    const reuseRes = await request(app)
      .post('/api/auth/activate')
      .send({
        code: generatedDirectionCode,
        identifier: 'direction@sainterose.edu.ht',
        password: 'AnotherPassword123!',
      });

    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error).toContain('déjà été utilisé');
  });

  it('6. Direction cannot perform HR mutations without explicit personnel grants', async () => {
    const before = await db.select({ id: personnel.id }).from(personnel)
      .where(eq(personnel.organizationId, approvedOrgId));
    const createStaffRes = await request(app)
      .post('/api/direction/personnel')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        matricule: 'ENS-MATH-DENIED',
        firstName: 'Pierre',
        lastName: 'Casimir',
        gender: 'M',
        email: 'p.casimir.denied@sainterose.edu.ht',
        phone: '+50938880011',
        functionTitle: 'Professeur',
        departmentName: 'Pédagogie',
        contractType: 'CDI',
        specialty: 'Mathématiques',
      });
    expect(createStaffRes.status).toBe(403);

    const inviteRes = await request(app)
      .post('/api/direction/personnel/' + directionPersonnelId + '/invitation')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(inviteRes.status).toBe(403);

    const suspendRes = await request(app)
      .post('/api/direction/personnel/' + directionPersonnelId + '/suspend')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ reason: 'Test sans habilitation' });
    expect(suspendRes.status).toBe(403);

    const after = await db.select({ id: personnel.id }).from(personnel)
      .where(eq(personnel.organizationId, approvedOrgId));
    expect(after.length).toBe(before.length);
  });
  it('7. Platform Admin can suspend and reactivate a school account only after reauthentication', async () => {
    const suspended = await request(app)
      .patch(`/api/platform-admin/users/${encodeURIComponent(directionUser.id)}/status`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({ isActive: false });

    expect(suspended.status).toBe(200);
    expect(suspended.body.isActive).toBe(false);

    const reactivated = await request(app)
      .patch(`/api/platform-admin/users/${encodeURIComponent(directionUser.id)}/status`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({ isActive: true });

    expect(reactivated.status).toBe(200);
    expect(reactivated.body.isActive).toBe(true);
    // Suspension revokes every existing session; create a fresh one after reactivation.
    directionSessionToken = await createSession(directionUser);
  });

  it('8. Confidential health and payroll endpoints require explicit active personnel permissions', async () => {
    const personnelId = 'pers_conf_' + crypto.randomUUID().slice(0, 10);
    await db.insert(personnel).values({
      id: personnelId, organizationId: approvedOrgId, userId: null,
      matricule: 'DIR-CONF-' + crypto.randomUUID().slice(0, 6),
      firstName: 'Direction', lastName: 'Confidentielle', gender: 'M',
      functionTitle: 'Direction', contractType: 'CDI', status: 'ACTIVE',
    });

    // The Director's baseline allows the staff directory but not confidential relations.
    const personnelDirectory = await request(app)
      .get('/api/direction/personnel')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(personnelDirectory.status).toBe(200);

    const personnelDetail = await request(app)
      .get(`/api/direction/personnel/${personnelId}`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(personnelDetail.status).toBe(200);
    expect(personnelDetail.body.documents).toEqual([]);
    expect(personnelDetail.body.history).toEqual([]);
    expect(personnelDetail.body.permissions).toEqual([]);
    expect(personnelDetail.body.personnel).not.toHaveProperty('contractType');
    expect(personnelDirectory.body.find((item: any) => item.id === directionPersonnelId)).not.toHaveProperty('contractType');

    const academicReadEndpoints = [
      '/api/competency-frameworks',
      '/api/attendance/records?classId=class_missing&date=2026-12-23',
      '/api/academic/eligible-teachers?classId=class_missing&subjectId=subject_missing',
    ];
    for (const endpoint of academicReadEndpoints) {
      const deniedAcademicRead = await request(app)
        .get(endpoint)
        .set('Authorization', `Bearer ${directionSessionToken}`);
      expect(deniedAcademicRead.status, endpoint).toBe(403);
    }

    for (const endpoint of ['/api/courses', '/api/assignments', '/api/assessments', '/api/report-cards', '/api/timetable']) {
      const allowedAcademicRead = await request(app)
        .get(endpoint)
        .set('Authorization', `Bearer ${directionSessionToken}`);
      expect(allowedAcademicRead.status, endpoint).toBe(200);
    }
    for (const endpoint of ['/api/courses', '/api/assignments', '/api/assessments', '/api/timetable']) {
      const deniedAcademicWrite = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${directionSessionToken}`)
        .send({});
      expect(deniedAcademicWrite.status, endpoint).toBe(403);
    }

    await db.insert(personnelPermissions).values({
      id: 'ppm_hr_read_' + crypto.randomUUID().slice(0, 8),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission: 'hr.records.read',
      grantedByUserId: platformAdminUser.id,
    });
    const personnelDetailWithHrRead = await request(app)
      .get(`/api/direction/personnel/${directionPersonnelId}`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(personnelDetailWithHrRead.status).toBe(200);
    expect(personnelDetailWithHrRead.body.personnel).toHaveProperty('contractType');

    // Revoke the temporary HR read grant before asserting that unrelated operational modules remain denied.
    await db.update(personnelPermissions).set({ revokedAt: new Date() }).where(and(
      eq(personnelPermissions.organizationId, approvedOrgId),
      eq(personnelPermissions.personnelId, directionPersonnelId),
      eq(personnelPermissions.permission, 'hr.records.read'),
    ));

    const deniedPersonnelDocuments = await request(app)
      .get(`/api/direction/personnel/${personnelId}/documents`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedPersonnelDocuments.status).toBe(403);

    const deniedPersonnelHistory = await request(app)
      .get(`/api/direction/personnel/${personnelId}/history`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedPersonnelHistory.status).toBe(403);

    const personnelPermissionsList = await request(app)
      .get(`/api/direction/personnel/${personnelId}/permissions`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(personnelPermissionsList.status).toBe(403);

    const medicalDocumentId = 'doc_med_' + crypto.randomUUID().slice(0, 8);
    const disciplinaryDocumentId = 'doc_disc_' + crypto.randomUUID().slice(0, 8);
    await db.insert(documents).values([
      {
        id: medicalDocumentId, organizationId: approvedOrgId, title: 'Dossier médical confidentiel',
        category: 'SANTÉ — MÉDICAL', fileUrl: '/uploads/private-medical.pdf', studentId: null,
        uploadedByUserId: directionUser.id,
      },
      {
        id: disciplinaryDocumentId, organizationId: approvedOrgId, title: 'Rapport disciplinaire confidentiel',
        category: 'DISCIPLINE', fileUrl: '/uploads/private-discipline.pdf', studentId: null,
        uploadedByUserId: directionUser.id,
      },
    ]);
    const documentsWithoutSensitiveGrant = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(documentsWithoutSensitiveGrant.status).toBe(200);
    expect(documentsWithoutSensitiveGrant.body.some((doc: any) => doc.id === medicalDocumentId || doc.id === disciplinaryDocumentId)).toBe(false);

    const deniedMedicalDownload = await request(app)
      .get(`/api/documents/${medicalDocumentId}/download`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect([403, 404]).toContain(deniedMedicalDownload.status);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'documents.manage', grantedByUserId: directionUser.id,
    });
    const deniedSensitiveUpload = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        title: 'Téléversement médical non autorisé',
        category: 'MEDICAL',
        fileData: Buffer.from('%PDF-1.4\\nTest\\n%%EOF').toString('base64'),
        fileName: 'medical-test.pdf',
        mimeType: 'application/pdf',
      });
    expect(deniedSensitiveUpload.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'student.health.read', grantedByUserId: directionUser.id,
    });
    const documentsWithHealthGrant = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(documentsWithHealthGrant.status).toBe(200);
    expect(documentsWithHealthGrant.body.some((doc: any) => doc.id === medicalDocumentId)).toBe(true);
    expect(documentsWithHealthGrant.body.some((doc: any) => doc.id === disciplinaryDocumentId)).toBe(false);
    const deniedDisciplineWithoutGrant = await request(app)
      .get('/api/operations/discipline')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedDisciplineWithoutGrant.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'student.discipline.read', grantedByUserId: directionUser.id,
    });
    const documentsWithBothSensitiveGrants = await request(app)
      .get('/api/documents')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(documentsWithBothSensitiveGrants.status).toBe(200);
    expect(documentsWithBothSensitiveGrants.body.some((doc: any) => doc.id === medicalDocumentId)).toBe(true);
    expect(documentsWithBothSensitiveGrants.body.some((doc: any) => doc.id === disciplinaryDocumentId)).toBe(true);
    const allowedDisciplineWithGrant = await request(app)
      .get('/api/operations/discipline')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedDisciplineWithGrant.status).toBe(200);

    // Revoke the temporary medical grant so the following denial checks start clean.
    await db.delete(personnelPermissions).where(and(
      eq(personnelPermissions.organizationId, approvedOrgId),
      eq(personnelPermissions.personnelId, directionPersonnelId),
      eq(personnelPermissions.permission, 'student.health.read'),
    ));

    // Only the approved maintenance module is part of Direction's baseline operational scope.
    for (const endpoint of [
      '/api/operations/boarding/rooms',
      '/api/operations/admissions',
      '/api/operations/library/books',
      '/api/operations/transport/vehicles',
      '/api/operations/canteen/menus',
      '/api/operations/inventory/items',
      '/api/operations/hr/employees',
    ]) {
      const deniedOperation = await request(app)
        .get(endpoint)
        .set('Authorization', `Bearer ${directionSessionToken}`);
      expect(deniedOperation.status).toBe(403);
    }

    const allowedMaintenance = await request(app)
      .get('/api/operations/maintenance')
      .set('Authorization', 'Bearer ' + directionSessionToken);
    expect(allowedMaintenance.status).toBe(200);

    const deniedHealth = await request(app)
      .get('/api/operations/health')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedHealth.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'student.health.read', grantedByUserId: directionUser.id,
    });
    const allowedHealth = await request(app)
      .get('/api/operations/health')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedHealth.status).toBe(200);

    const deniedPayroll = await request(app)
      .get('/api/operations/hr/payroll')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedPayroll.status).toBe(403);

    const deniedPayrollEmployeeLookup = await request(app)
      .get('/api/operations/hr/payroll/employees')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedPayrollEmployeeLookup.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'hr.payroll.read', grantedByUserId: directionUser.id,
    });
    const allowedPayroll = await request(app)
      .get('/api/operations/hr/payroll')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedPayroll.status).toBe(200);

    const allowedPayrollEmployeeLookup = await request(app)
      .get('/api/operations/hr/payroll/employees')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedPayrollEmployeeLookup.status).toBe(200);

    // Director keeps read-only school oversight, not student-management writes.
    const atRiskRead = await request(app)
      .get('/api/students/at-risk')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(atRiskRead.status).toBe(200);

    const guardiansRead = await request(app)
      .get('/api/guardians')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(guardiansRead.status).toBe(200);

    const deniedGuardianMutation = await request(app)
      .post('/api/guardians')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    // The Director has ordinary guardian-management authority; an empty payload
    // must reach request validation rather than being rejected by authorization.
    expect(deniedGuardianMutation.status).toBe(400);

    const allowedStudentMutationValidation = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    // Direction has ordinary student-management authority; the empty payload
    // must reach request validation rather than being rejected by authorization.
    expect(allowedStudentMutationValidation.status).toBe(400);

    // Director cannot perform teaching workflows without a separate grant.
    const deniedHomework = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    expect(deniedHomework.status).toBe(403);

    const deniedAttendanceWrite = await request(app)
      .post('/api/attendance')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    expect(deniedAttendanceWrite.status).toBe(403);

    const deniedCourseCreation = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    expect(deniedCourseCreation.status).toBe(403);

    const deniedCompetencyEvaluation = await request(app)
      .post('/api/competency-evaluations')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedCompetencyEvaluation.status).toBe(403);

    const deniedCompetencyEvidence = await request(app)
      .post('/api/competency-evaluations/not-a-real-evaluation/evidence')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedCompetencyEvidence.status).toBe(403);

    const deniedAssessmentCreation = await request(app)
      .post('/api/assessments')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedAssessmentCreation.status).toBe(403);

    const deniedGradeWrite = await request(app)
      .post('/api/assessments/not-a-real-assessment/grades')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedGradeWrite.status).toBe(403);

    const deniedAssessmentPublication = await request(app)
      .patch('/api/assessments/not-a-real-assessment/status')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({ status: 'PUBLISHED' });
    expect(deniedAssessmentPublication.status).toBe(403);

    const deniedLessonCreation = await request(app)
      .post('/api/courses/not-a-real-course/lessons')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedLessonCreation.status).toBe(403);

    const deniedHomeworkAlias = await request(app)
      .post('/api/homework')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({});
    expect(deniedHomeworkAlias.status).toBe(403);

    // Individual student-support plans are not part of the default oversight grant.
    const deniedSupportPlanDirectory = await request(app)
      .get('/api/students/support-responsibles')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedSupportPlanDirectory.status).toBe(403);

    // Direction has no default operational finance access.
    // Even legacy/extra academic grants must not expose teacher write controls to Direction.
    await db.insert(personnelPermissions).values([
      'academic.courses.manage',
      'academic.grades.manage',
      'academic.assignments.manage',
      'academic.assessments.manage',
      'academic.competencies.evaluate',
    ].map((permission) => ({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission,
      grantedByUserId: directionUser.id,
    })));
    const directionCapabilities = await request(app)
      .get('/api/auth/permissions')
      .set('Authorization', 'Bearer ' + directionSessionToken);
    expect(directionCapabilities.status).toBe(200);
    for (const forbidden of [
      'academic.courses.manage', 'academic.grades.manage',
      'academic.assignments.manage', 'academic.assessments.manage',
      'academic.competencies.evaluate',
    ]) {
      expect(directionCapabilities.body.permissions).not.toContain(forbidden);
    }
    expect(directionCapabilities.body.permissions).toContain('maintenance.manage');

    const deniedFinanceContext = await request(app)
      .get('/api/finance/installment-context')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedFinanceContext.status).toBe(403);

    const deniedFinance = await request(app)
      .get('/api/finance/registers')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedFinance.status).toBe(403);

    const deniedNoticeSend = await request(app)
      .post('/api/operations/notifications')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({});
    expect(deniedNoticeSend.status).toBe(403);

    const deniedSentNotices = await request(app)
      .get('/api/operations/notifications/sent')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedSentNotices.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(), organizationId: approvedOrgId,
      personnelId: directionPersonnelId, permission: 'finance.cash.read', grantedByUserId: directionUser.id,
    });
    const allowedFinance = await request(app)
      .get('/api/finance/registers')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedFinance.status).toBe(200);

    // The Director cannot directly replace their own permission set.
    const selfGrantAttempt = await request(app)
      .post(`/api/direction/personnel/${directionPersonnelId}/permissions`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ permissions: ['student.support.read'] });
    expect(selfGrantAttempt.status).toBe(403);

    const secondDirectorId = 'usr_second_dir_' + crypto.randomUUID().slice(0, 8);
    const secondDirectorPersonnelId = 'per_second_dir_' + crypto.randomUUID().slice(0, 8);
    await db.insert(users).values({
      id: secondDirectorId,
      organizationId: approvedOrgId,
      institutionalId: 'DIR-SECOND-' + crypto.randomUUID().slice(0, 6),
      email: `${secondDirectorId}@sainterose.edu.ht`,
      passwordHash: await hashPassword('SecondDirector2026!Pass'),
      role: 'DIRECTION',
      fullName: 'Deuxième Directeur',
      phone: '',
      isActive: true,
    });
    await db.insert(personnel).values({
      id: secondDirectorPersonnelId,
      organizationId: approvedOrgId,
      userId: secondDirectorId,
      matricule: 'DIR-SECOND-' + crypto.randomUUID().slice(0, 6),
      firstName: 'Deuxième',
      lastName: 'Directeur',
      gender: 'N',
      functionTitle: 'Directeur',
      departmentName: 'Direction',
      contractType: 'CDI',
      status: 'ACTIVE',
    });
    const otherDirectorGrantAttempt = await request(app)
      .post(`/api/direction/personnel/${secondDirectorPersonnelId}/permissions`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ permissions: ['student.support.read'] });
    expect(otherDirectorGrantAttempt.status).toBe(403);

    // Provision a distinct school administrator to review the Director's request.
    const adminId = 'usr_admin_' + crypto.randomUUID().slice(0, 12);
    const adminPasswordHash = await hashPassword('AdminReview2026!Secure');
    await db.insert(users).values({
      id: adminId,
      organizationId: approvedOrgId,
      institutionalId: 'ADM-' + crypto.randomUUID().slice(0, 6),
      email: `admin.${adminId}@sainterose.edu.ht`,
      passwordHash: adminPasswordHash,
      role: 'ADMINISTRATION',
      fullName: 'Administrateur de test',
      phone: '',
      isActive: true,
    });
    const [adminDbUser] = await db.select().from(users).where(eq(users.id, adminId)).limit(1);
    const adminSessionToken = await createSession({ ...adminDbUser, scope: 'SCHOOL', platformIdentityId: null } as any);

    const redundantReadRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ permission: 'documents.read', reason: 'La lecture des documents est déjà comprise dans le socle standard.' });
    expect(redundantReadRequest.status).toBe(400);

    const unsupportedAccountingRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ permission: 'finance.accounting.read', reason: 'Cette interface comptable n’est pas encore disponible pour la Direction.' });
    expect(unsupportedAccountingRequest.status).toBe(400);

    // A reviewer cannot approve a request submitted by their own account.
    const selfApprovalRequestId = 'ppr_' + crypto.randomUUID();
    await db.insert(personnelPermissionRequests).values({
      id: selfApprovalRequestId,
      organizationId: approvedOrgId,
      personnelId,
      permission: 'student.support.manage',
      requestedByUserId: adminId,
      reason: 'Demande artificielle pour vérifier le blocage de l’auto-approbation.',
      status: 'PENDING',
    });
    const selfApprovalAttempt = await request(app)
      .post(`/api/administration/direction-permission-requests/${selfApprovalRequestId}/decision`)
      .set('Authorization', `Bearer ${adminSessionToken}`)
      .send({ decision: 'APPROVED', expiresInDays: 30 });
    expect(selfApprovalAttempt.status).toBe(403);

    const permissionRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        permission: 'student.support.read',
        reason: 'Effectuer le suivi institutionnel des dossiers de soutien lorsque le personnel dédié est absent.',
      });
    expect(permissionRequest.status).toBe(201);
    expect(permissionRequest.body.status).toBe('PENDING');

    const duplicatePermissionRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        permission: 'student.support.read',
        reason: 'Demande en double qui doit être bloquée par le serveur.',
      });
    expect(duplicatePermissionRequest.status).toBe(409);

    const pendingRequests = await db.select().from(personnelPermissionRequests)
      .where(eq(personnelPermissionRequests.id, permissionRequest.body.requestId));
    expect(pendingRequests[0].status).toBe('PENDING');

    const approvedRequest = await request(app)
      .post(`/api/administration/direction-permission-requests/${permissionRequest.body.requestId}/decision`)
      .set('Authorization', `Bearer ${adminSessionToken}`)
      .send({ decision: 'APPROVED', decisionReason: 'Accord temporaire lié à l’absence de personnel.', expiresInDays: 30 });
    expect(approvedRequest.status).toBe(200);
    expect(approvedRequest.body.status).toBe('APPROVED');

    const [approvedRequestRow] = await db.select().from(personnelPermissionRequests)
      .where(eq(personnelPermissionRequests.id, permissionRequest.body.requestId));
    expect(approvedRequestRow.grantId).toBeTruthy();
    const [approvedGrant] = await db.select().from(personnelPermissions)
      .where(eq(personnelPermissions.id, approvedRequestRow.grantId!));
    expect(approvedGrant.permission).toBe('student.support.read');
    expect(approvedGrant.approvedByUserId).toBe(adminId);

    const activeDirectionPermissions = await request(app)
      .get('/api/direction/permissions')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(activeDirectionPermissions.status).toBe(200);
    expect(activeDirectionPermissions.body.permissions).toContain('student.support.read');

    const allowedSupportPlanDirectory = await request(app)
      .get('/api/students/support-responsibles')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedSupportPlanDirectory.status).toBe(200);

    const personnelCreateRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        permission: 'personnel.create',
        reason: 'Créer une fiche pour remplacer temporairement le personnel absent.',
      });
    expect(personnelCreateRequest.status).toBe(201);
    const personnelCreateApproval = await request(app)
      .post(`/api/administration/direction-permission-requests/${personnelCreateRequest.body.requestId}/decision`)
      .set('Authorization', `Bearer ${adminSessionToken}`)
      .send({ decision: 'APPROVED', decisionReason: 'Remplacement temporaire autorisé.', expiresInDays: 30 });
    expect(personnelCreateApproval.status).toBe(200);

    const allowedPersonnelCreate = await request(app)
      .post('/api/direction/personnel')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        matricule: 'ENS-GRANTED-' + crypto.randomUUID().slice(0, 6),
        firstName: 'Pierre',
        lastName: 'Casimir',
        gender: 'M',
        functionTitle: 'Assistant pédagogique',
        departmentName: 'Pédagogie',
      });
    expect(allowedPersonnelCreate.status).toBe(201);

    const personnelUpdateRequest = await request(app)
      .post('/api/direction/permission-requests')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        permission: 'personnel.update',
        reason: 'Corriger les coordonnées du membre du personnel nouvellement créé.',
      });
    expect(personnelUpdateRequest.status).toBe(201);
    const personnelUpdateApproval = await request(app)
      .post(`/api/administration/direction-permission-requests/${personnelUpdateRequest.body.requestId}/decision`)
      .set('Authorization', `Bearer ${adminSessionToken}`)
      .send({ decision: 'APPROVED', decisionReason: 'Correction administrative autorisée.', expiresInDays: 30 });
    expect(personnelUpdateApproval.status).toBe(200);

    const allowedPersonnelUpdate = await request(app)
      .put('/api/direction/personnel/' + allowedPersonnelCreate.body.personnelId)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ firstName: 'Pierre-Jean' });
    expect(allowedPersonnelUpdate.status).toBe(200);

    const revokeRequest = await request(app)
      .post(`/api/administration/direction-permission-requests/${permissionRequest.body.requestId}/revoke`)
      .set('Authorization', `Bearer ${adminSessionToken}`)
      .send({});
    expect(revokeRequest.status).toBe(200);
    expect(revokeRequest.body.status).toBe('REVOKED');

    const [revokedGrant] = await db.select().from(personnelPermissions)
      .where(eq(personnelPermissions.id, approvedRequestRow.grantId!));
    expect(revokedGrant.revokedAt).toBeTruthy();
    expect(revokedGrant.revokedByUserId).toBe(adminId);

    const revokedDirectionPermissions = await request(app)
      .get('/api/direction/permissions')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(revokedDirectionPermissions.status).toBe(200);
    expect(revokedDirectionPermissions.body.permissions).not.toContain('student.support.read');

    const deniedAfterRevoke = await request(app)
      .get('/api/students/support-responsibles')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedAfterRevoke.status).toBe(403);

    // An expired grant must be rejected even when it has not been manually revoked.
    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId,
      permission: 'student.support.read',
      grantedByUserId: adminId,
      approvedByUserId: adminId,
      grantReason: 'Grant de test expiré.',
      expiresAt: new Date(Date.now() - 60_000),
    });
    const deniedExpiredGrant = await request(app)
      .get('/api/students/support-responsibles')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedExpiredGrant.status).toBe(403);
  });

  it('9. School and Platform Admin exchange support ticket replies and manage its lifecycle', async () => {
    const created = await request(app)
      .post('/api/support/tickets')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ subject: 'Impossible de consulter un bulletin', description: 'Le module bulletin affiche une erreur lors de l’ouverture.', category: 'TECHNICAL', priority: 'HIGH' });
    expect(created.status).toBe(201);
    const ticketId = created.body.id;

    const queue = await request(app)
      .get('/api/platform-admin/support/tickets')
      .set('Authorization', `Bearer ${platformAdminSessionToken}`);
    expect(queue.status).toBe(200);
    expect(queue.body.some((ticket: any) => ticket.id === ticketId)).toBe(true);

    const reply = await request(app)
      .post(`/api/platform-admin/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .send({ body: 'Nous avons bien reçu votre demande. Merci de préciser le navigateur utilisé.' });
    expect(reply.status).toBe(201);

    const schoolReply = await request(app)
      .post(`/api/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ body: 'Le problème apparaît sur Android et sur ordinateur.' });
    expect(schoolReply.status).toBe(201);

    const detail = await request(app)
      .get(`/api/platform-admin/support/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.messages.length).toBe(3);

    const otherSchoolUser = await db.select().from(users).where(eq(users.id, 'usr_dummy_dir')).limit(1);
    const otherSchoolToken = await createSession(otherSchoolUser[0]);
    const crossTenant = await request(app)
      .get(`/api/support/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${otherSchoolToken}`);
    expect(crossTenant.status).toBe(404);

    const resolved = await request(app)
      .patch(`/api/platform-admin/support/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .send({ status: 'RESOLVED', priority: 'HIGH', resolution: 'Parcours vérifié et solution communiquée.' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.ticket.status).toBe('RESOLVED');

    const closedReply = await request(app)
      .post(`/api/support/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ body: 'Nouvelle réponse après résolution.' });
    expect(closedReply.status).toBe(409);
  });

  it('10. Student and parent activation codes can be safely reissued before first use', async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    await db.insert(personnelPermissions).values([
      'students.manage',
      'guardians.manage',
      'personnel.create',
      'hr.records.manage',
      'personnel.documents.read',
      'personnel.documents.manage',
    ].map((permission) => ({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission,
      grantedByUserId: directionUser.id,
    })));
    const student = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ firstName: 'Élève', lastName: 'Activation', gender: 'F', birthDate: '2012-04-15', matricule: `ACT-${suffix}` });
    expect(student.status).toBe(201);
    expect(student.body.activationCode).toBeTruthy();

    const renewedStudent = await request(app)
      .post(`/api/students/${student.body.id}/activation-code`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(renewedStudent.status).toBe(201);
    expect(renewedStudent.body.activationCode).toBeTruthy();
    expect(renewedStudent.body.activationCode).not.toBe(student.body.activationCode);

    const studentCodes = await db.select().from(activationCodes).where(eq(activationCodes.targetIdentifier, student.body.matricule));
    expect(studentCodes.some((code: any) => code.isRevoked && !code.isUsed)).toBe(true);
    expect(studentCodes.some((code: any) => !code.isRevoked && !code.isUsed)).toBe(true);

    const guardian = await request(app)
      .post('/api/guardians')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        fullName: 'Parent Activation Test', email: `parent.${suffix}@test.schoolhait.ht`,
        phone: '+50930000011', relationship: 'Parent', studentIds: [student.body.id],
        isPrimary: true, isFinancial: true, emergencyContact: false,
      });
    expect(guardian.status).toBe(201);
    expect(guardian.body.activationCode).toBeTruthy();

    const renewedGuardian = await request(app)
      .post(`/api/guardians/${guardian.body.id}/activation-code`)
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(renewedGuardian.status).toBe(201);
    expect(renewedGuardian.body.activationCode).toBeTruthy();
    expect(renewedGuardian.body.activationCode).not.toBe(guardian.body.activationCode);

    const guardianCodes = await db.select().from(activationCodes).where(eq(activationCodes.targetIdentifier, guardian.body.id));
    expect(guardianCodes.some((code: any) => code.isRevoked && !code.isUsed)).toBe(true);
    expect(guardianCodes.some((code: any) => !code.isRevoked && !code.isUsed)).toBe(true);
  });

  it('11. Platform Admin permission editor validates and persists only allow-listed permissions', async () => {
    const list = await request(app)
      .get('/api/platform-admin/identities')
      .set('Authorization', `Bearer ${platformAdminSessionToken}`);

    expect(list.status).toBe(200);
    expect(Array.isArray(list.body)).toBe(true);
    const ownIdentity = list.body.find((identity: any) => identity.userId === platformAdminUser.id);
    expect(ownIdentity).toBeDefined();

    const update = await request(app)
      .patch(`/api/platform-admin/identities/${encodeURIComponent(ownIdentity.id)}/permissions`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({ permissions: ['platform.security.manage', 'platform.users.read', 'platform.users.manage'] });

    expect(update.status).toBe(200);
    expect(update.body.permissions).toContain('platform.security.manage');

    const invalid = await request(app)
      .patch(`/api/platform-admin/identities/${encodeURIComponent(ownIdentity.id)}/permissions`)
      .set('Authorization', `Bearer ${platformAdminSessionToken}`)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({ permissions: ['platform.superuser.root'] });

    expect(invalid.status).toBe(400);
  });

  it('12. Direction can create typed complementary module records without duplicating existing school modules', async () => {
    const features = await request(app)
      .get('/api/operations/features')
      .set('Authorization', `Bearer ${directionSessionToken}`);

    expect(features.status).toBe(200);
    expect(features.body).toHaveLength(6);
    expect(features.body.map((feature: any) => feature.key).sort()).toEqual([
      'competitions', 'digital-lab', 'facility-maintenance',
      'lesson-planning', 'school-events', 'student-portfolio',
    ]);
    expect(features.body.some((feature: any) => feature.key === 'school-transport')).toBe(false);

    const deniedUnapprovedFeature = await request(app)
      .post('/api/operations/features/school-transport/records')
      .set('Authorization', 'Bearer ' + directionSessionToken)
      .send({ title: 'Non autorisé', payload: {} });
    expect(deniedUnapprovedFeature.status).toBe(404);

    const created = await request(app)
      .post('/api/operations/features/digital-lab/records')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        title: 'Laboratoire informatique principal',
        payload: {
          labName: 'Laboratoire informatique principal',
          location: 'Bâtiment A',
          supervisor: 'Responsable informatique',
          equipment: 'Ordinateurs et réseau local',
          capacity: 24,
          availability: 'AVAILABLE',
        },
      });

    expect(created.status).toBe(201);
    expect(created.body.payload.capacity).toBe(24);

    const invalid = await request(app)
      .post('/api/operations/features/competitions/records')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ title: 'Dossier incomplet', payload: { category: 'Mathématiques' } });

    expect(invalid.status).toBe(400);

    const archived = await request(app)
      .delete(`/api/operations/features/digital-lab/records/${encodeURIComponent(created.body.id)}`)
      .set('Authorization', `Bearer ${directionSessionToken}`);

    expect(archived.status).toBe(200);
    expect(archived.body.status).toBe('ARCHIVED');
  });


  it('13. Platform Super Admin can create and activate students and every school personnel role in the selected tenant', async () => {
    const studentMatricule = 'PLAT-ELV-' + crypto.randomUUID().slice(0, 8).toUpperCase();
    const studentRes = await request(app)
      .post('/api/platform-admin/schools/' + approvedOrgId + '/students')
      .set('Authorization', 'Bearer ' + platformAdminSessionToken)
      .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
      .send({ firstName: 'Élève', lastName: 'CrééPlateforme', gender: 'F', birthDate: '2013-05-14', matricule: studentMatricule });
    expect(studentRes.status).toBe(201);
    expect(studentRes.body.activationCode).toBeTruthy();
    const [studentRecord] = await db.select().from(students).where(eq(students.id, studentRes.body.id)).limit(1);
    expect(studentRecord.organizationId).toBe(approvedOrgId);
    expect(studentRecord.matricule).toBe(studentMatricule);

    const studentActivation = await request(app).post('/api/auth/activate').send({
      code: studentRes.body.activationCode, identifier: studentMatricule, password: 'StudentActivation2026!Pass',
    });
    expect([200, 201]).toContain(studentActivation.status);
    const [activatedStudent] = await db.select().from(students).where(eq(students.id, studentRes.body.id)).limit(1);
    expect(activatedStudent.userId).toBe(studentActivation.body.user.id);

    const directionOrgId = 'org_platform_direction_' + crypto.randomUUID().slice(0, 8);
    await db.insert(organizations).values({
      id: directionOrgId, name: 'Établissement Direction Plateforme',
      code: 'DIR' + crypto.randomUUID().slice(0, 6).toUpperCase(), status: 'ACTIVE', currency: 'HTG',
    });
    // School provisioning leaves a pending bootstrap invitation on the reserved
    // DIR-001 identifier. Registering the real director must replace that token.
    const bootstrapInvitationId = 'act_bootstrap_' + crypto.randomUUID().slice(0, 10);
    await db.insert(activationCodes).values({
      id: bootstrapInvitationId, organizationId: directionOrgId,
      codeHash: 'test-bootstrap-code-hash', codeMasked: 'DIR-****-BOOT',
      role: 'DIRECTION', targetIdentifier: 'DIR-001',
      targetName: 'Responsable initial', expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      isRevoked: false, isUsed: false,
    });

    const staffRoles = [
      { role: 'DIRECTION', functionTitle: 'Directeur', departmentName: 'Direction', organizationId: directionOrgId },
      { role: 'PROFESSEUR', functionTitle: 'Professeur', departmentName: 'Pédagogie', organizationId: approvedOrgId },
      { role: 'ADMINISTRATION', functionTitle: 'Secrétaire administratif', departmentName: 'Administration', organizationId: approvedOrgId },
      { role: 'COMPTABILITE', functionTitle: 'Comptable', departmentName: 'Finance', organizationId: approvedOrgId },
      { role: 'RH', functionTitle: 'Responsable RH', departmentName: 'Ressources humaines', organizationId: approvedOrgId },
      { role: 'SERVICES_SCOLAIRES', functionTitle: 'Responsable des services scolaires', departmentName: 'Services généraux', organizationId: approvedOrgId },
    ] as const;

    for (const [index, staffRole] of staffRoles.entries()) {
      const matricule = 'PLAT-PERS-' + index + '-' + crypto.randomUUID().slice(0, 6).toUpperCase();
      const created = await request(app)
        .post('/api/platform-admin/schools/' + staffRole.organizationId + '/personnel')
        .set('Authorization', 'Bearer ' + platformAdminSessionToken)
        .set('X-Reauth-Token', createReauthToken(platformAdminUser.id))
        .send({
          role: staffRole.role, matricule, firstName: 'Personnel',
          lastName: 'Plateforme' + index, gender: 'M',
          functionTitle: staffRole.functionTitle, departmentName: staffRole.departmentName,
          contractType: 'CDI', specialty: staffRole.role === 'PROFESSEUR' ? 'Mathématiques' : '',
        });
      expect(created.status).toBe(201);
      expect(created.body.activationCode).toBeTruthy();
      if (staffRole.role === 'DIRECTION') {
        expect(created.body.message).toContain('DIR-001');
        const [oldBootstrapInvitation] = await db.select().from(activationCodes)
          .where(eq(activationCodes.id, bootstrapInvitationId)).limit(1);
        expect(oldBootstrapInvitation.isRevoked).toBe(true);
        expect(created.body.matricule).toBe(matricule);
      }

      const activated = await request(app).post('/api/auth/activate').send({
        code: created.body.activationCode,
        identifier: matricule,
        password: 'PersonnelActivation2026!Pass',
      });
      expect([200, 201]).toContain(activated.status);
      expect(activated.body.user.role).toBe(staffRole.role);

      const [staffRecord] = await db.select().from(personnel)
        .where(and(eq(personnel.organizationId, staffRole.organizationId), eq(personnel.matricule, matricule))).limit(1);
      expect(staffRecord.userId).toBe(activated.body.user.id);
      if (staffRole.role === 'PROFESSEUR') {
        const [teacherRecord] = await db.select().from(teachers)
          .where(and(eq(teachers.organizationId, approvedOrgId), eq(teachers.matricule, matricule))).limit(1);
        expect(teacherRecord.userId).toBe(activated.body.user.id);
        expect(teacherRecord.personnelId).toBe(staffRecord.id);
      }
    }
  });
  it('14. Direction can bulk-import parents, teachers and staff and activate each role', async () => {
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    const student = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ firstName: 'Élève', lastName: 'Import', gender: 'M', birthDate: '2011-03-20', matricule: 'BULK-ELV-' + suffix });
    expect(student.status).toBe(201);

    const parentEmail = `parent.bulk.${suffix.toLowerCase()}@test.schoolhait.ht`;
    const parentBatch = await request(app)
      .post('/api/guardians/bulk-import')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ rows: [{
        fullName: 'Parent Import Test', email: parentEmail, phone: '+50930000021',
        relationship: 'Mère', studentMatricules: [student.body.matricule],
        isPrimary: true, isFinancial: true, emergencyContact: true,
      }] });
    expect(parentBatch.status).toBe(201);
    expect(parentBatch.body.imported).toBe(1);
    const parentCode = parentBatch.body.guardians[0].activationCode;
    expect(parentCode).toBeTruthy();

    const parentActivation = await request(app).post('/api/auth/activate').send({
      code: parentCode, identifier: parentEmail, password: 'ParentBulk2026!Pass',
    });
    expect(parentActivation.status).toBe(201);
    expect(parentActivation.body.user.role).toBe('PARENT');

    const [guardianRecord] = await db.select().from(guardians)
      .where(eq(guardians.userId, parentActivation.body.user.id)).limit(1);
    expect(guardianRecord).toBeDefined();

    const teacherEmail = `teacher.bulk.${suffix.toLowerCase()}@test.schoolhait.ht`;
    const staffEmail = `staff.bulk.${suffix.toLowerCase()}@test.schoolhait.ht`;
    const teacherBatch = await request(app)
      .post('/api/personnel/bulk-import')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ role: 'PROFESSEUR', rows: [{
        matricule: 'BULK-TCH-' + suffix, firstName: 'Marie', lastName: 'Professeur',
        gender: 'F', email: teacherEmail, phone: '+50930000022',
        functionTitle: 'Professeur', departmentName: 'Pédagogie',
        contractType: 'CDI', contractStartDate: '2026-09-01', specialty: 'Mathématiques',
      }] });
    expect(teacherBatch.status).toBe(201);
    expect(teacherBatch.body.imported).toBe(1);
    const teacherActivation = await request(app).post('/api/auth/activate').send({
      code: teacherBatch.body.personnel[0].activationCode,
      identifier: teacherEmail, password: 'TeacherBulk2026!Pass',
    });
    expect(teacherActivation.status).toBe(201);
    expect(teacherActivation.body.user.role).toBe('PROFESSEUR');

    const staffBatch = await request(app)
      .post('/api/personnel/bulk-import')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ role: 'ADMINISTRATION', rows: [{
        matricule: 'BULK-PER-' + suffix, firstName: 'Jean', lastName: 'Administratif',
        gender: 'M', email: staffEmail, phone: '+50930000023',
        functionTitle: 'Secrétaire', departmentName: 'Administration',
        contractType: 'CDI', contractStartDate: '2026-09-01',
      }] });
    expect(staffBatch.status).toBe(201);
    expect(staffBatch.body.imported).toBe(1);
    const staffActivation = await request(app).post('/api/auth/activate').send({
      code: staffBatch.body.personnel[0].activationCode,
      identifier: staffEmail, password: 'StaffBulk2026!Pass',
    });
    expect(staffActivation.status).toBe(201);
    expect(staffActivation.body.user.role).toBe('ADMINISTRATION');

    const [teacherRecord] = await db.select().from(teachers)
      .where(eq(teachers.matricule, 'BULK-TCH-' + suffix)).limit(1);
    expect(teacherRecord.userId).toBe(teacherActivation.body.user.id);
    const [staffRecord] = await db.select().from(personnel)
      .where(eq(personnel.matricule, 'BULK-PER-' + suffix)).limit(1);
    expect(staffRecord.userId).toBe(staffActivation.body.user.id);
  });

});
