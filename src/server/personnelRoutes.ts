import { unlink } from 'node:fs/promises';
import { Router, type Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/index.ts';
import {
  personnel,
  personnelFunctions,
  personnelDepartments,
  personnelPermissions,
  personnelPermissionRequests,
  personnelDocuments,
  personnelHistory,
  documents,
  teachers,
  users,
  sessions,
  activationCodes,
} from '../db/schema.ts';
import { eq, and, desc, sql, or, ilike, inArray, isNull, gt } from 'drizzle-orm';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
  requireSchoolPermission,
  requireOperationalPermission,
  requirePersonnelPermission,
  generateActivationCode,
} from './auth.ts';
import { logAudit } from './audit.ts';
import { getDocumentDownload } from './storage.ts';
import { z } from 'zod';

export const personnelRouter = Router();

// Validation Schemas
const personnelCreateSchema = z.object({
  matricule: z.string().min(2, 'Le matricule est requis.'),
  firstName: z.string().min(2, 'Le prénom est requis.'),
  lastName: z.string().min(2, 'Le nom de famille est requis.'),
  gender: z.enum(['M', 'F', 'N']),
  email: z.string().email('Email invalide.').optional().or(z.literal('')),
  phone: z.string().optional().default(''),
  nationalId: z.string().optional().default(''), // CIN ou NIF
  address: z.string().optional().default(''),
  functionTitle: z.string().min(2, 'La fonction est requise.'),
  departmentName: z.string().optional().default(''),
  // Contract classification is HR-sensitive and must be explicitly granted.
  contractType: z.enum(['CDI', 'CDD', 'TEMPORAIRE', 'VACATAIRE', 'STAGIAIRE']).optional(),
  contractStartDate: z.string().optional().default(''),
  contractEndDate: z.string().optional().default(''),
  notes: z.string().optional().default(''),
  // Teacher-specific if applicable
  specialty: z.string().optional().default(''),
});

const personnelUpdateSchema = z.object({
  firstName: z.string().min(2).optional(),
  lastName: z.string().min(2).optional(),
  gender: z.enum(['M', 'F', 'N']).optional(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional(),
  nationalId: z.string().optional(),
  address: z.string().optional(),
  functionTitle: z.string().min(2).optional(),
  departmentName: z.string().optional(),
  contractType: z.enum(['CDI', 'CDD', 'TEMPORAIRE', 'VACATAIRE', 'STAGIAIRE']).optional(),
  contractStartDate: z.string().optional(),
  contractEndDate: z.string().optional(),
  notes: z.string().optional(),
});

async function hasActivePersonnelPermission(organizationId: string, userId: string, permission: string): Promise<boolean> {
  const profiles = await db.select({ id: personnel.id }).from(personnel).where(and(
    eq(personnel.organizationId, organizationId),
    eq(personnel.userId, userId),
    eq(personnel.status, 'ACTIVE'),
  ));
  if (profiles.length !== 1) return false;
  const [grant] = await db.select({ id: personnelPermissions.id }).from(personnelPermissions).where(and(
    eq(personnelPermissions.organizationId, organizationId),
    eq(personnelPermissions.personnelId, profiles[0].id),
    eq(personnelPermissions.permission, permission),
    isNull(personnelPermissions.revokedAt),
    or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
  )).limit(1);
  return Boolean(grant);
}

// ============================================================
// 1. PERSONNEL LIST & DETAIL (Direction only)
// ============================================================

// List personnel of organization
personnelRouter.get(['/direction/personnel', '/personnel'], requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('personnel.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const { department, functionTitle, status, search } = req.query as Record<string, string>;

    const conditions = [eq(personnel.organizationId, orgId)];

    if (department && department !== 'ALL') {
      conditions.push(eq(personnel.departmentName, department));
    }
    if (functionTitle && functionTitle !== 'ALL') {
      conditions.push(eq(personnel.functionTitle, functionTitle));
    }
    if (status && status !== 'ALL') {
      conditions.push(eq(personnel.status, status as any));
    }
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push(
        or(
          ilike(personnel.firstName, q),
          ilike(personnel.lastName, q),
          ilike(personnel.matricule, q),
          ilike(personnel.email, q)
        ) as any
      );
    }

    const list = await db
      .select({
        id: personnel.id,
        organizationId: personnel.organizationId,
        userId: personnel.userId,
        matricule: personnel.matricule,
        firstName: personnel.firstName,
        lastName: personnel.lastName,
        gender: personnel.gender,
        email: personnel.email,
        phone: personnel.phone,
        functionTitle: personnel.functionTitle,
        departmentName: personnel.departmentName,
        status: personnel.status,
        createdAt: personnel.createdAt,
        updatedAt: personnel.updatedAt,
      })
      .from(personnel)
      .where(and(...conditions))
      .orderBy(desc(personnel.createdAt));

    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'PERSONNEL_SENSITIVE_LIST_VIEWED', entity: 'PERSONNEL', entityId: orgId, details: `Consultation de ${list.length} fiche(s) de personnel.` });
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get single personnel detail with full relations (documents, history, permissions, user status)
personnelRouter.get('/direction/personnel/:id', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('personnel.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;

    const staffList = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)))
      .limit(1);

    if (staffList.length === 0) {
      return res.status(404).json({ error: 'Membre du personnel introuvable.' });
    }
    const staff = staffList[0];

    // Sensitive relations are returned only when the current Director has
    // the corresponding active grant on their own personnel profile.
    const requesterProfiles = await db.select({ id: personnel.id }).from(personnel).where(and(
      eq(personnel.organizationId, orgId),
      eq(personnel.userId, req.user!.id),
      eq(personnel.status, 'ACTIVE'),
    ));
    const requesterProfile = requesterProfiles.length === 1 ? requesterProfiles[0] : null;
    const requesterGrants = requesterProfile
      ? await db.select({ permission: personnelPermissions.permission }).from(personnelPermissions).where(and(
          eq(personnelPermissions.organizationId, orgId),
          eq(personnelPermissions.personnelId, requesterProfile.id),
          isNull(personnelPermissions.revokedAt),
          or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
        ))
      : [];
    const hasGrant = (permission: string) => requesterGrants.some((grant) => grant.permission === permission);

    const docs = hasGrant('personnel.documents.read')
      ? await db.select().from(personnelDocuments)
          .where(and(eq(personnelDocuments.personnelId, id), eq(personnelDocuments.organizationId, orgId)))
          .orderBy(desc(personnelDocuments.createdAt))
      : [];
    const safeDocs = docs.map((doc) => ({
      ...doc,
      fileUrl: '/api/personnel-documents/' + doc.id + '/download',
    }));

    const history = hasGrant('personnel.history.read')
      ? await db.select({
          id: personnelHistory.id,
          action: personnelHistory.action,
          details: personnelHistory.details,
          createdAt: personnelHistory.createdAt,
          performedByUserId: personnelHistory.performedByUserId,
          authorName: users.fullName,
        }).from(personnelHistory)
          .leftJoin(users, and(eq(users.id, personnelHistory.performedByUserId), eq(users.organizationId, orgId), eq(personnelHistory.organizationId, orgId)))
          .where(and(eq(personnelHistory.personnelId, id), eq(personnelHistory.organizationId, orgId)))
          .orderBy(desc(personnelHistory.createdAt))
      : [];

    const perms = hasGrant('personnel.permissions.read')
      ? await db.select().from(personnelPermissions)
          .where(and(eq(personnelPermissions.personnelId, id), eq(personnelPermissions.organizationId, orgId)))
      : [];

    // User account if active
    let linkedUser = null;
    if (staff.userId) {
      const u = await db
        .select({
          id: users.id,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(and(eq(users.id, staff.userId), eq(users.organizationId, orgId)))
        .limit(1);
      linkedUser = u[0] || null;
    }

    // Teacher record if applicable
    const teacherRecord = await db
      .select()
      .from(teachers)
      .where(and(eq(teachers.personnelId, id), eq(teachers.organizationId, orgId)))
      .limit(1);

    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'PERSONNEL_SENSITIVE_RECORD_VIEWED', entity: 'PERSONNEL', entityId: id, details: 'Consultation du dossier administratif et de ses relations.' });

    res.json({
      personnel: {
        id: staff.id,
        organizationId: staff.organizationId,
        userId: staff.userId,
        matricule: staff.matricule,
        firstName: staff.firstName,
        lastName: staff.lastName,
        gender: staff.gender,
        email: staff.email,
        phone: staff.phone,
        functionTitle: staff.functionTitle,
        departmentName: staff.departmentName,
        ...(hasGrant('hr.records.read') || hasGrant('hr.records.manage') ? { contractType: staff.contractType } : {}),
        status: staff.status,
        createdAt: staff.createdAt,
        updatedAt: staff.updatedAt,
      },
      documents: safeDocs,
      history,
      permissions: perms.map((p: any) => p.permission),
      user: linkedUser,
      teacher: hasGrant('hr.records.read') || hasGrant('hr.records.manage') ? teacherRecord[0] || null : null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create new personnel member
personnelRouter.post(['/direction/personnel', '/personnel'], requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const data = personnelCreateSchema.parse(req.body);
    const hasHrRecordsManage = await hasActivePersonnelPermission(orgId, req.user!.id, 'hr.records.manage');
    const sensitiveCreateFields = [
      data.nationalId,
      data.address,
      data.contractStartDate,
      data.contractEndDate,
      data.notes,
      // A supplied contract type is a contractual decision, even when the schema
      // also provides a default for ordinary personnel records.
      req.body?.contractType !== undefined ? data.contractType : '',
    ];
    if (!hasHrRecordsManage && sensitiveCreateFields.some((value) => String(value || '').trim().length > 0)) {
      return res.status(403).json({ error: 'L’habilitation RH est requise pour les données contractuelles et personnelles sensibles.' });
    }
    const cleanMatricule = data.matricule.trim().toUpperCase();

    // Check matricule uniqueness within tenant
    const existing = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.organizationId, orgId), eq(personnel.matricule, cleanMatricule)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un membre du personnel possède déjà ce matricule dans votre établissement.' });
    }

    const personnelId = 'per_' + crypto.randomUUID();

    await db.transaction(async (tx: any) => {
      // 1. Insert into personnel
      await tx.insert(personnel).values({
        id: personnelId,
        organizationId: orgId,
        matricule: cleanMatricule,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        gender: data.gender,
        email: data.email?.toLowerCase().trim() || '',
        phone: data.phone || '',
        nationalId: data.nationalId || '',
        address: data.address || '',
        functionTitle: data.functionTitle.trim(),
        departmentName: data.departmentName || '',
        // Do not silently create contractual data for ordinary operational staff records.
        contractType: hasHrRecordsManage ? (data.contractType || '') : '',
        salary: '', // Salary is managed only through the separately permissioned payroll module.
        contractStartDate: data.contractStartDate || '',
        contractEndDate: data.contractEndDate || '',
        status: 'ACTIVE',
        notes: data.notes || '',
      });

      // 2. Check if function represents teaching (e.g. "Professeur" or flagged as isTeaching in personnelFunctions)
      const funcList = await tx
        .select()
        .from(personnelFunctions)
        .where(and(eq(personnelFunctions.organizationId, orgId), eq(personnelFunctions.name, data.functionTitle)))
        .limit(1);

      const isTeacher = data.functionTitle.toLowerCase().includes('prof') || (funcList[0]?.isTeaching ?? false);

      if (isTeacher) {
        // Automatically link a teacher record to this personnel
        const teacherId = 'tch_' + crypto.randomUUID();
        // Updated on account activation
        await tx.insert(teachers).values({
          id: teacherId,
          organizationId: orgId,
          userId: null,
          personnelId,
          matricule: cleanMatricule,
          specialty: data.specialty || data.functionTitle,
          hireDate: data.contractStartDate || '',
        });
      }

      // 3. Insert administrative history entry
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId,
        action: 'CREATED',
        performedByUserId: req.user!.id,
        details: `Création de la fiche de personnel pour ${data.firstName} ${data.lastName} (${data.functionTitle})`,
      });

      // Contract history is written only when an HR-authorized user explicitly assigns one.
      if (hasHrRecordsManage && data.contractType) {
        await tx.insert(personnelHistory).values({
          id: 'ph_' + crypto.randomUUID(),
          organizationId: orgId,
          personnelId,
          action: 'CONTRACT_ASSIGNED',
          performedByUserId: req.user!.id,
          details: `Attribution du contrat ${data.contractType} (${data.departmentName || 'Département général'})`,
        });
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_PERSONNEL',
      entity: 'PERSONNEL',
      entityId: personnelId,
      details: `Création du membre ${data.firstName} ${data.lastName} (Matricule: ${cleanMatricule})`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });

    const createdPersonnelList = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.id, personnelId), eq(personnel.organizationId, orgId)))
      .limit(1);

    res.status(201).json({
      success: true,
      message: 'Fiche de personnel créée avec succès.',
      personnelId,
      personnel: createdPersonnelList[0] || null,
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: (err as any).issues?.[0]?.message || 'Données invalides.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// Update personnel member
personnelRouter.put('/direction/personnel/:id', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;
    const data = personnelUpdateSchema.parse(req.body);
    const sensitiveUpdateFields = ['nationalId', 'address', 'contractType', 'contractStartDate', 'contractEndDate', 'notes'] as const;
    if (sensitiveUpdateFields.some((field) => data[field] !== undefined)
      && !(await hasActivePersonnelPermission(orgId, req.user!.id, 'hr.records.manage'))) {
      return res.status(403).json({ error: 'L’habilitation RH est requise pour modifier les données contractuelles et personnelles sensibles.' });
    }

    const existing = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Membre du personnel introuvable.' });
    }
    const current = existing[0];

    await db.transaction(async (tx: any) => {
      await tx
        .update(personnel)
        .set({
          firstName: data.firstName ?? current.firstName,
          lastName: data.lastName ?? current.lastName,
          gender: data.gender ?? current.gender,
          email: data.email !== undefined ? data.email : current.email,
          phone: data.phone !== undefined ? data.phone : current.phone,
          nationalId: data.nationalId !== undefined ? data.nationalId : current.nationalId,
          address: data.address !== undefined ? data.address : current.address,
          functionTitle: data.functionTitle ?? current.functionTitle,
          departmentName: data.departmentName !== undefined ? data.departmentName : current.departmentName,
          contractType: data.contractType ?? current.contractType,
          contractStartDate: data.contractStartDate !== undefined ? data.contractStartDate : current.contractStartDate,
          contractEndDate: data.contractEndDate !== undefined ? data.contractEndDate : current.contractEndDate,
          notes: data.notes !== undefined ? data.notes : current.notes,
          updatedAt: new Date(),
        })
        .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)));

      // Administrative History log
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'UPDATED',
        performedByUserId: req.user!.id,
        details: `Mise à jour des informations administratives par la Direction`,
      });
    });

    res.json({ success: true, message: 'Fiche du personnel mise à jour avec succès.' });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: (err as any).issues?.[0]?.message || 'Données invalides.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// Suspend personnel
personnelRouter.post('/direction/personnel/:id/suspend', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.archive'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;
    const { reason } = req.body;

    const existing = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Membre du personnel introuvable.' });
    }
    const staff = existing[0];
    const [teacherLink] = await db.select({ userId: teachers.userId }).from(teachers).where(and(
      eq(teachers.organizationId, orgId), eq(teachers.personnelId, id),
    )).limit(1);
    const linkedUserId = staff.userId || teacherLink?.userId || null;

    await db.transaction(async (tx: any) => {
      await tx
        .update(personnel)
        .set({ status: 'SUSPENDED', updatedAt: new Date() })
        .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)));

      // Revoke all unused teacher invitations so a suspended staff member cannot activate later.
      await tx.update(activationCodes).set({ isRevoked: true }).where(and(
        eq(activationCodes.organizationId, orgId),
        eq(activationCodes.targetIdentifier, staff.matricule),
        or(
          eq(activationCodes.role, 'PROFESSEUR'),
          eq(activationCodes.role, 'ADMINISTRATION'),
          eq(activationCodes.role, 'COMPTABILITE'),
          eq(activationCodes.role, 'RH'),
          eq(activationCodes.role, 'SERVICES_SCOLAIRES'),
        ),
        eq(activationCodes.isUsed, false),
        eq(activationCodes.isRevoked, false),
      ));

      if (linkedUserId) {
        await tx
          .update(users)
          .set({ isActive: false })
          .where(and(eq(users.id, linkedUserId), eq(users.organizationId, orgId)));

        // Revoke active sessions
        await tx
          .update(sessions)
          .set({ isRevoked: true })
          .where(and(eq(sessions.userId, linkedUserId), eq(sessions.organizationId, orgId)));
      }

      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'SUSPENDED',
        performedByUserId: req.user!.id,
        details: `Suspension du membre. Motif : ${reason || 'Non spécifié'}`,
      });
    });

    res.json({ success: true, message: 'Membre du personnel suspendu.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Reactivate personnel
personnelRouter.post('/direction/personnel/:id/reactivate', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.archive'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;

    const existing = await db
      .select()
      .from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Membre du personnel introuvable.' });
    }
    const staff = existing[0];
    const [teacherLink] = await db.select({ userId: teachers.userId }).from(teachers).where(and(
      eq(teachers.organizationId, orgId), eq(teachers.personnelId, id),
    )).limit(1);
    const linkedUserId = staff.userId || teacherLink?.userId || null;

    await db.transaction(async (tx: any) => {
      await tx
        .update(personnel)
        .set({ status: 'ACTIVE', updatedAt: new Date() })
        .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)));

      if (linkedUserId) {
        await tx
          .update(users)
          .set({ isActive: true })
          .where(and(eq(users.id, linkedUserId), eq(users.organizationId, orgId)));
      }

      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'REACTIVATED',
        performedByUserId: req.user!.id,
        details: `Réactivation du membre du personnel par la Direction`,
      });
    });

    res.json({ success: true, message: 'Membre du personnel réactivé.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Link an existing account to a personnel record inside the same establishment.
// This is required before individual confidential-record permissions can be granted.
personnelRouter.post('/direction/personnel/:id/link-account', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.invitations.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const id = req.params.id;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Adresse email de compte invalide.' });
    }

    const [staff] = await db.select().from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId))).limit(1);
    if (!staff) return res.status(404).json({ error: 'Fiche de personnel introuvable.' });

    const [targetUser] = await db.select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.email, email), eq(users.isActive, true)))
      .limit(1);
    if (!targetUser) return res.status(404).json({ error: 'Aucun compte actif correspondant dans cet établissement.' });
    if (targetUser.role === 'DIRECTION') {
      return res.status(403).json({ error: 'Les comptes Direction doivent être liés par le processus sécurisé d’activation de leur invitation.' });
    }

    const [teacherProfile] = await db.select({ id: teachers.id, userId: teachers.userId }).from(teachers).where(and(
      eq(teachers.organizationId, orgId), eq(teachers.personnelId, id),
    )).limit(1);
    const allowedRoles = teacherProfile
      ? ['PROFESSEUR']
      : ['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'];
    if (!allowedRoles.includes(targetUser.role)) {
      return res.status(403).json({ error: teacherProfile
        ? 'Seul un compte enseignant peut être lié à cette fiche de professeur.'
        : 'Cette fiche doit être liée à un compte du personnel (Direction, Administration, Comptabilité, RH ou Services scolaires). Les comptes parent et élève sont exclus.' });
    }

    const existingLinks = await db.select({ id: personnel.id, userId: personnel.userId })
      .from(personnel)
      .where(and(eq(personnel.organizationId, orgId), eq(personnel.userId, targetUser.id)));
    if (existingLinks.some((row) => row.id !== id)) {
      return res.status(409).json({ error: 'Ce compte est déjà lié à une autre fiche de personnel.' });
    }
    if ((staff.userId && staff.userId !== targetUser.id) || (teacherProfile?.userId && teacherProfile.userId !== targetUser.id)) {
      return res.status(409).json({ error: 'Cette fiche ou son profil enseignant est déjà lié à un autre compte.' });
    }

    await db.transaction(async (tx: any) => {
      await tx.update(personnel).set({ userId: targetUser.id, updatedAt: new Date() })
        .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)));
      await tx.update(teachers).set({ userId: targetUser.id })
        .where(and(eq(teachers.personnelId, id), eq(teachers.organizationId, orgId)));
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(), organizationId: orgId, personnelId: id,
        action: 'ACCOUNT_LINKED', performedByUserId: req.user!.id,
        details: 'Compte scolaire existant lié à la fiche de personnel.',
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'PERSONNEL_ACCOUNT_LINKED', entity: 'PERSONNEL', entityId: id, details: 'Compte scolaire lié à une fiche de personnel.' });
    return res.json({ success: true, message: 'Compte lié à la fiche de personnel.', user: { id: targetUser.id, email: targetUser.email, role: targetUser.role } });
  } catch (err) {
    console.error('Personnel account linking failed:', err);
    return res.status(500).json({ error: 'Impossible de lier ce compte à la fiche de personnel.' });
  }
});

// ============================================================
// 2. PERMISSIONS MANAGEMENT
// ============================================================
personnelRouter.get('/direction/personnel/:id/permissions', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.permissions.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;

    const perms = await db
      .select()
      .from(personnelPermissions)
      .where(and(eq(personnelPermissions.personnelId, id), eq(personnelPermissions.organizationId, orgId)));

    res.json(perms);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export const ALLOWED_PERSONNEL_PERMISSIONS = new Set([
  'student.support.read',
  'student.support.manage',
  'personnel.read',
  'personnel.create',
  'personnel.update',
  'personnel.archive',
  'personnel.permissions.read',
  'personnel.history.read',
  'personnel.documents.manage',
  'personnel.documents.read',
  'personnel.permissions.manage',
  'personnel.invitations.manage',
  'academic.structure.manage',
  'academic.competencies.read',
  'academic.attendance.read',
  'academic.assessments.read',
  'academic.grades.read',
  'academic.report_cards.read',
  'academic.courses.read',
  'academic.assignments.read',
  'academic.competencies.manage',
  'academic.competencies.evaluate',
  'academic.assessments.manage',
  'academic.assignments.manage',
  'academic.grades.manage',
  'academic.attendance.take',
  'academic.courses.manage',
  'academic.timetables.manage',
  'academic.report_cards.manage',
  'finance.cash.read',
  'finance.cash.manage',
  'finance.invoices.read',
  'finance.invoices.manage',
  'finance.payments.manage',
  'finance.accounting.read',
  'admissions.read',
  'admissions.manage',
  'students.read',
  'students.manage',
  'guardians.read',
  'guardians.manage',
  'documents.read',
  'documents.manage',
  'library.read',
  'library.manage',
  'transport.read',
  'transport.manage',
  'canteen.read',
  'canteen.manage',
  'inventory.read',
  'inventory.manage',
  'maintenance.read',
  'maintenance.manage',
  'boarding.read',
  'boarding.manage',
  'hr.records.read',
  'hr.records.manage',
  'hr.payroll.read',
  'hr.payroll.manage',
  'student.health.read',
  'student.health.manage',
  'student.discipline.read',
  'student.discipline.manage',
  'notifications.manage',
]);

// Only permissions with a corresponding server-side enforcement point may be
// requested for the Director. Role defaults and unimplemented capabilities stay out.
export const DIRECTOR_REQUESTABLE_PERMISSIONS = new Set([
  'personnel.create',
  'personnel.update',
  'personnel.archive',
  'personnel.permissions.read',
  'personnel.permissions.manage',
  'personnel.history.read',
  'personnel.documents.read',
  'personnel.documents.manage',
  'personnel.invitations.manage',
  'students.manage',
  'guardians.manage',
  'student.support.read',
  'student.support.manage',
  'student.health.read',
  'student.health.manage',
  'student.discipline.read',
  'student.discipline.manage',
  'academic.structure.manage',
  'academic.competencies.read',
  'academic.attendance.read',
  'academic.competencies.manage',
  'academic.competencies.evaluate',
  'academic.attendance.take',
  'academic.timetables.manage',
  'academic.assessments.manage',
  'academic.grades.manage',
  'academic.courses.manage',
  'academic.assignments.manage',
  'academic.report_cards.manage',
  'finance.cash.read',
  'finance.cash.manage',
  'finance.invoices.read',
  'finance.invoices.manage',
  'finance.payments.manage',
  'notifications.manage',
  'admissions.read',
  'admissions.manage',
  'documents.manage',
  'library.read',
  'library.manage',
  'transport.read',
  'transport.manage',
  'canteen.read',
  'canteen.manage',
  'inventory.read',
  'inventory.manage',
  'maintenance.read',
  'maintenance.manage',
  'boarding.read',
  'boarding.manage',
  'hr.records.read',
  'hr.records.manage',
  'hr.payroll.read',
  'hr.payroll.manage',
]);

// Direction may assign operational permissions to other personnel profiles,
// but cannot grant additional privileges to its own account through this legacy route.
personnelRouter.post('/direction/personnel/:id/permissions', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.permissions.read'), requirePersonnelPermission('personnel.permissions.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;
    const { permissions } = req.body;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });

    const [targetStaff] = await db.select().from(personnel).where(and(
      eq(personnel.id, id), eq(personnel.organizationId, orgId),
    )).limit(1);
    if (!targetStaff) return res.status(404).json({ error: 'Membre du personnel introuvable dans votre établissement.' });
    if (targetStaff.userId) {
      const [targetAccount] = await db.select({ role: users.role }).from(users).where(and(
        eq(users.id, targetStaff.userId),
        eq(users.organizationId, orgId),
      )).limit(1);
      if (targetStaff.userId === req.user!.id || targetAccount?.role === 'DIRECTION') {
        return res.status(403).json({ error: 'Les habilitations de tout compte Direction doivent être accordées par un administrateur via le workflow de demande.' });
      }
    }
    if (!Array.isArray(permissions)) return res.status(400).json({ error: 'La liste des permissions doit être un tableau.' });
    for (const permission of permissions) {
      if (typeof permission !== 'string' || !ALLOWED_PERSONNEL_PERMISSIONS.has(permission)) {
        return res.status(400).json({ error: `Permission non autorisée ou inconnue : '${permission}'.` });
      }
    }

    await db.transaction(async (tx: any) => {
      await tx.delete(personnelPermissions).where(and(
        eq(personnelPermissions.personnelId, id),
        eq(personnelPermissions.organizationId, orgId),
      ));
      for (const permission of permissions) {
        await tx.insert(personnelPermissions).values({
          id: 'ppm_' + crypto.randomUUID(),
          organizationId: orgId,
          personnelId: id,
          permission,
          grantedByUserId: req.user!.id,
          grantReason: 'Attribution opérationnelle par la Direction.',
        });
      }
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'PERMISSIONS_MODIFIED',
        performedByUserId: req.user!.id,
        details: `Mise à jour des privilèges fonctionnels (${permissions.length} accordés)`,
      });
    });
    return res.json({ success: true, message: 'Permissions du membre du personnel mises à jour.' });
  } catch (error) {
    console.error('[PERSONNEL_PERMISSION_ASSIGNMENT] Failed:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour les permissions.' });
  }
});

// Director requests an additional permission for their own active personnel profile.
personnelRouter.post('/direction/permission-requests', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const permission = typeof req.body?.permission === 'string' ? req.body.permission.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!DIRECTOR_REQUESTABLE_PERMISSIONS.has(permission)) {
      return res.status(400).json({ error: 'Cette permission ne peut pas faire l’objet d’une demande supplémentaire.' });
    }
    if (reason.length < 15 || reason.length > 1000) {
      return res.status(400).json({ error: 'Le motif doit contenir entre 15 et 1 000 caractères.' });
    }

    const directorProfiles = await db.select({ id: personnel.id, status: personnel.status })
      .from(personnel)
      .where(and(
        eq(personnel.organizationId, orgId),
        eq(personnel.userId, req.user!.id),
      ));
    if (directorProfiles.length !== 1 || directorProfiles[0].status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Une seule fiche de personnel active doit être liée à ce compte Direction pour demander une habilitation.' });
    }
    const directorProfile = directorProfiles[0];

    const [existingPending] = await db.select({ id: personnelPermissionRequests.id })
      .from(personnelPermissionRequests)
      .where(and(
        eq(personnelPermissionRequests.organizationId, orgId),
        eq(personnelPermissionRequests.personnelId, directorProfile.id),
        eq(personnelPermissionRequests.permission, permission),
        eq(personnelPermissionRequests.status, 'PENDING'),
      )).limit(1);
    if (existingPending) return res.status(409).json({ error: 'Une demande identique est déjà en attente.' });

    const [activeGrant] = await db.select({ id: personnelPermissions.id })
      .from(personnelPermissions)
      .where(and(
        eq(personnelPermissions.organizationId, orgId),
        eq(personnelPermissions.personnelId, directorProfile.id),
        eq(personnelPermissions.permission, permission),
        isNull(personnelPermissions.revokedAt),
        or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
      )).limit(1);
    if (activeGrant) return res.status(409).json({ error: 'Cette habilitation est déjà active.' });

    const requestId = 'ppr_' + crypto.randomUUID();
    await db.transaction(async (tx: any) => {
      await tx.insert(personnelPermissionRequests).values({
        id: requestId,
        organizationId: orgId,
        personnelId: directorProfile.id,
        permission,
        requestedByUserId: req.user!.id,
        reason,
        status: 'PENDING',
      });
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: directorProfile.id,
        action: 'PERMISSION_REQUESTED',
        performedByUserId: req.user!.id,
        details: `Demande d’habilitation « ${permission} » soumise à validation.`,
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'DIRECTION_PERMISSION_REQUESTED', entity: 'PERSONNEL_PERMISSION_REQUEST', entityId: requestId, details: `Demande d’habilitation ${permission}.` });
    return res.status(201).json({ success: true, requestId, status: 'PENDING' });
  } catch (error) {
    const databaseCode = (error as any)?.code ?? (error as any)?.cause?.code;
    if (databaseCode === '23505') {
      return res.status(409).json({ error: 'Une demande identique est déjà en attente.' });
    }
    console.error('[DIRECTION_PERMISSION_REQUEST] Failed:', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer la demande d’habilitation.' });
  }
});

// Director can review only requests submitted by their own account.
personnelRouter.get('/direction/permission-requests', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const rows = await db.select().from(personnelPermissionRequests).where(and(
      eq(personnelPermissionRequests.organizationId, orgId),
      eq(personnelPermissionRequests.requestedByUserId, req.user!.id),
    )).orderBy(desc(personnelPermissionRequests.requestedAt));
    return res.json(rows);
  } catch (error) {
    console.error('[DIRECTION_PERMISSION_REQUESTS] Failed:', error);
    return res.status(500).json({ error: 'Impossible de charger les demandes d’habilitation.' });
  }
});

// Current active grants for the authenticated Director. Only permission codes are exposed.
personnelRouter.get('/direction/permissions', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const profiles = await db.select({ id: personnel.id }).from(personnel).where(and(
      eq(personnel.organizationId, orgId),
      eq(personnel.userId, req.user!.id),
      eq(personnel.status, 'ACTIVE'),
    ));
    if (profiles.length !== 1) return res.json({ permissions: [] });

    const grants = await db.select({ permission: personnelPermissions.permission })
      .from(personnelPermissions)
      .where(and(
        eq(personnelPermissions.organizationId, orgId),
        eq(personnelPermissions.personnelId, profiles[0].id),
        isNull(personnelPermissions.revokedAt),
        or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
      ));
    const permissions = new Set(grants.map((grant) => grant.permission));
    // These are baseline Director capabilities, not temporary permission requests.
    permissions.add('personnel.read');
    permissions.add('personnel.create');
    permissions.add('students.manage');
    permissions.add('guardians.manage');
    permissions.add('academic.structure.manage');
    permissions.add('academic.timetables.manage');
    permissions.add('maintenance.read');
    permissions.add('maintenance.manage');
    return res.json({ permissions: Array.from(permissions) });
  } catch (error) {
    console.error('[DIRECTION_ACTIVE_PERMISSIONS] Failed:', error);
    return res.status(500).json({ error: 'Impossible de charger les habilitations actives.' });
  }
});

// Authorized school administration reviews requests; the requester cannot approve their own request.
personnelRouter.get('/administration/direction-permission-requests', requireAuth, requireSchoolPermission(['ADMINISTRATION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const rows = await db.select({
      id: personnelPermissionRequests.id,
      personnelId: personnelPermissionRequests.personnelId,
      permission: personnelPermissionRequests.permission,
      reason: personnelPermissionRequests.reason,
      status: personnelPermissionRequests.status,
      requestedAt: personnelPermissionRequests.requestedAt,
      requestedByUserId: personnelPermissionRequests.requestedByUserId,
      requesterName: users.fullName,
      decisionReason: personnelPermissionRequests.decisionReason,
      expiresAt: personnelPermissionRequests.expiresAt,
      revokedAt: personnelPermissionRequests.revokedAt,
    }).from(personnelPermissionRequests)
      .innerJoin(users, and(
        eq(users.id, personnelPermissionRequests.requestedByUserId),
        eq(users.organizationId, orgId),
      ))
      .where(eq(personnelPermissionRequests.organizationId, orgId))
      .orderBy(desc(personnelPermissionRequests.requestedAt));
    return res.json(rows);
  } catch (error) {
    console.error('[ADMIN_DIRECTION_PERMISSION_REQUESTS] Failed:', error);
    return res.status(500).json({ error: 'Impossible de charger les demandes à examiner.' });
  }
});

personnelRouter.post('/administration/direction-permission-requests/:requestId/decision', requireAuth, requireSchoolPermission(['ADMINISTRATION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const decision = req.body?.decision;
    const decisionReason = typeof req.body?.decisionReason === 'string' ? req.body.decisionReason.trim() : '';
    const expiresInDays = req.body?.expiresInDays === undefined ? 90 : Number(req.body.expiresInDays);
    if (!['APPROVED', 'REJECTED'].includes(decision)) return res.status(400).json({ error: 'Décision invalide.' });
    if (decisionReason.length > 1000) return res.status(400).json({ error: 'Le motif de décision ne peut pas dépasser 1 000 caractères.' });
    if (decision === 'REJECTED' && decisionReason.length < 5) return res.status(400).json({ error: 'Un motif de refus d’au moins 5 caractères est requis.' });
    if (decision === 'APPROVED' && (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365)) {
      return res.status(400).json({ error: 'La durée d’habilitation doit être comprise entre 1 et 365 jours.' });
    }

    const [permissionRequest] = await db.select().from(personnelPermissionRequests).where(and(
      eq(personnelPermissionRequests.id, req.params.requestId),
      eq(personnelPermissionRequests.organizationId, orgId),
    )).limit(1);
    if (!permissionRequest) return res.status(404).json({ error: 'Demande introuvable dans cet établissement.' });
    if (permissionRequest.status !== 'PENDING') return res.status(409).json({ error: 'Cette demande a déjà été traitée.' });
    if (permissionRequest.requestedByUserId === req.user!.id) return res.status(403).json({ error: 'Un administrateur ne peut pas approuver sa propre demande.' });

    const [requesterAccount] = await db.select({ role: users.role, isActive: users.isActive })
      .from(users).where(and(
        eq(users.id, permissionRequest.requestedByUserId),
        eq(users.organizationId, orgId),
      )).limit(1);
    if (!requesterAccount || requesterAccount.role !== 'DIRECTION' || !requesterAccount.isActive) {
      return res.status(409).json({ error: 'Le compte demandeur doit toujours être un compte Direction actif de cet établissement.' });
    }

    const linkedDirectorProfiles = await db.select({ id: personnel.id, status: personnel.status, userId: personnel.userId })
      .from(personnel).where(and(
        eq(personnel.organizationId, orgId),
        eq(personnel.userId, permissionRequest.requestedByUserId),
        eq(personnel.status, 'ACTIVE'),
      ));
    if (linkedDirectorProfiles.length !== 1 ||
        linkedDirectorProfiles[0].id !== permissionRequest.personnelId ||
        linkedDirectorProfiles[0].userId !== permissionRequest.requestedByUserId) {
      return res.status(409).json({ error: 'Le compte Direction doit posséder une seule fiche active valide pour recevoir cette habilitation.' });
    }

    const now = new Date();
    const expiresAt = decision === 'APPROVED' ? new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000) : null;
    const grantId = decision === 'APPROVED' ? 'ppm_' + crypto.randomUUID() : null;
    await db.transaction(async (tx: any) => {
      const updatedRequest = await tx.update(personnelPermissionRequests).set({
        status: decision,
        decidedByUserId: req.user!.id,
        decisionReason,
        decidedAt: now,
        expiresAt,
        updatedAt: now,
      }).where(and(
        eq(personnelPermissionRequests.id, permissionRequest.id),
        eq(personnelPermissionRequests.organizationId, orgId),
        eq(personnelPermissionRequests.status, 'PENDING'),
      )).returning({ id: personnelPermissionRequests.id });
      if (!updatedRequest.length) throw new Error('REQUEST_ALREADY_DECIDED');

      if (decision === 'APPROVED') {
        await tx.insert(personnelPermissions).values({
          id: grantId!,
          organizationId: orgId,
          personnelId: permissionRequest.personnelId,
          permission: permissionRequest.permission,
          grantedByUserId: req.user!.id,
          approvedByUserId: req.user!.id,
          grantReason: permissionRequest.reason,
          expiresAt,
        });
        await tx.update(personnelPermissionRequests).set({ grantId })
          .where(and(
            eq(personnelPermissionRequests.id, permissionRequest.id),
            eq(personnelPermissionRequests.organizationId, orgId),
            eq(personnelPermissionRequests.status, 'APPROVED'),
          ));
      }

      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: permissionRequest.personnelId,
        action: decision === 'APPROVED' ? 'PERMISSION_APPROVED' : 'PERMISSION_REJECTED',
        performedByUserId: req.user!.id,
        details: `Demande ${permissionRequest.permission} : ${decision}. ${decisionReason}`.slice(0, 1000),
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: `DIRECTION_PERMISSION_${decision}`, entity: 'PERSONNEL_PERMISSION_REQUEST', entityId: permissionRequest.id, details: `Décision ${decision} pour ${permissionRequest.permission}.` });
    return res.json({ success: true, status: decision, expiresAt });
  } catch (error) {
    if (error instanceof Error && error.message === 'REQUEST_ALREADY_DECIDED') {
      return res.status(409).json({ error: 'Cette demande a déjà été traitée.' });
    }
    console.error('[ADMIN_DIRECTION_PERMISSION_DECISION] Failed:', error);
    return res.status(500).json({ error: 'Impossible d’enregistrer la décision.' });
  }
});

personnelRouter.post('/administration/direction-permission-requests/:requestId/revoke', requireAuth, requireSchoolPermission(['ADMINISTRATION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const [permissionRequest] = await db.select().from(personnelPermissionRequests).where(and(
      eq(personnelPermissionRequests.id, req.params.requestId),
      eq(personnelPermissionRequests.organizationId, orgId),
    )).limit(1);
    if (!permissionRequest || permissionRequest.status !== 'APPROVED') {
      return res.status(404).json({ error: 'Habilitation active introuvable.' });
    }

    const now = new Date();
    await db.transaction(async (tx: any) => {
      const updatedRequest = await tx.update(personnelPermissionRequests).set({
        status: 'REVOKED',
        revokedByUserId: req.user!.id,
        revokedAt: now,
        updatedAt: now,
      }).where(and(
        eq(personnelPermissionRequests.id, permissionRequest.id),
        eq(personnelPermissionRequests.organizationId, orgId),
        eq(personnelPermissionRequests.status, 'APPROVED'),
      )).returning({ id: personnelPermissionRequests.id });
      if (!updatedRequest.length) throw new Error('REQUEST_ALREADY_REVOKED');

      const [grant] = permissionRequest.grantId
        ? await tx.select({ id: personnelPermissions.id }).from(personnelPermissions).where(and(
            eq(personnelPermissions.id, permissionRequest.grantId),
            eq(personnelPermissions.organizationId, orgId),
            isNull(personnelPermissions.revokedAt),
          )).limit(1)
        : [];
      if (grant) {
        await tx.update(personnelPermissions).set({ revokedByUserId: req.user!.id, revokedAt: now })
          .where(and(eq(personnelPermissions.id, grant.id), eq(personnelPermissions.organizationId, orgId)));
      }
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: permissionRequest.personnelId,
        action: 'PERMISSION_REVOKED',
        performedByUserId: req.user!.id,
        details: `Révocation de l’habilitation ${permissionRequest.permission}.`,
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'DIRECTION_PERMISSION_REVOKED', entity: 'PERSONNEL_PERMISSION_REQUEST', entityId: permissionRequest.id, details: `Révocation de ${permissionRequest.permission}.` });
    return res.json({ success: true, status: 'REVOKED' });
  } catch (error) {
    if (error instanceof Error && error.message === 'REQUEST_ALREADY_REVOKED') {
      return res.status(409).json({ error: 'Cette habilitation a déjà été révoquée.' });
    }
    console.error('[ADMIN_DIRECTION_PERMISSION_REVOKE] Failed:', error);
    return res.status(500).json({ error: 'Impossible de révoquer cette habilitation.' });
  }
});

// ============================================================
// 3. DOCUMENTS MANAGEMENT (Contracts, Diplomas, ID, CV, etc.)
// ============================================================
personnelRouter.get('/direction/personnel/:id/documents', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.documents.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;

    const docs = await db
      .select()
      .from(personnelDocuments)
      .where(and(eq(personnelDocuments.personnelId, id), eq(personnelDocuments.organizationId, orgId)))
      .orderBy(desc(personnelDocuments.createdAt));

    res.json(docs.map((doc) => ({
      ...doc,
      fileUrl: '/api/personnel-documents/' + doc.id + '/download',
    })));
  } catch (err: any) {
    res.status(500).json({ error: 'Impossible de charger les documents du personnel.' });
  }
});

// Private download route: resolve the document through its same-tenant personnel record.
personnelRouter.get('/personnel-documents/:id/download', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.documents.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });

    const [doc] = await db
      .select({ id: personnelDocuments.id, fileUrl: personnelDocuments.fileUrl })
      .from(personnelDocuments)
      .innerJoin(personnel, and(eq(personnel.id, personnelDocuments.personnelId), eq(personnel.organizationId, orgId)))
      .where(and(
        eq(personnelDocuments.id, req.params.id),
        eq(personnelDocuments.organizationId, orgId),
        eq(personnel.organizationId, orgId),
      ))
      .limit(1);
    if (!doc) return res.status(404).json({ error: 'Document du personnel introuvable.' });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'PERSONNEL_DOCUMENT_DOWNLOADED',
      entity: 'PERSONNEL_DOCUMENT',
      entityId: doc.id,
      details: 'Téléchargement d’un document du personnel.',
    });

    res.setHeader('Cache-Control', 'private, no-store');

    // Personnel attachments may reference an existing protected school-document URL.
    // Resolve that URL to its same-tenant storage record before accessing the storage layer;
    // never pass an application route URL to the storage adapter as if it were a file key.
    let storageFileUrl = doc.fileUrl;
    const protectedDocumentMatch = /^\/api\/documents\/([^/]+)\/download$/.exec(doc.fileUrl);
    if (protectedDocumentMatch) {
      const sourceDocumentId = decodeURIComponent(protectedDocumentMatch[1]);
      const [sourceDocument] = await db
        .select({ fileUrl: documents.fileUrl })
        .from(documents)
        .where(and(
          eq(documents.id, sourceDocumentId),
          eq(documents.organizationId, orgId),
        ))
        .limit(1);
      if (!sourceDocument) return res.status(404).json({ error: 'Document source introuvable.' });
      storageFileUrl = sourceDocument.fileUrl;
    }

    const download = await getDocumentDownload(storageFileUrl, undefined, orgId);
    if (download.type === 'REDIRECT') return res.redirect(download.target);
    if (download.type === 'FILE') return res.sendFile(download.target, (error) => { if (download.temporary) void unlink(download.target).catch(() => undefined); if (error && !res.headersSent) res.status(500).end(); });
    return res.status(404).json({ error: 'Fichier physique introuvable.' });
  } catch (err: any) {
    if (err?.message === 'Fichier introuvable.') return res.status(404).json({ error: 'Fichier introuvable.' });
    // Keep the client response generic while preserving a safe diagnostic for CI/server logs.
    console.error('[PERSONNEL_DOCUMENT_DOWNLOAD] Failed:', {
      name: err?.name || 'UnknownError',
      message: typeof err?.message === 'string' ? err.message.slice(0, 300) : 'No message',
    });
    return res.status(500).json({ error: 'Impossible de télécharger ce document.' });
  }
});

personnelRouter.post('/direction/personnel/:id/documents', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.documents.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;
    const { title, documentType, fileUrl } = req.body || {};

    if (!orgId) {
      return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    }
    const [targetPersonnel] = await db
      .select({ id: personnel.id })
      .from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId)))
      .limit(1);
    if (!targetPersonnel) {
      return res.status(404).json({ error: 'Membre du personnel introuvable dans votre établissement.' });
    }

    const allowedDocumentTypes = ['CONTRAT', 'DIPLOME', 'IDENTITE', 'CERTIFICAT', 'CV', 'AUTRE'];
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 180 ||
        typeof documentType !== 'string' || !allowedDocumentTypes.includes(documentType) ||
        typeof fileUrl !== 'string' || !fileUrl.trim() || fileUrl.length > 2048) {
      return res.status(400).json({ error: 'Titre, type de document ou fichier invalide.' });
    }

    // Resolve the protected school-document URL returned by POST /documents to its
    // stored object reference, but only inside this authenticated tenant.
    let storedFileUrl = fileUrl;
    const protectedDocumentPrefix = '/api/documents/';
    const protectedDocumentSuffix = '/download';
    const protectedDocumentId = fileUrl.startsWith(protectedDocumentPrefix) && fileUrl.endsWith(protectedDocumentSuffix)
      ? fileUrl.slice(protectedDocumentPrefix.length, -protectedDocumentSuffix.length)
      : '';
    const protectedDocumentMatch = /^[A-Za-z0-9_-]+$/.test(protectedDocumentId) ? protectedDocumentId : '';
    if (protectedDocumentMatch) {
      const [sourceDocument] = await db
        .select({ fileUrl: documents.fileUrl })
        .from(documents)
        .where(and(
          eq(documents.id, protectedDocumentMatch),
          eq(documents.organizationId, orgId),
        ))
        .limit(1);
      if (!sourceDocument) {
        return res.status(404).json({ error: 'Document source introuvable dans votre établissement.' });
      }
      storedFileUrl = sourceDocument.fileUrl;
    }

    // Accept only URLs produced by this application's configured storage, never arbitrary external URLs.
    let isOwnedStorageUrl = false;
    if (storedFileUrl.startsWith('/api/documents/local/')) {
      try {
        const localName = decodeURIComponent(storedFileUrl.slice('/api/documents/local/'.length));
        isOwnedStorageUrl = !localName.includes('/') && !localName.includes('\\') &&
          !localName.includes('..') && localName.startsWith(`${orgId}_`);
      } catch {
        isOwnedStorageUrl = false;
      }
    } else if (process.env.S3_ENDPOINT && process.env.S3_BUCKET) {
      try {
        const candidate = new URL(storedFileUrl);
        const storageOrigin = new URL(process.env.S3_ENDPOINT).origin;
        const expectedPrefix = `/${process.env.S3_BUCKET}/organizations/${orgId}/files/`;
        isOwnedStorageUrl = candidate.origin === storageOrigin &&
          candidate.pathname.startsWith(expectedPrefix) && !candidate.search;
      } catch {
        isOwnedStorageUrl = false;
      }
    }
    if (!isOwnedStorageUrl) {
      return res.status(400).json({ error: 'Le fichier doit provenir du stockage sécurisé de cet établissement.' });
    }

    const docId = 'pdoc_' + crypto.randomUUID();

    await db.transaction(async (tx: any) => {
      await tx.insert(personnelDocuments).values({
        id: docId,
        organizationId: orgId,
        personnelId: id,
        title: title.trim(),
        documentType,
        fileUrl: storedFileUrl,
        uploadedByUserId: req.user!.id,
      });

      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'DOCUMENT_ADDED',
        performedByUserId: req.user!.id,
        details: `Ajout du document "${title}" (${documentType})`,
      });
    });

    res.status(201).json({ success: true, documentId: docId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 4. HISTORY (Audit & tracking)
// ============================================================
personnelRouter.get('/direction/personnel/:id/history', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.history.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const id = req.params.id;

    const history = await db
      .select({
        id: personnelHistory.id,
        action: personnelHistory.action,
        details: personnelHistory.details,
        createdAt: personnelHistory.createdAt,
        performedByUserId: personnelHistory.performedByUserId,
        authorName: users.fullName,
      })
      .from(personnelHistory)
      .leftJoin(users, and(eq(users.id, personnelHistory.performedByUserId), eq(users.organizationId, orgId), eq(personnelHistory.organizationId, orgId)))
      .where(and(eq(personnelHistory.personnelId, id), eq(personnelHistory.organizationId, orgId)))
      .orderBy(desc(personnelHistory.createdAt));

    res.json(history);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 5. CONFIGURABLE FUNCTIONS & DEPARTMENTS
// ============================================================
personnelRouter.get('/direction/personnel/functions', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const funcs = await db
      .select()
      .from(personnelFunctions)
      .where(eq(personnelFunctions.organizationId, orgId))
      .orderBy(personnelFunctions.name);

    res.json(funcs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

personnelRouter.post('/direction/personnel/functions', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const { name, description, isTeaching } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Le nom de la fonction est requis.' });
    }

    const funcId = 'pfn_' + crypto.randomUUID();
    await db.insert(personnelFunctions).values({
      id: funcId,
      organizationId: orgId,
      name: name.trim(),
      description: description || '',
      isTeaching: Boolean(isTeaching),
    });

    res.status(201).json({ success: true, functionId: funcId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

personnelRouter.get('/direction/personnel/departments', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const depts = await db
      .select()
      .from(personnelDepartments)
      .where(eq(personnelDepartments.organizationId, orgId))
      .orderBy(personnelDepartments.name);

    res.json(depts);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

personnelRouter.post('/direction/personnel/departments', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.update'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const { name, description } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Le nom du département est requis.' });
    }

    const deptId = 'pdp_' + crypto.randomUUID();
    await db.insert(personnelDepartments).values({
      id: deptId,
      organizationId: orgId,
      name: name.trim(),
      description: description || '',
    });

    res.status(201).json({ success: true, departmentId: deptId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});


/**
 * Bulk personnel and teacher onboarding. The role is explicit per batch;
 * invitation tokens are stored hashed and returned only in this response.
 */
personnelRouter.post('/personnel/bulk-import', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('hr.records.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const allowedRoles = ['PROFESSEUR', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'] as const;
    const rowSchema = z.object({
      matricule: z.string().trim().min(2).max(80).optional(),
      firstName: z.string().trim().min(2).max(100),
      lastName: z.string().trim().min(2).max(100),
      gender: z.enum(['M', 'F', 'N']),
      email: z.string().trim().email().max(254),
      phone: z.string().trim().max(40).optional().default(''),
      functionTitle: z.string().trim().min(2).max(120),
      departmentName: z.string().trim().max(120).optional().default(''),
      contractType: z.enum(['CDI', 'CDD', 'TEMPORAIRE', 'VACATAIRE', 'STAGIAIRE']).optional().default('CDI'),
      contractStartDate: z.string().optional().default(''),
      specialty: z.string().trim().max(120).optional().default(''),
    });
    const input = z.object({ role: z.enum(allowedRoles), rows: z.array(rowSchema).min(1).max(500) }).parse(req.body);
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Établissement requis.' });
    const emails = input.rows.map(r => r.email.toLowerCase());
    if (new Set(emails).size !== emails.length) return res.status(400).json({ error: 'Une adresse email apparaît plusieurs fois dans le fichier.' });
    const existingUsers = await db.select({ email: users.email }).from(users).where(and(eq(users.organizationId, orgId), inArray(users.email, emails)));
    if (existingUsers.length) return res.status(409).json({ error: 'Emails déjà utilisés : ' + existingUsers.map(u => u.email).join(', ') });
    const prepared = input.rows.map((row, index) => {
      const matricule = (row.matricule || (input.role === 'PROFESSEUR' ? 'TCH-' : 'PER-') + new Date().getFullYear() + '-' + crypto.randomBytes(4).toString('hex')).trim().toUpperCase();
      if (input.rows.some((other, j) => j !== index && (other.matricule || '').trim().toUpperCase() === matricule)) {
        throw Object.assign(new Error('Matricule en double à la ligne ' + (index + 2) + '.'), { status: 400 });
      }
      return { ...row, email: row.email.toLowerCase(), matricule };
    });
    const matricules = prepared.map(r => r.matricule);
    const existingPersonnel = await db.select({ matricule: personnel.matricule }).from(personnel)
      .where(and(eq(personnel.organizationId, orgId), inArray(personnel.matricule, matricules)));
    const existingTeachers = input.role === 'PROFESSEUR'
      ? await db.select({ matricule: teachers.matricule }).from(teachers).where(and(eq(teachers.organizationId, orgId), inArray(teachers.matricule, matricules)))
      : [];
    if (existingPersonnel.length || existingTeachers.length) return res.status(409).json({ error: 'Un ou plusieurs matricules sont déjà utilisés dans cet établissement.' });
    const created: Array<{ name: string; matricule: string; role: string; activationCode: string }> = [];
    await db.transaction(async (tx: any) => {
      for (const row of prepared) {
        const personnelId = 'per_' + crypto.randomUUID();
        await tx.insert(personnel).values({
          id: personnelId, organizationId: orgId, matricule: row.matricule, firstName: row.firstName, lastName: row.lastName,
          gender: row.gender, email: row.email, phone: row.phone, functionTitle: row.functionTitle,
          departmentName: row.departmentName, contractType: row.contractType, contractStartDate: row.contractStartDate,
          salary: '', status: 'ACTIVE', notes: '',
        });
        if (input.role === 'PROFESSEUR') await tx.insert(teachers).values({
          id: 'tch_' + crypto.randomUUID(), organizationId: orgId, userId: null, personnelId,
          matricule: row.matricule, specialty: row.specialty || row.functionTitle, hireDate: row.contractStartDate,
        });
        const invitation = generateActivationCode('PERS');
        await tx.insert(activationCodes).values({
          id: 'act_' + crypto.randomUUID(), organizationId: orgId, codeHash: invitation.codeHash, codeMasked: invitation.codeMasked,
          role: input.role, targetIdentifier: row.matricule, targetName: row.firstName + ' ' + row.lastName,
          expiresAt: invitation.expiresAt, isRevoked: false, isUsed: false,
        });
        await tx.insert(personnelHistory).values({
          id: 'ph_' + crypto.randomUUID(), organizationId: orgId, personnelId, action: 'CREATED',
          performedByUserId: req.user!.id, details: 'Fiche créée par importation en masse (' + input.role + ').',
        });
        created.push({ name: row.firstName + ' ' + row.lastName, matricule: row.matricule, role: input.role, activationCode: invitation.rawCode });
      }
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'BULK_IMPORT_PERSONNEL', entity: 'PERSONNEL', entityId: orgId, details: 'Importation en masse : ' + created.length + ' fiches (' + input.role + ').' });
    return res.status(201).json({ success: true, imported: created.length, personnel: created, note: 'Codes d’activation affichés une seule fois.' });
  } catch (err: any) {
    return res.status(err?.status || 500).json({ error: err?.message || 'Importation du personnel impossible.' });
  }
});

// ============================================================
// 6. PERSONNEL INVITATION (Single-use activation token)
// ============================================================
personnelRouter.post('/direction/personnel/:id/invitation', requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('personnel.invitations.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Identifiant d’établissement manquant.' });
    const id = req.params.id;
    const requestedRole = typeof req.body?.role === 'string' ? req.body.role : '';

    const staffList = await db.select().from(personnel)
      .where(and(eq(personnel.id, id), eq(personnel.organizationId, orgId))).limit(1);
    if (staffList.length === 0) return res.status(404).json({ error: 'Membre du personnel introuvable.' });

    const staff = staffList[0];
    if (staff.status !== 'ACTIVE') return res.status(409).json({ error: 'Réactivez cette fiche de personnel avant de générer une invitation.' });

    const teacherRecord = await db.select({ id: teachers.id, userId: teachers.userId })
      .from(teachers)
      .where(and(eq(teachers.organizationId, orgId), eq(teachers.personnelId, id))).limit(1);

    const staffRoles = ['ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'] as const;
    if (!requestedRole && teacherRecord.length === 0) {
      return res.status(400).json({ error: 'Aucun compte de Direction ne peut être attribué à un membre du personnel non enseignant. Choisissez un espace de travail autorisé.' });
    }
    const targetRole = requestedRole || (teacherRecord.length > 0 ? 'PROFESSEUR' : '');
    if (targetRole !== 'PROFESSEUR' && !staffRoles.includes(targetRole as any)) {
      return res.status(400).json({ error: 'Choisissez un espace de travail autorisé pour ce membre du personnel.' });
    }
    if (targetRole === 'PROFESSEUR' && teacherRecord.length === 0) {
      return res.status(400).json({ error: 'Cette fiche ne possède pas de profil enseignant.' });
    }
    if (staff.userId || teacherRecord[0]?.userId) {
      return res.status(409).json({ error: 'Cette fiche possède déjà un compte lié. Utilisez la récupération de mot de passe au lieu de créer une nouvelle invitation.' });
    }

    const [consumedInvitation] = await db.select({ id: activationCodes.id })
      .from(activationCodes)
      .where(and(
        eq(activationCodes.organizationId, orgId),
        eq(activationCodes.targetIdentifier, staff.matricule),
        eq(activationCodes.role, targetRole),
        eq(activationCodes.isUsed, true),
      )).limit(1);
    if (consumedInvitation) {
      return res.status(409).json({ error: 'Un code a déjà été utilisé pour ce matricule et cet espace. Vérifiez le compte avant de créer une autre invitation.' });
    }

    const invitation = generateActivationCode('PERS');
    await db.transaction(async (tx: any) => {
      await tx.update(activationCodes).set({ isRevoked: true }).where(and(
        eq(activationCodes.organizationId, orgId),
        eq(activationCodes.targetIdentifier, staff.matricule),
        eq(activationCodes.role, targetRole),
        eq(activationCodes.isUsed, false),
        eq(activationCodes.isRevoked, false),
      ));
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: invitation.codeHash,
        codeMasked: invitation.codeMasked,
        role: targetRole,
        targetIdentifier: staff.matricule,
        targetName: `${staff.firstName} ${staff.lastName}`,
        expiresAt: invitation.expiresAt,
        isRevoked: false,
        isUsed: false,
      });
      await tx.insert(personnelHistory).values({
        id: 'ph_' + crypto.randomUUID(),
        organizationId: orgId,
        personnelId: id,
        action: 'INVITED',
        performedByUserId: req.user!.id,
        details: `Invitation ${targetRole} créée (${invitation.codeMasked}).`,
      });
    });

    return res.json({
      success: true,
      message: 'Invitation générée avec succès.',
      invitation: {
        rawCode: invitation.rawCode,
        maskedCode: invitation.codeMasked,
        expiresAt: invitation.expiresAt.toISOString(),
        role: targetRole,
        matricule: staff.matricule,
        recipient: `${staff.firstName} ${staff.lastName}`,
        activationUrl: `/auth/activate?code=${invitation.rawCode}`,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});
