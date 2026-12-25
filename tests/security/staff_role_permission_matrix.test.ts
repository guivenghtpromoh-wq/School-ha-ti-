import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  users,
  personnel,
  personnelPermissions,
  sessions,
} from '../../src/db/schema.ts';
import { createExpressApp } from '../../server.ts';
import { createSession } from '../../src/server/auth.ts';
import {
  requirePersonnelPermission,
  requireOperationalPermission,
  requireFinanceStaffPermission,
  requireStudentDirectoryPermission,
  requireDocumentDirectoryPermission,
  requireDocumentUploadPermission,
} from '../../src/server/auth.ts';

type SchoolRole =
  | 'DIRECTION'
  | 'ADMINISTRATION'
  | 'COMPTABILITE'
  | 'RH'
  | 'SERVICES_SCOLAIRES'
  | 'PROFESSEUR'
  | 'ELEVE'
  | 'PARENT';

const roles: SchoolRole[] = [
  'DIRECTION',
  'ADMINISTRATION',
  'COMPTABILITE',
  'RH',
  'SERVICES_SCOLAIRES',
  'PROFESSEUR',
  'ELEVE',
  'PARENT',
];

describe('School role permission matrix — all eight school spaces', () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const organizationId = `org_role_matrix_${suffix}`;
  const userByRole = new Map<SchoolRole, any>();
  const permissionIds: string[] = [];
  const personnelIds: string[] = [];
  const userIds: string[] = [];
  let app: any;
  let accountingToken = '';

  const grants: Partial<Record<SchoolRole, string[]>> = {
    ADMINISTRATION: ['students.read', 'documents.read', 'documents.manage'],
    COMPTABILITE: ['finance.cash.read'],
    RH: ['hr.records.read', 'hr.payroll.read'],
    SERVICES_SCOLAIRES: ['transport.read', 'library.read'],
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: organizationId,
      name: 'Établissement — matrice des permissions',
      code: `RM-${suffix.toUpperCase()}`,
      status: 'ACTIVE',
    });

    for (const role of roles) {
      const userId = `usr_${role.toLowerCase()}_${suffix}`;
      userIds.push(userId);
      const user = {
        id: userId,
        organizationId,
        institutionalId: userId,
        email: `${role.toLowerCase()}-${suffix}@test.ht`,
        role,
        scope: 'SCHOOL',
        fullName: `Test ${role}`,
        phone: '',
        avatarUrl: '',
        isActive: true,
      };
      userByRole.set(role, user);
      await db.insert(users).values({
        id: userId,
        organizationId,
        institutionalId: userId,
        email: user.email,
        passwordHash: 'test-hash',
        role,
        fullName: user.fullName,
        isActive: true,
      });

      if (['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'].includes(role)) {
        const personnelId = `per_${role.toLowerCase()}_${suffix}`;
        personnelIds.push(personnelId);
        await db.insert(personnel).values({
          id: personnelId,
          organizationId,
          userId,
          matricule: `M-${role}-${suffix}`,
          firstName: 'Test',
          lastName: role,
          gender: 'N',
          functionTitle: role,
          departmentName: 'Test',
          contractType: 'CDI',
          status: 'ACTIVE',
        });

        for (const permission of grants[role] || []) {
          const id = `perm_${role.toLowerCase()}_${permission.replace(/[^a-z0-9]/gi, '_')}_${suffix}`;
          permissionIds.push(id);
          await db.insert(personnelPermissions).values({
            id,
            organizationId,
            personnelId,
            permission,
            grantedByUserId: userId,
          });
        }
      }
    }
    accountingToken = await createSession(userByRole.get('COMPTABILITE'));
  });

  async function evaluate(
    middleware: any,
    user: any,
  ): Promise<{ status: number; body: any; nextCalled: boolean }> {
    const response: any = {
      statusCode: 200,
      body: undefined,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: any) {
        this.body = body;
        return this;
      },
    };
    let nextCalled = false;
    await middleware({ user } as any, response, () => {
      nextCalled = true;
    });
    return { status: response.statusCode, body: response.body, nextCalled };
  }

  it('requires an explicit personnel grant for confidential HR data, including Direction', async () => {
    for (const role of roles) {
      const result = await evaluate(requirePersonnelPermission('hr.records.read'), userByRole.get(role));
      expect(result.nextCalled, role).toBe(role === 'RH');
      if (role !== 'RH') expect(result.status, role).toBe(403);
    }
  });

  it('requires the exact operational grant for Direction and staff roles', async () => {
    for (const role of roles) {
      const result = await evaluate(requireOperationalPermission('transport.read'), userByRole.get(role));
      expect(result.nextCalled, role).toBe(role === 'SERVICES_SCOLAIRES');
      if (role !== 'SERVICES_SCOLAIRES') expect(result.status, role).toBe(403);
    }
  });

  it('keeps finance access with explicit accounting grants and object-scoped family roles', async () => {
    for (const role of roles) {
      const result = await evaluate(requireFinanceStaffPermission('finance.cash.read'), userByRole.get(role));
      const expected = ['COMPTABILITE', 'ELEVE', 'PARENT'].includes(role);
      expect(result.nextCalled, role).toBe(expected);
      if (!expected) expect(result.status, role).toBe(403);
    }
  });

  it('allows Direction operational and document actions only after an explicit active grant', async () => {
    const director = userByRole.get('DIRECTION')!;
    const personnelId = `per_direction_${suffix}`;
    const createdPermissionIds: string[] = [];
    for (const permission of ['transport.read', 'documents.manage']) {
      const permissionId = `perm_direction_${permission.replace(/[^a-z0-9]/gi, '_')}_${suffix}`;
      permissionIds.push(permissionId);
      createdPermissionIds.push(permissionId);
      await db.insert(personnelPermissions).values({
        id: permissionId,
        organizationId,
        personnelId,
        permission,
        grantedByUserId: director.id,
      });
    }

    const transport = await evaluate(requireOperationalPermission('transport.read'), director);
    expect(transport.nextCalled).toBe(true);

    const upload = await evaluate(requireDocumentUploadPermission('documents.manage'), director);
    expect(upload.nextCalled).toBe(true);

    for (const permissionId of createdPermissionIds) {
      await db.delete(personnelPermissions).where(eq(personnelPermissions.id, permissionId));
    }
  });

  it('requires the invoice-read capability before accounting staff can list installment plans', async () => {
    const denied = await request(app)
      .get('/api/finance/installments')
      .set('Authorization', `Bearer ${accountingToken}`);
    expect(denied.status).toBe(403);

    const permissionId = `perm_accounting_invoice_read_${suffix}`;
    permissionIds.push(permissionId);
    const accountingUser = userByRole.get('COMPTABILITE');
    const personnelId = `per_comptabilite_${suffix}`;
    await db.insert(personnelPermissions).values({
      id: permissionId,
      organizationId,
      personnelId,
      permission: 'finance.invoices.read',
      grantedByUserId: accountingUser.id,
    });

    const allowed = await request(app)
      .get('/api/finance/installments')
      .set('Authorization', `Bearer ${accountingToken}`);
    expect(allowed.status).toBe(200);
    expect(Array.isArray(allowed.body)).toBe(true);
  });

  it('requires an explicit directory grant for Administration while preserving academic owner roles', async () => {
    for (const role of roles) {
      const result = await evaluate(requireStudentDirectoryPermission('students.read'), userByRole.get(role));
      const expected = ['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role);
      expect(result.nextCalled, role).toBe(expected);
      if (!expected) expect(result.status, role).toBe(403);
    }
  });

  it('restricts document reads and uploads by role and explicit staff permissions', async () => {
    for (const role of roles) {
      const read = await evaluate(requireDocumentDirectoryPermission('documents.read'), userByRole.get(role));
      const upload = await evaluate(requireDocumentUploadPermission('documents.manage'), userByRole.get(role));
      const readExpected = ['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role);
      const uploadExpected = ['ADMINISTRATION', 'PROFESSEUR'].includes(role);
      expect(read.nextCalled, `${role} document read`).toBe(readExpected);
      expect(upload.nextCalled, `${role} document upload`).toBe(uploadExpected);
      if (!readExpected) expect(read.status, `${role} document read`).toBe(403);
      if (!uploadExpected) expect(upload.status, `${role} document upload`).toBe(403);
    }
  });

  it('rejects platform-scoped identities from school personnel and operational guards', async () => {
    const platformUser = {
      id: `platform_${suffix}`,
      organizationId: null,
      role: null,
      scope: 'PLATFORM',
    };
    for (const guard of [
      requirePersonnelPermission('hr.records.read'),
      requireOperationalPermission('transport.read'),
      requireFinanceStaffPermission('finance.cash.read'),
      requireStudentDirectoryPermission('students.read'),
      requireDocumentDirectoryPermission('documents.read'),
      requireDocumentUploadPermission('documents.manage'),
    ]) {
      const result = await evaluate(guard, platformUser);
      expect(result.nextCalled).toBe(false);
      expect(result.status).toBe(403);
    }
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.organizationId, organizationId));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, organizationId));
    await db.delete(personnel).where(eq(personnel.organizationId, organizationId));
    await db.delete(users).where(eq(users.organizationId, organizationId));
    await db.delete(organizations).where(and(eq(organizations.id, organizationId)));
  });
});
