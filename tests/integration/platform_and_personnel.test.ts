import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, platformIdentities, platformPermissions, schoolRequests, personnel, personnelPermissions, activationCodes } from '../../src/db/schema.ts';
import { hashPassword, createSession } from '../../src/server/auth.ts';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';

describe('Platform Admin & Personnel Module Full-Lifecycle Tests', () => {
  let app: any;
  let platformAdminUser: any;
  let platformAdminSessionToken: string;
  let directionUser: any;
  let directionSessionToken: string;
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
      'platform.personnel.read',
      'platform.personnel.manage',
      'platform.support.manage',
      'platform.reports.read',
      'platform.audit.read',
      'platform.security.manage',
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
  });

  it('5. Direction activates their account using the generated invitation code and sets their own password', async () => {
    const activateRes = await request(app)
      .post('/api/auth/activate')
      .send({
        code: generatedDirectionCode,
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
    directionSessionToken = await createSession(directionUser);

    // Verify single-use token cannot be reused
    const reuseRes = await request(app)
      .post('/api/auth/activate')
      .send({
        code: generatedDirectionCode,
        password: 'AnotherPassword123!',
      });

    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error).toContain('déjà été utilisé');
  });

  it('6. Direction can manage personnel: create teacher, configure permissions, and generate staff invitation', async () => {
    // Create new personnel (Teacher)
    const createStaffRes = await request(app)
      .post('/api/direction/personnel')
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        matricule: 'ENS-MATH-01',
        firstName: 'Pierre',
        lastName: 'Casimir',
        gender: 'M',
        email: 'p.casimir@sainterose.edu.ht',
        phone: '+50938880011',
        functionTitle: 'Professeur',
        departmentName: 'Pédagogie',
        contractType: 'CDI',
        salary: '45000.00',
        specialty: 'Mathématiques & Physique',
      });

    expect(createStaffRes.status).toBe(201);
    expect(createStaffRes.body.success).toBe(true);
    const personnelId = createStaffRes.body.personnelId;

    // Verify personnel detail
    const detailRes = await request(app)
      .get(`/api/direction/personnel/${personnelId}`)
      .set('Authorization', `Bearer ${directionSessionToken}`);

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.personnel.matricule).toBe('ENS-MATH-01');
    expect(detailRes.body.teacher).toBeDefined();

    // Assign functional permissions
    const permRes = await request(app)
      .post(`/api/direction/personnel/${personnelId}/permissions`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({
        permissions: ['academic.grades.manage', 'academic.attendance.take'],
      });

    expect(permRes.status).toBe(200);
    expect(permRes.body.success).toBe(true);

    // Generate single-use invitation for the staff member
    const inviteRes = await request(app)
      .post(`/api/direction/personnel/${personnelId}/invitation`)
      .set('Authorization', `Bearer ${directionSessionToken}`);

    expect(inviteRes.status).toBe(200);
    expect(inviteRes.body.invitation).toBeDefined();
    expect(inviteRes.body.invitation.rawCode).toMatch(/^PERS-/);

    // Suspend personnel
    const suspendRes = await request(app)
      .post(`/api/direction/personnel/${personnelId}/suspend`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ reason: 'Congé prolongé' });

    expect(suspendRes.status).toBe(200);

    const suspendedDetail = await db.select().from(personnel).where(eq(personnel.id, personnelId));
    expect(suspendedDetail[0].status).toBe('SUSPENDED');
  });
  it('7. Confidential school records require explicit active personnel permissions', async () => {
    const directionPersonnelId = 'pers_dir_' + crypto.randomUUID().slice(0, 8);
    await db.insert(personnel).values({
      id: directionPersonnelId,
      organizationId: approvedOrgId,
      userId: null,
      matricule: 'DIR-CONF-' + crypto.randomUUID().slice(0, 6),
      firstName: 'Direction',
      lastName: 'Confidentielle',
      gender: 'M',
      functionTitle: 'Direction',
      contractType: 'CDI',
      status: 'ACTIVE',
    });

    const linkAccount = await request(app)
      .post(`/api/direction/personnel/${directionPersonnelId}/link-account`)
      .set('Authorization', `Bearer ${directionSessionToken}`)
      .send({ email: directionUser.email });
    expect(linkAccount.status).toBe(200);

    const deniedHealth = await request(app)
      .get('/api/operations/health')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedHealth.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission: 'student.health.read',
      grantedByUserId: directionUser.id,
    });

    const allowedHealth = await request(app)
      .get('/api/operations/health')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedHealth.status).toBe(200);
    expect(Array.isArray(allowedHealth.body)).toBe(true);

    const deniedDiscipline = await request(app)
      .get('/api/operations/discipline')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedDiscipline.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission: 'student.discipline.read',
      grantedByUserId: directionUser.id,
    });

    const allowedDiscipline = await request(app)
      .get('/api/operations/discipline')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedDiscipline.status).toBe(200);

    const deniedPayroll = await request(app)
      .get('/api/operations/hr/payroll')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedPayroll.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission: 'hr.payroll.read',
      grantedByUserId: directionUser.id,
    });

    const allowedPayroll = await request(app)
      .get('/api/operations/hr/payroll')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedPayroll.status).toBe(200);
    expect(Array.isArray(allowedPayroll.body)).toBe(true);

    const deniedHrList = await request(app)
      .get('/api/operations/hr/employees')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(deniedHrList.status).toBe(403);

    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId: approvedOrgId,
      personnelId: directionPersonnelId,
      permission: 'hr.records.read',
      grantedByUserId: directionUser.id,
    });

    const allowedHrList = await request(app)
      .get('/api/operations/hr/employees')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(allowedHrList.status).toBe(200);
    expect(Array.isArray(allowedHrList.body)).toBe(true);
    expect(allowedHrList.body.every((row: any) => !Object.prototype.hasOwnProperty.call(row, 'baseSalary'))).toBe(true);

    const generalPersonnelList = await request(app)
      .get('/api/personnel')
      .set('Authorization', `Bearer ${directionSessionToken}`);
    expect(generalPersonnelList.status).toBe(200);
    const safePersonnel = generalPersonnelList.body.find((row: any) => row.id === directionPersonnelId);
    expect(safePersonnel).toBeDefined();
    expect(safePersonnel).not.toHaveProperty('salary');
    expect(safePersonnel).not.toHaveProperty('nationalId');
    expect(safePersonnel).not.toHaveProperty('address');
  });

});
