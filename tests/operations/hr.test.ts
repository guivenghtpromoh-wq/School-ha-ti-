import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, personnel, personnelPermissions,
  hrEmployees, hrContracts, hrLeaves, hrPayroll, personnelHistory,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('School HR workflows (Phase 6 — RH et opérations)', () => {
  let app: any;
  let directionToken: string;
  let reviewerToken: string;
  let employeeToken: string;
  let lateAccountToken: string;
  const orgA = 'org_hr_p5_a';
  const orgB = 'org_hr_p5_b';
  const directionId = 'usr_hr_p5_direction';
  const reviewerId = 'usr_hr_p5_reviewer';
  const employeeUserId = 'usr_hr_p5_employee';
  const secondEmployeeUserId = 'usr_hr_p5_employee_2';
  const thirdEmployeeUserId = 'usr_hr_p5_employee_3';
  const fourthEmployeeUserId = 'usr_hr_p5_employee_4';
  const fifthEmployeeUserId = 'usr_hr_p5_employee_5';
  const noLoginPersonnelId = 'personnel_hr_p5_no_login';
  const lateAccountUserId = 'usr_hr_p5_late_account';
  const foreignEmployeeUserId = 'usr_hr_p5_foreign';
  const foreignEmployeeId = 'hr_p5_foreign_employee';
  const csrf = 'csrf_hr_p5_test';

  const auth = (token: string) => {
    const apply = (test: any) => test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any) => apply(request(app).post(path).send(body)),
      patch: (path: string, body: any) => apply(request(app).patch(path).send(body)),
    };
  };
  const direction = () => auth(directionToken);
  const reviewer = () => auth(reviewerToken);

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'HR School A', code: 'HRA', status: 'ACTIVE' },
      { id: orgB, name: 'HR School B', code: 'HRB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: 'DIR-HRA', email: 'direction.hr.p5@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction RH A', isActive: true },
      { id: reviewerId, organizationId: orgA, institutionalId: 'RH-HRA', email: 'reviewer.hr.p5@test.ht', passwordHash: 'test', role: 'RH', fullName: 'Responsable RH A', isActive: true },
      { id: employeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-1', email: 'employee.hr.p5@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Employé RH A', isActive: true },
      { id: secondEmployeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-2', email: 'employee2.hr.p5@test.ht', passwordHash: 'test', role: 'ADMINISTRATION', fullName: 'Deuxième employé RH A', isActive: true },
      { id: thirdEmployeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-3', email: 'employee3.hr.p5@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Troisième employé RH A', isActive: true },
      { id: fourthEmployeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-4', email: 'employee4.hr.p5@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Quatrième employé RH A', isActive: true },
      { id: fifthEmployeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-5', email: 'employee5.hr.p5@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Cinquième employé RH A', isActive: true },
      { id: lateAccountUserId, organizationId: orgA, institutionalId: 'EMP-HRA-LATE', email: 'late.account.hr.p5@test.ht', passwordHash: 'test', role: 'ADMINISTRATION', fullName: 'Compte lié après création RH', isActive: true },
      { id: foreignEmployeeUserId, organizationId: orgB, institutionalId: 'EMP-HRB-1', email: 'foreign.employee.hr.p5@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Employé RH B', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(personnel).values([
      { id: 'personnel_hr_p5_direction', organizationId: orgA, userId: directionId, matricule: 'P-DIR-HRA', firstName: 'Direction', lastName: 'RH', gender: 'M', functionTitle: 'Direction', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_reviewer', organizationId: orgA, userId: reviewerId, matricule: 'P-RH-HRA', firstName: 'Responsable', lastName: 'RH', gender: 'F', functionTitle: 'Responsable RH', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_employee', organizationId: orgA, userId: employeeUserId, matricule: 'EMP-001', firstName: 'Employé', lastName: 'RH A', gender: 'M', functionTitle: 'Professeur', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_employee_2', organizationId: orgA, userId: secondEmployeeUserId, matricule: 'EMP-002', firstName: 'Deuxième', lastName: 'Employé', gender: 'M', functionTitle: 'Administration', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_employee_3', organizationId: orgA, userId: thirdEmployeeUserId, matricule: 'EMP-003', firstName: 'Troisième', lastName: 'Employé', gender: 'M', functionTitle: 'Professeur', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_employee_4', organizationId: orgA, userId: fourthEmployeeUserId, matricule: 'EMP-004', firstName: 'Quatrième', lastName: 'Employé', gender: 'M', functionTitle: 'Professeur', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_employee_5', organizationId: orgA, userId: fifthEmployeeUserId, matricule: 'EMP-005', firstName: 'Cinquième', lastName: 'Employé', gender: 'M', functionTitle: 'Professeur', status: 'ACTIVE' },
      { id: noLoginPersonnelId, organizationId: orgA, userId: null, matricule: 'EMP-NOLOGIN', firstName: 'Sans', lastName: 'Compte', gender: 'F', functionTitle: 'Secrétariat', status: 'ACTIVE' },
      { id: 'personnel_hr_p5_foreign', organizationId: orgB, userId: foreignEmployeeUserId, matricule: 'EMP-B-001', firstName: 'Employé', lastName: 'RH B', gender: 'M', functionTitle: 'Professeur', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(hrEmployees).values({
      id: foreignEmployeeId, organizationId: orgB, userId: foreignEmployeeUserId,
      personnelId: 'personnel_hr_p5_foreign', matricule: 'EMP-B-001',
      department: 'Pédagogie', position: 'Professeur', hireDate: '2026-01-01',
      baseSalary: '45000.00', status: 'ACTIVE',
    }).onConflictDoNothing();
    const permissions = ['hr.records.read', 'hr.records.manage', 'hr.payroll.read', 'hr.payroll.manage'];
    await db.insert(personnelPermissions).values(
      [directionId, reviewerId].flatMap((userId) => permissions.map((permission) => ({
        id: `perm_hr_p5_${userId}_${permission.replaceAll('.', '_')}`,
        organizationId: orgA,
        personnelId: userId === directionId ? 'personnel_hr_p5_direction' : 'personnel_hr_p5_reviewer',
        permission,
        grantedByUserId: directionId,
      }))),
    ).onConflictDoNothing();
    directionToken = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-HRA',
      email: 'direction.hr.p5@test.ht', role: 'DIRECTION', fullName: 'Direction RH A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    reviewerToken = await createSession({
      id: reviewerId, organizationId: orgA, institutionalId: 'RH-HRA',
      email: 'reviewer.hr.p5@test.ht', role: 'RH', fullName: 'Responsable RH A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    employeeToken = await createSession({
      id: employeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-1',
      email: 'employee.hr.p5@test.ht', role: 'PROFESSEUR', fullName: 'Employé RH A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    await createSession({
      id: secondEmployeeUserId, organizationId: orgA, institutionalId: 'EMP-HRA-2',
      email: 'employee2.hr.p5@test.ht', role: 'ADMINISTRATION', fullName: 'Deuxième employé RH A',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(sessions).where(eq(sessions.userId, reviewerId));
    await db.delete(sessions).where(eq(sessions.userId, employeeUserId));
    await db.delete(sessions).where(eq(sessions.userId, secondEmployeeUserId));
    await db.delete(sessions).where(eq(sessions.userId, lateAccountUserId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, reviewerId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, lateAccountUserId));
    await db.delete(hrPayroll).where(eq(hrPayroll.organizationId, orgA));
    await db.delete(hrLeaves).where(eq(hrLeaves.organizationId, orgA));
    await db.delete(hrContracts).where(eq(hrContracts.organizationId, orgA));
    await db.delete(hrEmployees).where(eq(hrEmployees.organizationId, orgA));
    await db.delete(hrEmployees).where(eq(hrEmployees.organizationId, orgB));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnelHistory).where(eq(personnelHistory.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgB));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(users).where(eq(users.id, reviewerId));
    await db.delete(users).where(eq(users.id, employeeUserId));
    await db.delete(users).where(eq(users.id, secondEmployeeUserId));
    await db.delete(users).where(eq(users.id, thirdEmployeeUserId));
    await db.delete(users).where(eq(users.id, fourthEmployeeUserId));
    await db.delete(users).where(eq(users.id, fifthEmployeeUserId));
    await db.delete(users).where(eq(users.id, lateAccountUserId));
    await db.delete(users).where(eq(users.id, foreignEmployeeUserId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  const createEmployee = async (userId = employeeUserId, matricule = 'EMP-001') =>
    direction().post('/api/operations/hr/employees', {
      userId, matricule, department: 'Pédagogie', position: 'Professeur',
      hireDate: '2026-01-05', baseSalary: 45000,
    });

  it('denies HR records to users without an HR role and explicit permission', async () => {
    const denied = await auth(employeeToken).get('/api/operations/hr/employees');
    expect(denied.status).toBe(403);
  });

  it('prevents duplicate employee accounts and case-insensitive matricules', async () => {
    const first = await createEmployee();
    expect(first.status).toBe(201);
    expect(first.body.personnelId).toBe('personnel_hr_p5_employee');
    const employeeList = await direction().get('/api/operations/hr/employees');
    expect(employeeList.status).toBe(200);
    expect(employeeList.body.find((row: any) => row.id === first.body.id)?.firstName).toBe('Employé');
    expect(employeeList.body.some((row: any) => row.id === foreignEmployeeId)).toBe(false);
    const foreignContract = await direction().post('/api/operations/hr/contracts', {
      employeeId: foreignEmployeeId, contractType: 'CDI', startDate: '2026-01-01',
    });
    expect(foreignContract.status).toBe(400);
    const duplicateAccount = await createEmployee(employeeUserId, 'EMP-002');
    expect(duplicateAccount.status).toBe(400);
    const duplicateMatricule = await createEmployee(secondEmployeeUserId, 'emp-001');
    expect(duplicateMatricule.status).toBe(400);
  });

  it('enforces employee lifecycle and keeps ended records terminal', async () => {
    const created = await createEmployee(secondEmployeeUserId, 'EMP-002');
    expect(created.status).toBe(201);
    const suspended = await direction().patch(`/api/operations/hr/employees/${created.body.id}/status`, { status: 'SUSPENDED' });
    expect(suspended.status).toBe(200);
    const afterSuspension = await direction().get('/api/operations/hr/employees');
    expect(afterSuspension.body.find((row: any) => row.id === created.body.id)?.status).toBe('SUSPENDED');
    const [suspendedStaff] = await db.select({ status: personnel.status }).from(personnel)
      .where(eq(personnel.id, 'personnel_hr_p5_employee_2'));
    const [suspendedUser] = await db.select({ isActive: users.isActive }).from(users)
      .where(eq(users.id, secondEmployeeUserId));
    expect(suspendedStaff.status).toBe('SUSPENDED');
    expect(suspendedUser.isActive).toBe(false);
    const [revokedSession] = await db.select({ isRevoked: sessions.isRevoked }).from(sessions)
      .where(eq(sessions.userId, secondEmployeeUserId));
    expect(revokedSession.isRevoked).toBe(true);
    const reactivated = await direction().patch(`/api/operations/hr/employees/${created.body.id}/status`, { status: 'ACTIVE' });
    expect(reactivated.status).toBe(200);
    const [activeStaff] = await db.select({ status: personnel.status }).from(personnel)
      .where(eq(personnel.id, 'personnel_hr_p5_employee_2'));
    const [activeUser] = await db.select({ isActive: users.isActive }).from(users)
      .where(eq(users.id, secondEmployeeUserId));
    expect(activeStaff.status).toBe('ACTIVE');
    expect(activeUser.isActive).toBe(true);
    const [stillRevokedSession] = await db.select({ isRevoked: sessions.isRevoked }).from(sessions)
      .where(eq(sessions.userId, secondEmployeeUserId));
    expect(stillRevokedSession.isRevoked).toBe(true);
    const afterReactivation = await direction().get('/api/operations/hr/employees');
    expect(afterReactivation.body.find((row: any) => row.id === created.body.id)?.status).toBe('ACTIVE');
    const contract = await direction().post('/api/operations/hr/contracts', {
      employeeId: created.body.id, contractType: 'CDI', startDate: '2026-01-01',
    });
    expect(contract.status).toBe(201);
    const leave = await direction().post('/api/operations/hr/leaves', {
      employeeId: created.body.id, leaveType: 'ANNUAL',
      startDate: '2026-11-01', endDate: '2026-11-05', reason: 'Congé avant fin de contrat',
    });
    expect(leave.status).toBe(201);
    const ended = await direction().patch(`/api/operations/hr/employees/${created.body.id}/status`, { status: 'ENDED' });
    expect(ended.status).toBe(200);
    const [archivedStaff] = await db.select({ status: personnel.status }).from(personnel)
      .where(eq(personnel.id, 'personnel_hr_p5_employee_2'));
    const [disabledUser] = await db.select({ isActive: users.isActive }).from(users)
      .where(eq(users.id, secondEmployeeUserId));
    expect(archivedStaff.status).toBe('ARCHIVED');
    expect(disabledUser.isActive).toBe(false);
    const lifecycleHistory = await db.select({ action: personnelHistory.action }).from(personnelHistory)
      .where(eq(personnelHistory.personnelId, 'personnel_hr_p5_employee_2'));
    expect(lifecycleHistory.map((entry: any) => entry.action)).toEqual(expect.arrayContaining(['SUSPENDED', 'REACTIVATED', 'ARCHIVED']));
    const [closedContract] = await db.select({ status: hrContracts.status }).from(hrContracts)
      .where(eq(hrContracts.id, contract.body.id));
    const [rejectedLeave] = await db.select({ status: hrLeaves.status }).from(hrLeaves)
      .where(eq(hrLeaves.id, leave.body.id));
    expect(closedContract.status).toBe('TERMINATED');
    expect(rejectedLeave.status).toBe('REJECTED');
    const reopened = await direction().patch(`/api/operations/hr/employees/${created.body.id}/status`, { status: 'ACTIVE' });
    expect(reopened.status).toBe(409);
    const archivedReactivation = await direction().post('/api/direction/personnel/personnel_hr_p5_employee_2/reactivate', {});
    expect(archivedReactivation.status).toBe(409);
    const archivedSuspension = await direction().post('/api/direction/personnel/personnel_hr_p5_employee_2/suspend', { reason: 'Ne pas suspendre un dossier terminé' });
    expect(archivedSuspension.status).toBe(409);
  });

  it('rejects overlapping active contracts and supports terminal contract closure', async () => {
    const employee = await createEmployee(thirdEmployeeUserId, 'EMP-003');
    expect(employee.status).toBe(201);
    const first = await direction().post('/api/operations/hr/contracts', {
      employeeId: employee.body.id, contractType: 'CDD', startDate: '2026-01-01', endDate: '2026-06-30',
    });
    expect(first.status).toBe(201);
    const overlap = await direction().post('/api/operations/hr/contracts', {
      employeeId: employee.body.id, contractType: 'VACATION', startDate: '2026-05-01', endDate: '2026-08-31',
    });
    expect(overlap.status).toBe(400);
    const closed = await direction().patch(`/api/operations/hr/contracts/${first.body.id}/status`, { status: 'TERMINATED' });
    expect(closed.status).toBe(200);
    const second = await direction().post('/api/operations/hr/contracts', {
      employeeId: employee.body.id, contractType: 'CDD', startDate: '2026-07-01', endDate: '2026-12-31',
    });
    expect(second.status).toBe(201);
    const future = await direction().post('/api/operations/hr/contracts', {
      employeeId: employee.body.id, contractType: 'CDD', startDate: '2027-01-01', endDate: '2027-12-31',
    });
    expect(future.status).toBe(201);
    const prematureExpiry = await direction().patch(`/api/operations/hr/contracts/${future.body.id}/status`, { status: 'EXPIRED' });
    expect(prematureExpiry.status).toBe(400);
    const reopen = await direction().patch(`/api/operations/hr/contracts/${first.body.id}/status`, { status: 'EXPIRED' });
    expect(reopen.status).toBe(409);
  });

  it('rejects overlapping pending or approved leave requests', async () => {
    const employee = await createEmployee(fourthEmployeeUserId, 'EMP-004');
    expect(employee.status).toBe(201);
    const first = await direction().post('/api/operations/hr/leaves', {
      employeeId: employee.body.id, leaveType: 'ANNUAL',
      startDate: '2026-08-10', endDate: '2026-08-20', reason: 'Congé annuel',
    });
    expect(first.status).toBe(201);
    const overlap = await direction().post('/api/operations/hr/leaves', {
      employeeId: employee.body.id, leaveType: 'SPECIAL',
      startDate: '2026-08-18', endDate: '2026-08-22', reason: 'Chevauchement',
    });
    expect(overlap.status).toBe(400);
    const suspended = await direction().patch(`/api/operations/hr/employees/${employee.body.id}/status`, { status: 'SUSPENDED' });
    expect(suspended.status).toBe(200);
    const blockedApproval = await reviewer().patch(`/api/operations/hr/leaves/${first.body.id}/status`, { status: 'APPROVED' });
    expect(blockedApproval.status).toBe(409);
    const reactivated = await direction().patch(`/api/operations/hr/employees/${employee.body.id}/status`, { status: 'ACTIVE' });
    expect(reactivated.status).toBe(200);
    const selfApproval = await direction().patch(`/api/operations/hr/leaves/${first.body.id}/status`, { status: 'APPROVED' });
    expect(selfApproval.status).toBe(403);
    const approved = await reviewer().patch(`/api/operations/hr/leaves/${first.body.id}/status`, { status: 'APPROVED' });
    expect(approved.status).toBe(200);
    expect(approved.body.decidedByUserId).toBe(reviewerId);
    expect(approved.body.approvedByUserId).toBe(reviewerId);
    const overlapApproved = await direction().post('/api/operations/hr/leaves', {
      employeeId: employee.body.id, leaveType: 'SPECIAL',
      startDate: '2026-08-18', endDate: '2026-08-22', reason: 'Chevauchement après approbation',
    });
    expect(overlapApproved.status).toBe(400);
    const secondDecision = await reviewer().patch(`/api/operations/hr/leaves/${first.body.id}/status`, { status: 'REJECTED' });
    expect(secondDecision.status).toBe(409);
  });

  it('creates an HR dossier for an administrative staff member before account activation', async () => {
    const available = await direction().get('/api/operations/hr/personnel');
    expect(available.status).toBe(200);
    expect(available.body.some((row: any) => row.id === noLoginPersonnelId)).toBe(true);
    const created = await direction().post('/api/operations/hr/employees', {
      personnelId: noLoginPersonnelId, matricule: 'EMP-NOLOGIN',
      hireDate: '2026-02-01', baseSalary: 32000,
    });
    expect(created.status).toBe(201);
    expect(created.body.personnelId).toBe(noLoginPersonnelId);
    expect(created.body.userId).toBeNull();
    const listed = await direction().get('/api/operations/hr/employees');
    expect(listed.status).toBe(200);
    expect(listed.body.find((row: any) => row.id === created.body.id)?.employeeName).toBe('Sans Compte');
    const noLongerAvailable = await direction().get('/api/operations/hr/personnel');
    expect(noLongerAvailable.body.some((row: any) => row.id === noLoginPersonnelId)).toBe(false);
    const linked = await direction().post(`/api/direction/personnel/${noLoginPersonnelId}/link-account`, {
      email: 'late.account.hr.p5@test.ht',
    });
    expect(linked.status).toBe(200);
    const [linkedHrRecord] = await db.select({ userId: hrEmployees.userId }).from(hrEmployees)
      .where(eq(hrEmployees.personnelId, noLoginPersonnelId));
    expect(linkedHrRecord.userId).toBe(lateAccountUserId);
    lateAccountToken = await createSession({
      id: lateAccountUserId, organizationId: orgA, institutionalId: 'EMP-HRA-LATE',
      email: 'late.account.hr.p5@test.ht', role: 'ADMINISTRATION',
      fullName: 'Compte lié après création RH', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
    const payroll = await direction().post('/api/operations/hr/payroll', {
      employeeId: created.body.id, period: '2026-12', baseSalary: 32000,
    });
    expect(payroll.status).toBe(201);
    const approved = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/approve`, {});
    expect(approved.status).toBe(200);
    const paid = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/pay`, { paymentDate: '2026-12-18' });
    expect(paid.status).toBe(200);
    const payslips = await auth(lateAccountToken).get('/api/operations/hr/me/payslips');
    expect(payslips.status).toBe(200);
    expect(payslips.body).toHaveLength(1);
    expect(payslips.body[0].id).toBe(payroll.body.id);
  });

  it('requires independent payroll approval before payment and records the payment date', async () => {
    const employee = await createEmployee(fifthEmployeeUserId, 'EMP-005');
    expect(employee.status).toBe(201);
    const invalidPrecision = await direction().post('/api/operations/hr/payroll', {
      employeeId: employee.body.id, period: '2026-09', baseSalary: 45000.001, allowances: 1500, deductions: 500,
    });
    expect(invalidPrecision.status).toBe(400);
    const payroll = await direction().post('/api/operations/hr/payroll', {
      employeeId: employee.body.id, period: '2026-09', baseSalary: 45000, allowances: 1500, deductions: 500,
    });
    expect(payroll.status).toBe(201);
    const duplicatePayroll = await direction().post('/api/operations/hr/payroll', {
      employeeId: employee.body.id, period: '2026-09', baseSalary: 45000, allowances: 1500, deductions: 500,
    });
    expect(duplicatePayroll.status).toBe(400);
    expect(payroll.body.netSalary).toBe('46000.00');
    const defaultsPayroll = await direction().post('/api/operations/hr/payroll', {
      employeeId: employee.body.id, period: '2026-10', baseSalary: '', allowances: '', deductions: '',
    });
    expect(defaultsPayroll.status).toBe(201);
    expect(defaultsPayroll.body.netSalary).toBe('45000.00');
    const selfApproval = await direction().post(`/api/operations/hr/payroll/${payroll.body.id}/approve`, {});
    expect(selfApproval.status).toBe(403);
    const paidBeforeApproval = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/pay`, { paymentDate: '2026-09-30' });
    expect(paidBeforeApproval.status).toBe(409);
    const approved = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/approve`, {});
    expect(approved.status).toBe(200);
    const paid = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/pay`, { paymentDate: '2026-09-30' });
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.paymentDate).toBe('2026-09-30');
    expect(paid.body.paidByUserId).toBe(reviewerId);
    const duplicatePayment = await reviewer().post(`/api/operations/hr/payroll/${payroll.body.id}/pay`, { paymentDate: '2026-10-01' });
    expect(duplicatePayment.status).toBe(409);
  });
});
