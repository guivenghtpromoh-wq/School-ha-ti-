import { Router, type Response } from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { createRedisRateLimitStore } from './rate-limit-store.ts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  admissions, admissionDocuments, classes, students, studentEnrollments, studentClassHistory, academicYears, users, organizations, activationCodes,
  libraryBooks, libraryLoans,
  transportVehicles, transportRoutes, transportAssignments,
  canteenMenus, canteenSubscriptions,
  inventoryItems, inventoryTransactions,
  maintenanceTickets, maintenanceTicketEvents,
  boardingRooms, boardingAssignments,
  hrEmployees, hrContracts, hrLeaves, hrPayroll,
  healthRecords, healthRecordEvents, disciplineIncidents, disciplineIncidentEvents, notifications, notificationPreferences, demoDataRegistry,
} from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth, requireRole, requireReauth, requirePersonnelPermission, requireOperationalPermission, generateActivationCode } from './auth.ts';
import { logAudit } from './audit.ts';
import { uploadFile, deleteFile, readStoredFile, validateSchoolDocumentFile } from './storage.ts';

export const schoolOperationsRouter = Router();
const notificationsManage = [requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('notifications.manage')] as const;
const admissionsRead = [requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('admissions.read')] as const;
const admissionsManage = [requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('admissions.manage')] as const;
const libraryRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('library.read')] as const;
const libraryManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('library.manage')] as const;
const transportRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('transport.read')] as const;
const transportManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('transport.manage')] as const;
const canteenRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('canteen.read')] as const;
const canteenManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('canteen.manage')] as const;
const inventoryRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('inventory.read')] as const;
const inventoryManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('inventory.manage')] as const;
const maintenanceRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('maintenance.read')] as const;
const maintenanceManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('maintenance.manage')] as const;
const hrRead = [requireAuth, requireRole(['DIRECTION', 'RH']), requirePersonnelPermission('hr.records.read')] as const;
const hrManage = [requireAuth, requireRole(['DIRECTION', 'RH']), requirePersonnelPermission('hr.records.manage')] as const;
const hrEmployeeManage = [requireAuth, requireRole(['DIRECTION', 'RH']), requirePersonnelPermission('hr.records.manage')] as const;
const payrollRead = [requireAuth, requireRole(['DIRECTION', 'RH']), requirePersonnelPermission('hr.payroll.read')] as const;
const payrollManage = [requireAuth, requireRole(['DIRECTION', 'RH']), requirePersonnelPermission('hr.payroll.manage')] as const;
const boardingRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('boarding.read')] as const;
const boardingManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requireOperationalPermission('boarding.manage')] as const;
const healthRead = [requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('student.health.read')] as const;
const healthManage = [requireAuth, requireRole(['DIRECTION']), requirePersonnelPermission('student.health.manage')] as const;
const disciplineRead = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requirePersonnelPermission('student.discipline.read')] as const;
const disciplineManage = [requireAuth, requireRole(['DIRECTION', 'SERVICES_SCOLAIRES']), requirePersonnelPermission('student.discipline.manage')] as const;

function orgId(req: AuthenticatedRequest, res: Response): string | null {
  const id = req.user?.organizationId;
  if (!id || req.user?.scope === 'PLATFORM') {
    res.status(403).json({ error: 'Accès réservé à un établissement scolaire.' });
    return null;
  }
  return id;
}

function requiredText(value: unknown, label: string, max = 180): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${label} est obligatoire (maximum ${max} caractères).`);
  }
  return value.trim();
}

function positiveInt(value: unknown, label: string, max = 100000): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${label} doit être un entier positif.`);
  return n;
}

function validDate(value: unknown, label: string): string {
  const v = requiredText(value, label, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new Error(`${label} doit respecter le format AAAA-MM-JJ.`);
  }
  const [year, month, day] = v.split('-').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) {
    throw new Error(`${label} n’est pas une date valide.`);
  }
  return v;
}

async function audit(req: AuthenticatedRequest, org: string, action: string, entity: string, id: string, details: string) {
  await logAudit({ organizationId: org, userId: req.user!.id, action, entity, entityId: id, details });
}

function fail(res: Response, err: unknown) {
  const dbError = err as any;
  if (dbError?.code === '23505') {
    return res.status(409).json({ error: 'Un identifiant unique est déjà utilisé dans cet établissement.' });
  }
  const message = err instanceof Error ? err.message : 'Une erreur est survenue.';
  return res.status(400).json({ error: message });
}

// Public student pre-registration. The opaque tracking secret is returned once and only its hash is stored.
const publicAdmissionSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: createRedisRateLimitStore('public-admission-submit'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de demandes. Réessayez dans quelques minutes.' },
});
const publicAdmissionLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  store: createRedisRateLimitStore('public-admission-lookup'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de consultations. Réessayez plus tard.' },
});
const publicAdmissionUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: createRedisRateLimitStore('public-admission-upload'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de téléversements. Réessayez plus tard.' },
});

schoolOperationsRouter.get('/public/admissions/classes/:organizationCode', publicAdmissionLookupLimiter, async (req, res: Response) => {
  try {
    const code = requiredText(req.params.organizationCode, 'Code établissement', 40).toUpperCase();
    const [organization] = await db.select({ id: organizations.id, status: organizations.status })
      .from(organizations).where(eq(organizations.code, code)).limit(1);
    if (!organization || organization.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Établissement introuvable ou indisponible.' });
    }
    const rows = await db.select({ id: classes.id, name: classes.name, level: classes.level })
      .from(classes).where(eq(classes.organizationId, organization.id)).orderBy(classes.name);
    return res.json(rows);
  } catch (error) {
    return fail(res, error);
  }
});

schoolOperationsRouter.post('/public/admissions', publicAdmissionSubmitLimiter, async (req, res: Response) => {
  try {
    const body = req.body || {};
    const organizationCode = requiredText(body.organizationCode, 'Code établissement', 40).toUpperCase();
    const [organization] = await db.select({ id: organizations.id, status: organizations.status })
      .from(organizations).where(eq(organizations.code, organizationCode)).limit(1);
    if (!organization || organization.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Établissement introuvable ou indisponible.' });
    }
    const firstName = requiredText(body.candidateFirstName, 'Prénom du candidat', 100);
    const lastName = requiredText(body.candidateLastName, 'Nom du candidat', 100);
    const parentEmail = requiredText(body.parentEmail, 'Courriel du parent', 180).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) throw new Error('Courriel du parent invalide.');
    const targetClassId = body.targetClassId ? requiredText(body.targetClassId, 'Classe souhaitée', 100) : null;
    if (targetClassId) {
      const [targetClass] = await db.select({ id: classes.id }).from(classes)
        .where(and(eq(classes.id, targetClassId), eq(classes.organizationId, organization.id))).limit(1);
      if (!targetClass) throw new Error('La classe souhaitée ne fait pas partie de cet établissement.');
    }
    const gender = String(body.gender || '');
    if (!['M', 'F', 'OTHER'].includes(gender)) throw new Error('Le sexe du candidat est invalide.');
    const trackingCode = crypto.randomBytes(32).toString('base64url');
    const trackingCodeHash = crypto.createHash('sha256').update(trackingCode).digest('hex');
    const [admission] = await db.insert(admissions).values({
      id: 'adm_' + crypto.randomUUID(),
      organizationId: organization.id,
      candidateFirstName: firstName,
      candidateLastName: lastName,
      birthDate: validDate(body.birthDate, 'Date de naissance'),
      gender,
      targetClassId,
      parentName: requiredText(body.parentName, 'Nom du parent', 160),
      parentEmail,
      parentPhone: requiredText(body.parentPhone, 'Téléphone du parent', 40),
      status: 'PENDING',
      notes: '',
      trackingCodeHash,
    }).returning({ id: admissions.id, submittedAt: admissions.submittedAt });
    return res.status(201).json({
      admissionId: admission.id,
      trackingCode,
      submittedAt: admission.submittedAt,
      message: 'Demande reçue. Conservez le code de suivi : il ne sera affiché qu’une seule fois.',
    });
  } catch (error) {
    return fail(res, error);
  }
});

schoolOperationsRouter.post('/public/admissions/documents', publicAdmissionUploadLimiter, async (req, res: Response) => {
  let uploadedFileUrl: string | null = null;
  let organizationId: string | null = null;
  try {
    const trackingCode = requiredText(req.body?.trackingCode, 'Code de suivi', 100);
    const trackingCodeHash = crypto.createHash('sha256').update(trackingCode).digest('hex');
    const [admission] = await db.select({
      id: admissions.id, organizationId: admissions.organizationId, status: admissions.status,
    }).from(admissions).where(eq(admissions.trackingCodeHash, trackingCodeHash)).limit(1);
    if (!admission) return res.status(404).json({ error: 'Code de suivi invalide.' });
    if (['REJECTED', 'WITHDRAWN', 'ENROLLED'].includes(admission.status)) {
      return res.status(409).json({ error: 'Le dépôt de pièces est fermé pour cette demande.' });
    }
    const body = req.body || {};
    const category = String(body.category || '');
    if (!['BIRTH_CERTIFICATE', 'IDENTITY', 'SCHOOL_REPORT', 'OTHER'].includes(category)) {
      throw new Error('Catégorie de pièce justificative invalide.');
    }
    if (typeof body.fileData !== 'string' || body.fileData.length > 2.9 * 1024 * 1024) {
      throw new Error('Fichier manquant ou supérieur à 2 Mo.');
    }
    const dataMatch = body.fileData.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!dataMatch) throw new Error('Le fichier doit être transmis au format base64 valide.');
    const buffer = Buffer.from(dataMatch[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) throw new Error('Chaque pièce justificative est limitée à 2 Mo.');
    const { safeFileName, verifiedMime } = validateSchoolDocumentFile(
      requiredText(body.fileName, 'Nom du fichier', 180), buffer, dataMatch[1],
    );
    organizationId = admission.organizationId;
    const stored = await uploadFile({
      fileName: safeFileName, buffer, contentType: verifiedMime,
      organizationId, category: 'STUDENT_ADMISSION_' + category,
    });
    uploadedFileUrl = stored.fileUrl;
    const document = await db.transaction(async (tx) => {
      const [lockedAdmission] = await tx.select({ status: admissions.status }).from(admissions)
        .where(and(eq(admissions.id, admission.id), eq(admissions.organizationId, organizationId!)))
        .for('update').limit(1);
      if (!lockedAdmission || ['REJECTED', 'WITHDRAWN', 'ENROLLED'].includes(lockedAdmission.status)) {
        throw new Error('Le dépôt de pièces est fermé pour cette demande.');
      }
      const existingDocuments = await tx.select({ fileSize: admissionDocuments.fileSize })
        .from(admissionDocuments).where(and(
          eq(admissionDocuments.organizationId, organizationId!),
          eq(admissionDocuments.admissionId, admission.id),
        ));
      const totalBytes = existingDocuments.reduce((sum, item) => sum + item.fileSize, 0);
      if (existingDocuments.length >= 10 || totalBytes + buffer.length > 20 * 1024 * 1024) {
        throw new Error('Cette demande a atteint la limite de 10 pièces ou 20 Mo au total.');
      }
      const [row] = await tx.insert(admissionDocuments).values({
        id: 'adm_doc_' + crypto.randomUUID(),
        organizationId: organizationId!, admissionId: admission.id, category,
        fileName: safeFileName, contentType: verifiedMime, fileSize: buffer.length,
        storageKey: stored.storageKey, storageType: stored.storageType,
      }).returning({
        id: admissionDocuments.id, category: admissionDocuments.category,
        fileName: admissionDocuments.fileName, fileSize: admissionDocuments.fileSize,
        createdAt: admissionDocuments.createdAt,
      });
      return row;
    });
    uploadedFileUrl = null;
    return res.status(201).json(document);
  } catch (error) {
    if (uploadedFileUrl && organizationId) {
      await deleteFile(uploadedFileUrl, organizationId).catch(() => undefined);
    }
    return fail(res, error);
  }
});

schoolOperationsRouter.post('/public/admissions/status', publicAdmissionLookupLimiter, async (req, res: Response) => {
  try {
    const trackingCode = requiredText(req.body?.trackingCode, 'Code de suivi', 100);
    const trackingCodeHash = crypto.createHash('sha256').update(trackingCode).digest('hex');
    const [admission] = await db.select({
      status: admissions.status,
      decisionReason: admissions.decisionReason,
      submittedAt: admissions.submittedAt,
      updatedAt: admissions.updatedAt,
    }).from(admissions).where(eq(admissions.trackingCodeHash, trackingCodeHash)).limit(1);
    if (!admission) return res.status(404).json({ error: 'Code de suivi invalide.' });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      status: admission.status,
      message: admission.status === 'NEEDS_INFORMATION'
        ? 'Des informations complémentaires sont nécessaires.'
        : admission.status === 'ACCEPTED'
          ? 'Votre demande a été acceptée. L’établissement doit encore finaliser l’inscription.'
          : admission.status === 'REJECTED'
            ? 'La demande a été refusée.'
            : admission.status === 'WITHDRAWN'
              ? 'La demande a été retirée.'
              : 'Votre demande est en cours de traitement.',
      decisionReason: ['NEEDS_INFORMATION', 'REJECTED'].includes(admission.status) ? admission.decisionReason : '',
      submittedAt: admission.submittedAt,
      updatedAt: admission.updatedAt,
    });
  } catch (error) {
    return fail(res, error);
  }
});

// Boarding: room inventory and controlled student residence assignments.
schoolOperationsRouter.get('/operations/boarding/rooms', ...boardingRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select().from(boardingRooms).where(eq(boardingRooms.organizationId, org)).orderBy(boardingRooms.code);
    const active = await db.select({ roomId: boardingAssignments.roomId }).from(boardingAssignments)
      .where(and(eq(boardingAssignments.organizationId, org), eq(boardingAssignments.status, 'ACTIVE')));
    const occupancy = new Map<string, number>();
    for (const assignment of active) occupancy.set(assignment.roomId, (occupancy.get(assignment.roomId) || 0) + 1);
    return res.json(rows.map((room) => ({ ...room, occupiedBeds: occupancy.get(room.id) || 0, availableBeds: Math.max(0, room.capacity - (occupancy.get(room.id) || 0)) })));
  } catch { return res.status(500).json({ error: 'Impossible de charger les chambres.' }); }
});

schoolOperationsRouter.post('/operations/boarding/rooms', ...boardingManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const capacity = positiveInt(b.capacity, 'Capacité', 500);
    const genderPolicy = String(b.genderPolicy || 'MIXED');
    if (!['MIXED', 'BOYS', 'GIRLS'].includes(genderPolicy)) throw new Error('Politique d’occupation invalide.');
    const id = 'boarding_room_' + crypto.randomUUID();
    const [row] = await db.insert(boardingRooms).values({
      id, organizationId: org, code: requiredText(b.code, 'Code de chambre', 40),
      name: requiredText(b.name, 'Nom de chambre', 120),
      building: typeof b.building === 'string' ? b.building.slice(0, 100) : '',
      floor: typeof b.floor === 'string' ? b.floor.slice(0, 40) : '',
      capacity, genderPolicy, status: 'ACTIVE',
      notes: typeof b.notes === 'string' ? b.notes.slice(0, 1000) : '',
    }).returning();
    await audit(req, org, 'BOARDING_ROOM_CREATED', 'BOARDING_ROOM', id, row.code);
    return res.status(201).json({ ...row, occupiedBeds: 0, availableBeds: capacity });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/boarding/students', ...boardingRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    return res.json(await db.select({
      id: students.id, firstName: students.firstName, lastName: students.lastName,
      matricule: students.matricule, gender: students.gender,
    }).from(students).where(and(eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).orderBy(students.lastName, students.firstName));
  } catch { return res.status(500).json({ error: 'Impossible de charger la liste des élèves.' }); }
});

schoolOperationsRouter.get('/operations/boarding/assignments', ...boardingRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: boardingAssignments.id, roomId: boardingAssignments.roomId,
      studentId: boardingAssignments.studentId, bedLabel: boardingAssignments.bedLabel,
      startDate: boardingAssignments.startDate, endDate: boardingAssignments.endDate,
      status: boardingAssignments.status, notes: boardingAssignments.notes,
      roomCode: boardingRooms.code, roomName: boardingRooms.name,
      studentFirstName: students.firstName, studentLastName: students.lastName,
      studentMatricule: students.matricule,
    }).from(boardingAssignments)
      .innerJoin(boardingRooms, and(eq(boardingAssignments.roomId, boardingRooms.id), eq(boardingRooms.organizationId, org)))
      .innerJoin(students, and(eq(boardingAssignments.studentId, students.id), eq(students.organizationId, org)))
      .where(eq(boardingAssignments.organizationId, org))
      .orderBy(desc(boardingAssignments.createdAt));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les affectations d’internat.' }); }
});

schoolOperationsRouter.post('/operations/boarding/assignments', ...boardingManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const roomId = requiredText(b.roomId, 'Chambre', 100);
    const studentId = requiredText(b.studentId, 'Élève', 100);
    const startDate = validDate(b.startDate, 'Date de début');
    const bedLabel = typeof b.bedLabel === 'string' ? b.bedLabel.trim().slice(0, 40) : '';
    const result = await db.transaction(async (tx: any) => {
      // Serialize concurrent assignments for the same student, even when they target different rooms.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${studentId}))`);
      const [room] = await tx.select().from(boardingRooms)
        .where(and(eq(boardingRooms.id, roomId), eq(boardingRooms.organizationId, org), eq(boardingRooms.status, 'ACTIVE')))
        .for('update').limit(1);
      if (!room) throw new Error('Chambre active introuvable dans cet établissement.');
      const [student] = await tx.select({ id: students.id, gender: students.gender }).from(students)
        .where(and(eq(students.id, studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
      if (!student) throw new Error('Élève actif introuvable dans cet établissement.');
      if ((room.genderPolicy === 'BOYS' && student.gender !== 'M') || (room.genderPolicy === 'GIRLS' && student.gender !== 'F')) {
        throw new Error('Cet élève ne correspond pas à la politique d’occupation de la chambre.');
      }
      const existing = await tx.select({ id: boardingAssignments.id }).from(boardingAssignments)
        .where(and(eq(boardingAssignments.organizationId, org), eq(boardingAssignments.studentId, studentId), eq(boardingAssignments.status, 'ACTIVE'))).limit(1);
      if (existing.length) throw new Error('Cet élève possède déjà une affectation active à l’internat.');
      const occupied = await tx.select({ id: boardingAssignments.id, bedLabel: boardingAssignments.bedLabel }).from(boardingAssignments)
        .where(and(eq(boardingAssignments.organizationId, org), eq(boardingAssignments.roomId, roomId), eq(boardingAssignments.status, 'ACTIVE')));
      if (occupied.length >= room.capacity) throw new Error('Cette chambre a atteint sa capacité maximale.');
      if (bedLabel && occupied.some((entry: any) => entry.bedLabel === bedLabel)) throw new Error('Ce lit est déjà attribué.');
      const id = 'boarding_assignment_' + crypto.randomUUID();
      const [row] = await tx.insert(boardingAssignments).values({
        id, organizationId: org, roomId, studentId, bedLabel, startDate,
        endDate: '', status: 'ACTIVE', notes: typeof b.notes === 'string' ? b.notes.slice(0, 1000) : '',
        assignedByUserId: req.user!.id,
      }).returning();
      return row;
    });
    await audit(req, org, 'BOARDING_STUDENT_ASSIGNED', 'BOARDING_ASSIGNMENT', result.id, studentId);
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/boarding/assignments/:id/status', ...boardingManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['COMPLETED', 'CANCELLED'].includes(status)) throw new Error('Statut de sortie invalide.');
    const endDate = validDate(req.body?.endDate || new Date().toISOString().slice(0, 10), 'Date de fin');
    const [row] = await db.update(boardingAssignments).set({ status, endDate, updatedAt: new Date() })
      .where(and(eq(boardingAssignments.id, req.params.id), eq(boardingAssignments.organizationId, org), eq(boardingAssignments.status, 'ACTIVE'))).returning();
    if (!row) return res.status(404).json({ error: 'Affectation active introuvable.' });
    await audit(req, org, 'BOARDING_ASSIGNMENT_CLOSED', 'BOARDING_ASSIGNMENT', row.id, status);
    return res.json(row);
  } catch (e) { return fail(res, e); }
});

// 1. Admissions & enrollment pipeline
schoolOperationsRouter.get('/operations/admissions/classes', ...admissionsRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: classes.id, name: classes.name, level: classes.level })
      .from(classes).where(eq(classes.organizationId, org));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les classes de l’établissement.' }); }
});

schoolOperationsRouter.get('/operations/admissions/:id/documents', ...admissionsRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [admission] = await db.select({ id: admissions.id }).from(admissions)
      .where(and(eq(admissions.id, req.params.id), eq(admissions.organizationId, org))).limit(1);
    if (!admission) return res.status(404).json({ error: 'Demande d’admission introuvable.' });
    res.setHeader('Cache-Control', 'private, no-store');
    const rows = await db.select({
      id: admissionDocuments.id, category: admissionDocuments.category,
      fileName: admissionDocuments.fileName, contentType: admissionDocuments.contentType,
      fileSize: admissionDocuments.fileSize, createdAt: admissionDocuments.createdAt,
    }).from(admissionDocuments).where(and(
      eq(admissionDocuments.admissionId, admission.id),
      eq(admissionDocuments.organizationId, org),
    )).orderBy(desc(admissionDocuments.createdAt));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les pièces justificatives.' }); }
});

schoolOperationsRouter.get('/operations/admissions/:id/documents/:documentId/download', ...admissionsRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [document] = await db.select().from(admissionDocuments).where(and(
      eq(admissionDocuments.id, req.params.documentId),
      eq(admissionDocuments.admissionId, req.params.id),
      eq(admissionDocuments.organizationId, org),
    )).limit(1);
    if (!document) return res.status(404).json({ error: 'Pièce justificative introuvable.' });
    const buffer = await readStoredFile(document.storageKey, document.storageType as any, org);
    res.setHeader('Cache-Control', 'private, no-store');
    const safeName = document.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', document.contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Content-Disposition', 'attachment; filename="' + safeName + '"');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(buffer);
  } catch (error) {
    return fail(res, error);
  }
});

schoolOperationsRouter.get('/operations/admissions', ...admissionsRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: admissions.id, organizationId: admissions.organizationId,
      candidateFirstName: admissions.candidateFirstName, candidateLastName: admissions.candidateLastName,
      birthDate: admissions.birthDate, gender: admissions.gender, targetClassId: admissions.targetClassId,
      parentName: admissions.parentName, parentEmail: admissions.parentEmail, parentPhone: admissions.parentPhone,
      status: admissions.status, notes: admissions.notes, decisionReason: admissions.decisionReason,
      convertedStudentId: admissions.convertedStudentId, reviewedByUserId: admissions.reviewedByUserId,
      reviewedAt: admissions.reviewedAt, submittedAt: admissions.submittedAt, updatedAt: admissions.updatedAt,
    }).from(admissions).where(eq(admissions.organizationId, org)).orderBy(desc(admissions.submittedAt));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les admissions.' }); }
});
schoolOperationsRouter.post('/operations/admissions', ...admissionsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const first = requiredText(b.candidateFirstName, 'Prénom', 100);
    const last = requiredText(b.candidateLastName, 'Nom', 100);
    const parentEmail = requiredText(b.parentEmail, 'Courriel du parent', 180).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) throw new Error('Courriel du parent invalide.');
    const targetClassId = b.targetClassId ? requiredText(b.targetClassId, 'Classe', 100) : null;
    if (targetClassId) {
      const cls = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, targetClassId), eq(classes.organizationId, org))).limit(1);
      if (!cls.length) throw new Error('La classe sélectionnée ne fait pas partie de cet établissement.');
    }
    const id = 'adm_' + crypto.randomUUID();
    const [row] = await db.insert(admissions).values({
      id, organizationId: org, candidateFirstName: first, candidateLastName: last,
      birthDate: validDate(b.birthDate, 'Date de naissance'),
      gender: ['M', 'F', 'OTHER'].includes(String(b.gender)) ? String(b.gender) : 'M',
      targetClassId, parentName: requiredText(b.parentName, 'Nom du parent', 160),
      parentEmail, parentPhone: requiredText(b.parentPhone, 'Téléphone du parent', 40),
      status: 'PENDING', notes: typeof b.notes === 'string' ? b.notes.slice(0, 2000) : '',
    }).returning();
    await audit(req, org, 'ADMISSION_CREATED', 'ADMISSION', id, 'Nouvelle demande d’admission enregistrée.');
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.post('/operations/admissions/:id/enroll', ...admissionsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const requestedMatricule = typeof req.body?.matricule === 'string' ? req.body.matricule.trim().toUpperCase() : '';
    if (requestedMatricule.length > 80) throw new Error('Le matricule ne peut pas dépasser 80 caractères.');
    const result = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(admissions)
        .where(and(eq(admissions.id, req.params.id), eq(admissions.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'missing' as const };
      if (current.convertedStudentId) {
        const [existingStudent] = await tx.select({
          id: students.id, matricule: students.matricule, firstName: students.firstName,
          lastName: students.lastName, status: students.status,
        }).from(students).where(and(eq(students.id, current.convertedStudentId), eq(students.organizationId, org))).limit(1);
        if (!existingStudent) throw new Error('Référence d’inscription incohérente : contactez l’administration technique.');
        return { kind: 'existing' as const, student: existingStudent };
      }
      if (current.status !== 'ACCEPTED') throw new Error('Seules les demandes acceptées peuvent être converties en inscription définitive.');
      const classId = (typeof req.body?.classId === 'string' && req.body.classId.trim()) || current.targetClassId || null;
      if (classId) {
        const [targetClass] = await tx.select({ id: classes.id }).from(classes)
          .where(and(eq(classes.id, classId), eq(classes.organizationId, org))).limit(1);
        if (!targetClass) throw new Error('La classe choisie ne fait pas partie de cet établissement.');
      }
      let matricule = requestedMatricule;
      if (!matricule) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const candidate = 'ELV-' + new Date().getFullYear() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
          const [duplicate] = await tx.select({ id: students.id }).from(students)
            .where(and(eq(students.organizationId, org), eq(students.matricule, candidate))).limit(1);
          if (!duplicate) { matricule = candidate; break; }
        }
        if (!matricule) throw new Error('Impossible de générer un matricule unique. Réessayez.');
      }
      const [duplicate] = await tx.select({ id: students.id }).from(students)
        .where(and(eq(students.organizationId, org), eq(students.matricule, matricule))).limit(1);
      if (duplicate) throw new Error('Ce matricule est déjà utilisé dans cet établissement.');
      const studentId = 'std_' + crypto.randomUUID();
      const activation = generateActivationCode('ACT-ELV');
      const gender = current.gender === 'M' || current.gender === 'F' ? current.gender : 'N';
      const [student] = await tx.insert(students).values({
        id: studentId, organizationId: org, matricule,
        firstName: current.candidateFirstName, lastName: current.candidateLastName,
        gender, birthDate: current.birthDate, classId, status: 'ENROLLED',
      }).returning({ id: students.id, matricule: students.matricule, firstName: students.firstName, lastName: students.lastName, status: students.status });
      const [currentYear] = await tx.select({ id: academicYears.id }).from(academicYears)
        .where(and(eq(academicYears.organizationId, org), eq(academicYears.isCurrent, true))).limit(1);
      if (currentYear) {
        const effectiveDate = new Date().toISOString().slice(0, 10);
        await tx.insert(studentEnrollments).values({
          id: 'student_enrollment_' + crypto.randomUUID(),
          organizationId: org, studentId, academicYearId: currentYear.id,
          classId, status: 'ACTIVE', startDate: effectiveDate, endDate: '',
          createdByUserId: req.user!.id,
        });
        if (classId) {
          await tx.insert(studentClassHistory).values({
            id: 'student_class_' + crypto.randomUUID(),
            organizationId: org, studentId, academicYearId: currentYear.id,
            fromClassId: null, toClassId: classId, effectiveDate,
            reason: 'Affectation initiale lors de la conversion de la demande d’admission.',
            changedByUserId: req.user!.id,
          });
        }
      }

      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(), organizationId: org,
        codeHash: activation.codeHash, codeMasked: activation.codeMasked,
        role: 'ELEVE', targetIdentifier: matricule,
        targetName: current.candidateFirstName + ' ' + current.candidateLastName,
        expiresAt: activation.expiresAt, isRevoked: false, isUsed: false,
      });
      if (classId) {
        const plansResult: any = await tx.execute(sql`
          SELECT fi.id, fi.name, fi.amount, fi.currency, fi.due_date
          FROM fee_installments fi
          INNER JOIN academic_years ay ON ay.id = fi.academic_year_id
          WHERE fi.organization_id = ${org} AND fi.class_id = ${classId} AND fi.is_active = TRUE AND ay.is_current = TRUE
        `);
        const plans = plansResult.rows || plansResult;
        for (const plan of plans) {
          const invoiceId = 'inv_' + crypto.randomUUID();
          await tx.execute(sql`
            INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
            VALUES (${invoiceId}, ${org}, ${studentId}, ${plan.name}, ${plan.amount}, ${plan.amount}, ${plan.due_date}, 'PENDING', ${plan.currency})
          `);
          await tx.execute(sql`
            INSERT INTO student_fee_installments (id, organization_id, student_id, fee_installment_id, invoice_id)
            VALUES (${'sfi_' + crypto.randomUUID()}, ${org}, ${studentId}, ${plan.id}, ${invoiceId})
          `);
        }
      }
      await tx.update(admissions).set({
        status: 'ENROLLED', convertedStudentId: studentId,
        reviewedByUserId: req.user!.id, reviewedAt: new Date(), updatedAt: new Date(),
      }).where(and(eq(admissions.id, current.id), eq(admissions.organizationId, org)));
      return { kind: 'created' as const, student, activationCode: activation.rawCode };
    });
    if (result.kind === 'missing') return res.status(404).json({ error: 'Demande d’admission introuvable.' });
    if (result.kind === 'existing') return res.status(200).json({ student: result.student, alreadyEnrolled: true });
    await audit(req, org, 'ADMISSION_CONVERTED_TO_STUDENT', 'ADMISSION', req.params.id, 'Dossier élève définitif créé depuis une demande acceptée.');
    await audit(req, org, 'CREATE_STUDENT', 'STUDENT', result.student.id, 'Inscription définitive issue d’une demande d’admission.');
    return res.status(201).json({
      student: result.student, alreadyEnrolled: false, activationCode: result.activationCode,
      note: 'Le code d’activation est affiché une seule fois. Remettez-le à la famille par un canal sécurisé.',
    });
  } catch (error) {
    return fail(res, error);
  }
});

schoolOperationsRouter.patch('/operations/admissions/:id/status', ...admissionsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    const decisionReason = typeof req.body?.decisionReason === 'string' ? req.body.decisionReason.trim().slice(0, 2000) : '';
    if (!['PENDING', 'UNDER_REVIEW', 'NEEDS_INFORMATION', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(status)) {
      throw new Error('Statut d’admission invalide. L’inscription définitive doit passer par la conversion dédiée.');
    }
    if (['NEEDS_INFORMATION', 'REJECTED'].includes(status) && !decisionReason) {
      throw new Error('Un motif ou la liste des informations attendues est obligatoire pour cette décision.');
    }
    const row = await db.transaction(async (tx) => {
      const [current] = await tx.select({ id: admissions.id, status: admissions.status, convertedStudentId: admissions.convertedStudentId })
        .from(admissions)
        .where(and(eq(admissions.id, req.params.id), eq(admissions.organizationId, org)))
        .for('update').limit(1);
      if (!current) return null;
      if (current.convertedStudentId || current.status === 'ENROLLED') throw new Error('Une inscription définitive a déjà été créée pour cette demande.');
      const allowed: Record<string, string[]> = {
        PENDING: ['UNDER_REVIEW', 'NEEDS_INFORMATION', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
        UNDER_REVIEW: ['NEEDS_INFORMATION', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
        NEEDS_INFORMATION: ['UNDER_REVIEW', 'WITHDRAWN'],
        ACCEPTED: ['WITHDRAWN'],
        REJECTED: [],
        WITHDRAWN: [],
      };
      if (current.status === status) throw new Error('Cette demande possède déjà ce statut.');
      if (!(allowed[current.status] || []).includes(status)) {
        throw new Error('Transition de statut non autorisée pour cette demande d’admission.');
      }
      const [updated] = await tx.update(admissions).set({
        status, decisionReason, reviewedByUserId: req.user!.id,
        reviewedAt: new Date(), updatedAt: new Date(),
      }).where(and(eq(admissions.id, current.id), eq(admissions.organizationId, org))).returning();
      return updated;
    });
    if (!row) return res.status(404).json({ error: 'Demande introuvable.' });
    await audit(req, org, 'ADMISSION_STATUS_CHANGED', 'ADMISSION', row.id, `Statut: ${status}`);
    return res.json(row);
  } catch (e) { return fail(res, e); }
});

// 2. Library catalog and loans
schoolOperationsRouter.get('/operations/library/books', ...libraryRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(libraryBooks).where(eq(libraryBooks.organizationId, org)).orderBy(libraryBooks.title)); }
  catch { return res.status(500).json({ error: 'Impossible de charger le catalogue.' }); }
});
schoolOperationsRouter.post('/operations/library/books', ...libraryManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const copies = positiveInt(b.totalCopies ?? 1, 'Nombre d’exemplaires', 10000);
    const id = 'book_' + crypto.randomUUID();
    const [row] = await db.insert(libraryBooks).values({
      id, organizationId: org, title: requiredText(b.title, 'Titre', 180),
      author: requiredText(b.author, 'Auteur', 160), isbn: typeof b.isbn === 'string' ? b.isbn.slice(0, 30) : '',
      category: requiredText(b.category, 'Catégorie', 80), totalCopies: copies, availableCopies: copies,
      location: typeof b.location === 'string' ? b.location.slice(0, 100) : '',
    }).returning();
    await audit(req, org, 'LIBRARY_BOOK_CREATED', 'LIBRARY_BOOK', id, row.title);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/library/borrowers', ...libraryRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true)));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les emprunteurs.' }); }
});

schoolOperationsRouter.get('/operations/library/loans', ...libraryRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(libraryLoans).where(eq(libraryLoans.organizationId, org)).orderBy(desc(libraryLoans.createdAt))); }
  catch { return res.status(500).json({ error: 'Impossible de charger les prêts.' }); }
});
schoolOperationsRouter.post('/operations/library/loans', ...libraryManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const bookId = requiredText(b.bookId, 'Livre', 100);
    const borrowerUserId = requiredText(b.borrowerUserId, 'Emprunteur', 100);
    const dueDate = validDate(b.dueDate, 'Date de retour prévue');
    const borrowDate = validDate(b.borrowDate || new Date().toISOString().slice(0, 10), 'Date d’emprunt');
    if (dueDate < borrowDate) throw new Error('La date de retour prévue ne peut pas précéder la date d’emprunt.');
    const row = await db.transaction(async (tx) => {
      const [book] = await tx.select().from(libraryBooks).where(and(eq(libraryBooks.id, bookId), eq(libraryBooks.organizationId, org))).for('update');
      if (!book || book.availableCopies < 1) throw new Error('Livre indisponible ou introuvable.');
      const [borrower] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, borrowerUserId), eq(users.organizationId, org), eq(users.isActive, true))).limit(1);
      if (!borrower) throw new Error('Compte emprunteur introuvable dans cet établissement.');
      await tx.update(libraryBooks).set({ availableCopies: book.availableCopies - 1 }).where(and(eq(libraryBooks.id, bookId), eq(libraryBooks.organizationId, org)));
      const [loan] = await tx.insert(libraryLoans).values({ id: 'loan_' + crypto.randomUUID(), organizationId: org, bookId, borrowerUserId, borrowDate, dueDate, status: 'BORROWED' }).returning();
      return loan;
    });
    await audit(req, org, 'LIBRARY_LOAN_CREATED', 'LIBRARY_LOAN', row.id, `Livre ${bookId} prêté à ${borrowerUserId}`);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.post('/operations/library/loans/:id/return', ...libraryManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const row = await db.transaction(async (tx) => {
      const [loan] = await tx.select().from(libraryLoans).where(and(eq(libraryLoans.id, req.params.id), eq(libraryLoans.organizationId, org))).for('update');
      if (!loan) throw new Error('Prêt introuvable.');
      if (loan.status === 'RETURNED') return loan;
      const returnDate = validDate(req.body?.returnDate || new Date().toISOString().slice(0, 10), 'Date de retour');
      if (returnDate < loan.borrowDate) throw new Error('La date de retour ne peut pas précéder la date d’emprunt.');
      await tx.update(libraryBooks).set({ availableCopies: sql`${libraryBooks.availableCopies} + 1` }).where(and(eq(libraryBooks.id, loan.bookId), eq(libraryBooks.organizationId, org)));
      const [updated] = await tx.update(libraryLoans).set({ status: 'RETURNED', returnDate }).where(and(eq(libraryLoans.id, loan.id), eq(libraryLoans.organizationId, org))).returning();
      return updated;
    });
    await audit(req, org, 'LIBRARY_BOOK_RETURNED', 'LIBRARY_LOAN', row.id, 'Retour de livre enregistré.');
    return res.json(row);
  } catch (e) { return fail(res, e); }
});

// 3. School transport: vehicles, routes and student assignments
schoolOperationsRouter.get('/operations/transport/vehicles', ...transportRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(transportVehicles).where(eq(transportVehicles.organizationId, org))); }
  catch { return res.status(500).json({ error: 'Impossible de charger les véhicules.' }); }
});
schoolOperationsRouter.post('/operations/transport/vehicles', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const id = 'veh_' + crypto.randomUUID();
    const [row] = await db.insert(transportVehicles).values({ id, organizationId: org, plateNumber: requiredText(b.plateNumber, 'Plaque', 30).toUpperCase(), model: requiredText(b.model, 'Modèle', 100), capacity: positiveInt(b.capacity, 'Capacité', 100), driverName: requiredText(b.driverName, 'Nom du chauffeur', 120), driverPhone: requiredText(b.driverPhone, 'Téléphone du chauffeur', 40), status: 'ACTIVE' }).returning();
    await audit(req, org, 'TRANSPORT_VEHICLE_CREATED', 'TRANSPORT_VEHICLE', id, row.plateNumber);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/transport/vehicles/:id/status', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['ACTIVE', 'MAINTENANCE', 'INACTIVE'].includes(status)) throw new Error('Statut du véhicule invalide.');
    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${req.params.id}))`);
      const [vehicle] = await tx.select({ id: transportVehicles.id }).from(transportVehicles)
        .where(and(eq(transportVehicles.id, req.params.id), eq(transportVehicles.organizationId, org))).limit(1);
      if (!vehicle) return null;
      if (status !== 'ACTIVE') {
        const activeAssignments = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
          .innerJoin(transportRoutes, and(eq(transportAssignments.routeId, transportRoutes.id), eq(transportRoutes.organizationId, org)))
          .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.status, 'ACTIVE'), eq(transportRoutes.vehicleId, vehicle.id)));
        if (activeAssignments.length) throw new Error('Terminez ou suspendez les affectations avant de rendre ce véhicule indisponible.');
      }
      const [row] = await tx.update(transportVehicles).set({ status }).where(and(eq(transportVehicles.id, vehicle.id), eq(transportVehicles.organizationId, org))).returning();
      return row;
    });
    if (!updated) return res.status(404).json({ error: 'Véhicule introuvable.' });
    await audit(req, org, 'TRANSPORT_VEHICLE_STATUS_CHANGED', 'TRANSPORT_VEHICLE', updated.id, status);
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/transport/routes', ...transportRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: transportRoutes.id, name: transportRoutes.name, stops: transportRoutes.stops,
      scheduleTime: transportRoutes.scheduleTime, vehicleId: transportRoutes.vehicleId,
      status: transportRoutes.status, createdAt: transportRoutes.createdAt,
      vehiclePlateNumber: transportVehicles.plateNumber, vehicleCapacity: transportVehicles.capacity,
      vehicleStatus: transportVehicles.status,
    }).from(transportRoutes)
      .leftJoin(transportVehicles, and(eq(transportRoutes.vehicleId, transportVehicles.id), eq(transportVehicles.organizationId, org)))
      .where(eq(transportRoutes.organizationId, org));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les itinéraires.' }); }
});
schoolOperationsRouter.post('/operations/transport/routes', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const vehicleId = b.vehicleId ? requiredText(b.vehicleId, 'Véhicule', 100) : null;
    if (vehicleId) {
      const [vehicle] = await db.select({ id: transportVehicles.id, status: transportVehicles.status })
        .from(transportVehicles).where(and(eq(transportVehicles.id, vehicleId), eq(transportVehicles.organizationId, org))).limit(1);
      if (!vehicle || vehicle.status !== 'ACTIVE') throw new Error('Le véhicule est introuvable ou indisponible.');
    }
    const id = 'route_' + crypto.randomUUID();
    const [row] = await db.insert(transportRoutes).values({ id, organizationId: org, vehicleId, name: requiredText(b.name, 'Nom de l’itinéraire', 120), stops: requiredText(b.stops, 'Arrêts', 2000), scheduleTime: requiredText(b.scheduleTime, 'Horaire', 40), status: 'ACTIVE' }).returning();
    await audit(req, org, 'TRANSPORT_ROUTE_CREATED', 'TRANSPORT_ROUTE', id, row.name);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/transport/routes/:id/status', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['ACTIVE', 'INACTIVE'].includes(status)) throw new Error('Statut de l’itinéraire invalide.');
    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${req.params.id}))`);
      const [route] = await tx.select({ id: transportRoutes.id, vehicleId: transportRoutes.vehicleId }).from(transportRoutes)
        .where(and(eq(transportRoutes.id, req.params.id), eq(transportRoutes.organizationId, org))).limit(1);
      if (!route) return null;
      if (route.vehicleId) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${route.vehicleId}))`);
      if (status === 'INACTIVE') {
        const activeAssignments = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
          .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.routeId, route.id), eq(transportAssignments.status, 'ACTIVE')));
        if (activeAssignments.length) throw new Error('Terminez ou suspendez les affectations avant de désactiver cet itinéraire.');
      } else if (route.vehicleId) {
        const [vehicle] = await tx.select({ status: transportVehicles.status }).from(transportVehicles)
          .where(and(eq(transportVehicles.id, route.vehicleId), eq(transportVehicles.organizationId, org))).limit(1);
        if (!vehicle || vehicle.status !== 'ACTIVE') throw new Error('Impossible d’activer un itinéraire dont le véhicule est indisponible.');
      }
      const [row] = await tx.update(transportRoutes).set({ status }).where(and(eq(transportRoutes.id, route.id), eq(transportRoutes.organizationId, org))).returning();
      return row;
    });
    if (!updated) return res.status(404).json({ error: 'Itinéraire introuvable.' });
    await audit(req, org, 'TRANSPORT_ROUTE_STATUS_CHANGED', 'TRANSPORT_ROUTE', updated.id, status);
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/transport/students', ...transportRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName, matricule: students.matricule })
      .from(students).where(and(eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les élèves pour le transport.' }); }
});

schoolOperationsRouter.get('/operations/transport/assignments', ...transportRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: transportAssignments.id, studentId: transportAssignments.studentId,
      routeId: transportAssignments.routeId, status: transportAssignments.status,
      studentFirstName: students.firstName, studentLastName: students.lastName,
      studentMatricule: students.matricule, routeName: transportRoutes.name,
    }).from(transportAssignments)
      .innerJoin(students, and(eq(transportAssignments.studentId, students.id), eq(students.organizationId, org)))
      .innerJoin(transportRoutes, and(eq(transportAssignments.routeId, transportRoutes.id), eq(transportRoutes.organizationId, org)))
      .where(eq(transportAssignments.organizationId, org));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les affectations de transport.' }); }
});

schoolOperationsRouter.post('/operations/transport/assignments', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const studentId = requiredText(b.studentId, 'Élève', 100); const routeId = requiredText(b.routeId, 'Itinéraire', 100);
    const row = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${studentId}))`);
      const [student] = await tx.select({ id: students.id }).from(students)
        .where(and(eq(students.id, studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${routeId}))`);
      const [route] = await tx.select({
        id: transportRoutes.id, vehicleId: transportRoutes.vehicleId, status: transportRoutes.status,
      }).from(transportRoutes)
        .where(and(eq(transportRoutes.id, routeId), eq(transportRoutes.organizationId, org))).limit(1);
      if (!student || !route || route.status !== 'ACTIVE') throw new Error('Élève inscrit ou itinéraire actif introuvable dans cet établissement.');
      if (route.vehicleId) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${route.vehicleId}))`);
        const [vehicle] = await tx.select({ id: transportVehicles.id, capacity: transportVehicles.capacity, status: transportVehicles.status })
          .from(transportVehicles).where(and(eq(transportVehicles.id, route.vehicleId), eq(transportVehicles.organizationId, org))).limit(1);
        if (!vehicle || vehicle.status !== 'ACTIVE') throw new Error('Le véhicule affecté à cet itinéraire est indisponible.');
        const occupied = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
          .innerJoin(transportRoutes, and(eq(transportAssignments.routeId, transportRoutes.id), eq(transportRoutes.organizationId, org)))
          .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.status, 'ACTIVE'), eq(transportRoutes.vehicleId, vehicle.id)));
        if (occupied.length >= vehicle.capacity) throw new Error('La capacité maximale du véhicule est atteinte.');
      }
      const [existing] = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
        .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.studentId, studentId), eq(transportAssignments.status, 'ACTIVE'))).limit(1);
      if (existing) throw new Error('Cet élève possède déjà une affectation de transport active.');
      const [created] = await tx.insert(transportAssignments).values({
        id: 'tassign_' + crypto.randomUUID(), organizationId: org, studentId, routeId, status: 'ACTIVE',
      }).returning();
      return created;
    });
    await audit(req, org, 'TRANSPORT_STUDENT_ASSIGNED', 'TRANSPORT_ASSIGNMENT', row.id, studentId);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/transport/assignments/:id/status', ...transportManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['ACTIVE', 'SUSPENDED', 'ENDED'].includes(status)) throw new Error('Statut de l’affectation invalide.');
    const updated = await db.transaction(async (tx) => {
      const [assignment] = await tx.select({
        id: transportAssignments.id, studentId: transportAssignments.studentId,
        routeId: transportAssignments.routeId, status: transportAssignments.status,
        vehicleId: transportRoutes.vehicleId,
      }).from(transportAssignments)
        .innerJoin(transportRoutes, and(eq(transportAssignments.routeId, transportRoutes.id), eq(transportRoutes.organizationId, org)))
        .where(and(eq(transportAssignments.id, req.params.id), eq(transportAssignments.organizationId, org))).limit(1);
      if (!assignment) return null;
      if (assignment.status === 'ENDED' && status !== 'ENDED') {
        throw new Error('Une affectation terminée est définitive. Créez une nouvelle affectation pour reprendre le transport.');
      }
      if (status === 'ACTIVE' && assignment.status !== 'ACTIVE') {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${assignment.studentId}))`);
        const [student] = await tx.select({ id: students.id }).from(students)
          .where(and(eq(students.id, assignment.studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${assignment.routeId}))`);
        const [route] = await tx.select({ id: transportRoutes.id, vehicleId: transportRoutes.vehicleId, status: transportRoutes.status })
          .from(transportRoutes).where(and(eq(transportRoutes.id, assignment.routeId), eq(transportRoutes.organizationId, org))).limit(1);
        if (!student || !route || route.status !== 'ACTIVE') throw new Error('L’élève ou l’itinéraire n’est plus admissible.');
        const [existing] = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
          .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.studentId, assignment.studentId), eq(transportAssignments.status, 'ACTIVE'), sql`${transportAssignments.id} <> ${assignment.id}`)).limit(1);
        if (existing) throw new Error('Cet élève possède déjà une affectation active.');
        if (route.vehicleId) {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${route.vehicleId}))`);
          const [vehicle] = await tx.select({ id: transportVehicles.id, capacity: transportVehicles.capacity, status: transportVehicles.status })
            .from(transportVehicles).where(and(eq(transportVehicles.id, route.vehicleId), eq(transportVehicles.organizationId, org))).limit(1);
          if (!vehicle || vehicle.status !== 'ACTIVE') throw new Error('Le véhicule est indisponible.');
          const occupied = await tx.select({ id: transportAssignments.id }).from(transportAssignments)
            .innerJoin(transportRoutes, and(eq(transportAssignments.routeId, transportRoutes.id), eq(transportRoutes.organizationId, org)))
            .where(and(eq(transportAssignments.organizationId, org), eq(transportAssignments.status, 'ACTIVE'), eq(transportRoutes.vehicleId, vehicle.id), sql`${transportAssignments.id} <> ${assignment.id}`));
          if (occupied.length >= vehicle.capacity) throw new Error('La capacité maximale du véhicule est atteinte.');
        }
      }
      const [row] = await tx.update(transportAssignments).set({ status })
        .where(and(eq(transportAssignments.id, assignment.id), eq(transportAssignments.organizationId, org))).returning();
      return row;
    });
    if (!updated) return res.status(404).json({ error: 'Affectation introuvable.' });
    await audit(req, org, 'TRANSPORT_ASSIGNMENT_STATUS_CHANGED', 'TRANSPORT_ASSIGNMENT', updated.id, status);
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});

// 4. Canteen weekly menus and subscriptions
schoolOperationsRouter.get('/operations/canteen/menus', ...canteenRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(canteenMenus).where(eq(canteenMenus.organizationId, org)).orderBy(desc(canteenMenus.weekDate))); }
  catch { return res.status(500).json({ error: 'Impossible de charger les menus.' }); }
});
schoolOperationsRouter.post('/operations/canteen/menus', ...canteenManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const day = Number(b.dayOfWeek);
    if (!Number.isInteger(day) || day < 1 || day > 5) throw new Error('Le jour doit être compris entre 1 (lundi) et 5 (vendredi).');
    const weekDate = validDate(b.weekDate, 'Début de semaine');
    const [year, month, date] = weekDate.split('-').map(Number);
    if (new Date(Date.UTC(year, month - 1, date)).getUTCDay() !== 1) throw new Error('La date de début de semaine doit être un lundi.');
    const id = 'menu_' + crypto.randomUUID();
    const [row] = await db.insert(canteenMenus).values({ id, organizationId: org, weekDate, dayOfWeek: day, mealDescription: requiredText(b.mealDescription, 'Menu', 1000), allergens: typeof b.allergens === 'string' ? b.allergens.trim().slice(0, 500) : '', status: 'DRAFT' }).returning();
    await audit(req, org, 'CANTEEN_MENU_CREATED', 'CANTEEN_MENU', id, row.mealDescription);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/canteen/menus/:id/status', ...canteenManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(status)) throw new Error('Statut de menu invalide.');
    const [menu] = await db.select().from(canteenMenus).where(and(eq(canteenMenus.id, req.params.id), eq(canteenMenus.organizationId, org))).limit(1);
    if (!menu) return res.status(404).json({ error: 'Menu introuvable.' });
    if (menu.status === 'ARCHIVED' && status !== 'ARCHIVED') throw new Error('Un menu archivé ne peut pas être réactivé. Créez un nouveau menu.');
    if (status === 'PUBLISHED' && menu.status === 'ARCHIVED') throw new Error('Un menu archivé ne peut pas être publié.');
    const [updated] = await db.update(canteenMenus).set({ status })
      .where(and(eq(canteenMenus.id, menu.id), eq(canteenMenus.organizationId, org))).returning();
    await audit(req, org, 'CANTEEN_MENU_STATUS_CHANGED', 'CANTEEN_MENU', menu.id, status);
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/canteen/students', ...canteenRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName, matricule: students.matricule })
      .from(students).where(and(eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les élèves pour la cantine.' }); }
});

schoolOperationsRouter.get('/operations/canteen/subscriptions', ...canteenRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(canteenSubscriptions).where(eq(canteenSubscriptions.organizationId, org))); }
  catch { return res.status(500).json({ error: 'Impossible de charger les abonnements.' }); }
});
schoolOperationsRouter.post('/operations/canteen/subscriptions', ...canteenManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const studentId = requiredText(b.studentId, 'Élève', 100);
    const [student] = await db.select({ id: students.id }).from(students).where(and(eq(students.id, studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
    if (!student) throw new Error('Élève inscrit introuvable dans cet établissement.');
    const planType = String(b.planType || '');
    if (!['DAILY', 'MONTHLY', 'ANNUAL'].includes(planType)) throw new Error('Type d’abonnement invalide.');
    const validUntil = validDate(b.validUntil, 'Date de fin');
    if (validUntil < new Date().toISOString().slice(0, 10)) throw new Error('La date de fin ne peut pas être dans le passé.');
    const id = 'canteen_' + crypto.randomUUID();
    const row = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${studentId}))`);
      const [active] = await tx.select({ id: canteenSubscriptions.id }).from(canteenSubscriptions)
        .where(and(eq(canteenSubscriptions.organizationId, org), eq(canteenSubscriptions.studentId, studentId), eq(canteenSubscriptions.status, 'ACTIVE'))).limit(1);
      if (active) throw new Error('Cet élève possède déjà un abonnement cantine actif.');
      const [created] = await tx.insert(canteenSubscriptions).values({ id, organizationId: org, studentId, planType, validUntil, status: 'ACTIVE' }).returning();
      return created;
    });
    await audit(req, org, 'CANTEEN_SUBSCRIPTION_CREATED', 'CANTEEN_SUBSCRIPTION', id, studentId);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/canteen/subscriptions/:id/status', ...canteenManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['ACTIVE', 'SUSPENDED', 'ENDED'].includes(status)) throw new Error('Statut d’abonnement invalide.');
    const updated = await db.transaction(async (tx) => {
      const [subscription] = await tx.select().from(canteenSubscriptions)
        .where(and(eq(canteenSubscriptions.id, req.params.id), eq(canteenSubscriptions.organizationId, org))).limit(1);
      if (!subscription) return null;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${subscription.studentId}))`);
      if (subscription.status === 'ENDED' && status !== 'ENDED') throw new Error('Un abonnement terminé est définitif. Créez un nouvel abonnement.');
      if (status === 'ACTIVE' && subscription.status !== 'ACTIVE') {
        const [other] = await tx.select({ id: canteenSubscriptions.id }).from(canteenSubscriptions)
          .where(and(eq(canteenSubscriptions.organizationId, org), eq(canteenSubscriptions.studentId, subscription.studentId), eq(canteenSubscriptions.status, 'ACTIVE'), sql`${canteenSubscriptions.id} <> ${subscription.id}`)).limit(1);
        if (other) throw new Error('Cet élève possède déjà un autre abonnement actif.');
        const [student] = await tx.select({ id: students.id }).from(students)
          .where(and(eq(students.id, subscription.studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
        if (!student || subscription.validUntil < new Date().toISOString().slice(0, 10)) throw new Error('L’élève ou la période de validité n’est plus admissible.');
      }
      const [result] = await tx.update(canteenSubscriptions).set({ status })
        .where(and(eq(canteenSubscriptions.id, subscription.id), eq(canteenSubscriptions.organizationId, org))).returning();
      return result;
    });
    if (!updated) return res.status(404).json({ error: 'Abonnement introuvable.' });
    await audit(req, org, 'CANTEEN_SUBSCRIPTION_STATUS_CHANGED', 'CANTEEN_SUBSCRIPTION', updated.id, status);
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});

// 5. Inventory and stock movement ledger
schoolOperationsRouter.get('/operations/inventory/items', ...inventoryRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select().from(inventoryItems)
      .where(eq(inventoryItems.organizationId, org)).orderBy(inventoryItems.name);
    return res.json(rows.map((item) => ({ ...item, lowStock: item.quantity <= item.minThreshold })));
  } catch { return res.status(500).json({ error: 'Impossible de charger l’inventaire.' }); }
});

schoolOperationsRouter.post('/operations/inventory/items', ...inventoryManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const code = requiredText(b.code, 'Code article', 60).toLocaleUpperCase();
    const name = requiredText(b.name, 'Nom article', 160);
    const category = requiredText(b.category, 'Catégorie', 80);
    const quantity = Number(b.quantity ?? 0);
    const minThreshold = Number(b.minThreshold ?? 5);
    const unitValue = Number(b.unitValue ?? 0);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) throw new Error('Quantité initiale invalide.');
    if (!Number.isInteger(minThreshold) || minThreshold < 0 || minThreshold > 1000000) throw new Error('Le seuil minimum doit être un entier positif ou nul.');
    if (!Number.isFinite(unitValue) || unitValue < 0 || unitValue > 9999999999.99) throw new Error('Valeur unitaire invalide.');
    const unit = typeof b.unit === 'string' && b.unit.trim() ? requiredText(b.unit, 'Unité', 30) : 'UNITÉ';
    const id = 'item_' + crypto.randomUUID();
    const [row] = await db.transaction(async (tx) => {
      const [created] = await tx.insert(inventoryItems).values({
        id, organizationId: org, code, name, category, quantity, unit,
        minThreshold, unitValue: unitValue.toFixed(2),
      }).returning();
      if (quantity > 0) {
        await tx.insert(inventoryTransactions).values({
          id: 'stock_' + crypto.randomUUID(), organizationId: org, itemId: id,
          transactionType: 'ENTRY', quantity, reference: 'STOCK_INITIAL',
          performedByUserId: req.user!.id, date: new Date().toISOString().slice(0, 10),
          notes: 'Stock initial à la création de l’article',
        });
      }
      return [created];
    });
    await audit(req, org, 'INVENTORY_ITEM_CREATED', 'INVENTORY_ITEM', id, row.name);
    if (quantity > 0) await audit(req, org, 'INVENTORY_MOVEMENT', 'INVENTORY_ITEM', id, `ENTRY ${quantity} — stock initial`);
    return res.status(201).json({ ...row, lowStock: row.quantity <= row.minThreshold });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/inventory/transactions', ...inventoryRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: inventoryTransactions.id, itemId: inventoryTransactions.itemId,
      itemName: inventoryItems.name, transactionType: inventoryTransactions.transactionType,
      quantity: inventoryTransactions.quantity, reference: inventoryTransactions.reference,
      performedByUserId: inventoryTransactions.performedByUserId,
      date: inventoryTransactions.date, notes: inventoryTransactions.notes,
      createdAt: inventoryTransactions.createdAt,
    }).from(inventoryTransactions)
      .innerJoin(inventoryItems, and(eq(inventoryTransactions.itemId, inventoryItems.id), eq(inventoryItems.organizationId, org)))
      .where(eq(inventoryTransactions.organizationId, org))
      .orderBy(desc(inventoryTransactions.createdAt));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les mouvements de stock.' }); }
});

schoolOperationsRouter.post('/operations/inventory/transactions', ...inventoryManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const itemId = requiredText(b.itemId, 'Article', 100);
    const type = String(b.transactionType || '');
    if (!['ENTRY', 'EXIT', 'ADJUSTMENT'].includes(type)) throw new Error('Type de mouvement invalide.');
    const qty = type === 'ADJUSTMENT'
      ? Number(b.quantity)
      : positiveInt(b.quantity, 'Quantité', 1000000);
    if (!Number.isInteger(qty) || qty < 0 || qty > 1000000 || (type !== 'ADJUSTMENT' && qty === 0)) {
      throw new Error(type === 'ADJUSTMENT' ? 'Le stock ajusté doit être un entier compris entre 0 et 1 000 000.' : 'La quantité doit être un entier positif.');
    }
    const date = validDate(b.date || new Date().toISOString().slice(0, 10), 'Date');
    const reference = typeof b.reference === 'string' ? b.reference.trim().slice(0, 100) : '';
    const notes = typeof b.notes === 'string' ? b.notes.trim().slice(0, 1000) : '';
    const result = await db.transaction(async (tx) => {
      const [item] = await tx.select().from(inventoryItems)
        .where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.organizationId, org))).for('update');
      if (!item) throw new Error('Article introuvable dans cet établissement.');
      const next = type === 'ENTRY' ? item.quantity + qty : type === 'EXIT' ? item.quantity - qty : qty;
      if (next < 0) throw new Error('Stock insuffisant pour cette sortie.');
      if (next > 1000000) throw new Error('Le stock ne peut pas dépasser 1 000 000 unités.');
      const [movement] = await tx.insert(inventoryTransactions).values({
        id: 'stock_' + crypto.randomUUID(), organizationId: org, itemId,
        transactionType: type, quantity: qty, reference,
        performedByUserId: req.user!.id, date, notes,
      }).returning();
      await tx.update(inventoryItems).set({ quantity: next })
        .where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.organizationId, org)));
      return { movement, previousQuantity: item.quantity, resultingQuantity: next };
    });
    await audit(req, org, 'INVENTORY_MOVEMENT', 'INVENTORY_TRANSACTION', result.movement.id,
      `${type} ${qty} — ${itemId}; stock ${result.previousQuantity} → ${result.resultingQuantity}`);
    return res.status(201).json({
      ...result.movement, previousQuantity: result.previousQuantity,
      resultingQuantity: result.resultingQuantity,
    });
  } catch (e) { return fail(res, e); }
});

// 6. Maintenance: incident register, assigned work, costs and immutable event history.
schoolOperationsRouter.get('/operations/maintenance/personnel', ...maintenanceRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true)))
      .orderBy(users.fullName);
    return res.json(rows.filter((person) => ['DIRECTION', 'SERVICES_SCOLAIRES', 'ADMINISTRATION', 'RH', 'PROFESSEUR'].includes(person.role || '')));
  } catch { return res.status(500).json({ error: 'Impossible de charger le personnel.' }); }
});

schoolOperationsRouter.get('/operations/maintenance', ...maintenanceRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: maintenanceTickets.id, organizationId: maintenanceTickets.organizationId,
      title: maintenanceTickets.title, description: maintenanceTickets.description, asset: maintenanceTickets.asset,
      assetType: maintenanceTickets.assetType, priority: maintenanceTickets.priority, status: maintenanceTickets.status,
      assignedTo: maintenanceTickets.assignedTo, assignedToUserId: maintenanceTickets.assignedToUserId,
      assigneeName: users.fullName, dueDate: maintenanceTickets.dueDate, cost: maintenanceTickets.cost,
      actualCost: maintenanceTickets.actualCost, reportedByUserId: maintenanceTickets.reportedByUserId,
      completedAt: maintenanceTickets.completedAt, createdAt: maintenanceTickets.createdAt, updatedAt: maintenanceTickets.updatedAt,
    }).from(maintenanceTickets)
      .leftJoin(users, and(eq(maintenanceTickets.assignedToUserId, users.id), eq(users.organizationId, org)))
      .where(eq(maintenanceTickets.organizationId, org)).orderBy(desc(maintenanceTickets.createdAt));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les interventions.' }); }
});

schoolOperationsRouter.get('/operations/maintenance/:id/events', ...maintenanceRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [ticket] = await db.select({ id: maintenanceTickets.id }).from(maintenanceTickets)
      .where(and(eq(maintenanceTickets.id, req.params.id), eq(maintenanceTickets.organizationId, org))).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Intervention introuvable.' });
    const events = await db.select({
      id: maintenanceTicketEvents.id, eventType: maintenanceTicketEvents.eventType,
      previousStatus: maintenanceTicketEvents.previousStatus, nextStatus: maintenanceTicketEvents.nextStatus,
      note: maintenanceTicketEvents.note, performedByUserId: maintenanceTicketEvents.performedByUserId,
      performerName: users.fullName, createdAt: maintenanceTicketEvents.createdAt,
    }).from(maintenanceTicketEvents)
      .leftJoin(users, eq(maintenanceTicketEvents.performedByUserId, users.id))
      .where(and(eq(maintenanceTicketEvents.ticketId, ticket.id), eq(maintenanceTicketEvents.organizationId, org)))
      .orderBy(desc(maintenanceTicketEvents.createdAt));
    return res.json(events);
  } catch { return res.status(500).json({ error: 'Impossible de charger l’historique.' }); }
});

schoolOperationsRouter.post('/operations/maintenance', ...maintenanceManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const priority = String(b.priority || 'MEDIUM');
    const assetType = String(b.assetType || 'EQUIPMENT');
    if (!['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority)) throw new Error('Priorité invalide.');
    if (!['EQUIPMENT', 'ROOM', 'BUILDING', 'OTHER'].includes(assetType)) throw new Error('Type de bien invalide.');
    const estimate = Number(b.cost ?? 0);
    if (!Number.isFinite(estimate) || estimate < 0 || estimate > 9999999999.99) throw new Error('Coût estimé invalide.');
    const dueDate = b.dueDate ? validDate(b.dueDate, 'Échéance') : null;
    const assignedToUserId = b.assignedToUserId ? requiredText(b.assignedToUserId, 'Responsable', 100) : null;
    if (assignedToUserId) {
      const [person] = await db.select({ id: users.id }).from(users)
        .where(and(eq(users.id, assignedToUserId), eq(users.organizationId, org), eq(users.isActive, true))).limit(1);
      if (!person) throw new Error('Le responsable doit être un compte actif de cet établissement.');
    }
    const id = 'maint_' + crypto.randomUUID();
    const row = await db.transaction(async (tx) => {
      const [created] = await tx.insert(maintenanceTickets).values({
        id, organizationId: org, title: requiredText(b.title, 'Titre', 180),
        description: requiredText(b.description, 'Description', 3000),
        asset: requiredText(b.asset, 'Équipement/local', 160), assetType, priority,
        status: 'PENDING', assignedTo: '', assignedToUserId, dueDate,
        cost: estimate.toFixed(2), actualCost: '0.00', reportedByUserId: req.user!.id,
      }).returning();
      await tx.insert(maintenanceTicketEvents).values({
        id: 'maint_event_' + crypto.randomUUID(), organizationId: org, ticketId: id,
        eventType: 'CREATED', nextStatus: 'PENDING', note: 'Incident déclaré',
        performedByUserId: req.user!.id,
      });
      return created;
    });
    await audit(req, org, 'MAINTENANCE_TICKET_CREATED', 'MAINTENANCE_TICKET', id, row.title);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/maintenance/:id/status', ...maintenanceManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['PENDING', 'IN_PROGRESS', 'SUSPENDED', 'COMPLETED', 'CANCELLED'].includes(status)) throw new Error('Statut invalide.');
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
    const row = await db.transaction(async (tx) => {
      // Serialize all lifecycle changes for this ticket, including competing requests.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${req.params.id}))`);
      const [current] = await tx.select({ id: maintenanceTickets.id, status: maintenanceTickets.status })
        .from(maintenanceTickets).where(and(eq(maintenanceTickets.id, req.params.id), eq(maintenanceTickets.organizationId, org)))
        .for('update').limit(1);
      if (!current) return null;
      const allowed: Record<string, string[]> = {
        PENDING: ['IN_PROGRESS', 'CANCELLED'],
        IN_PROGRESS: ['SUSPENDED', 'COMPLETED', 'CANCELLED'],
        SUSPENDED: ['IN_PROGRESS', 'CANCELLED'],
        COMPLETED: [], CANCELLED: [],
      };
      if (current.status === status) throw new Error('Cette intervention possède déjà ce statut.');
      if (!(allowed[current.status] || []).includes(status)) throw new Error('Transition de statut non autorisée pour cette intervention.');
      const completedAt = status === 'COMPLETED' ? new Date() : null;
      const [updated] = await tx.update(maintenanceTickets).set({ status, completedAt, updatedAt: new Date() })
        .where(and(
          eq(maintenanceTickets.id, current.id),
          eq(maintenanceTickets.organizationId, org),
          eq(maintenanceTickets.status, current.status),
        )).returning();
      if (!updated) throw new Error('Cette intervention a été modifiée par une autre opération. Rechargez-la avant de réessayer.');
      await tx.insert(maintenanceTicketEvents).values({
        id: 'maint_event_' + crypto.randomUUID(), organizationId: org, ticketId: current.id,
        eventType: 'STATUS_CHANGED', previousStatus: current.status, nextStatus: status,
        note, performedByUserId: req.user!.id,
      });
      return updated;
    });
    if (!row) return res.status(404).json({ error: 'Intervention introuvable.' });
    await audit(req, org, 'MAINTENANCE_STATUS_CHANGED', 'MAINTENANCE_TICKET', row.id, status);
    return res.json(row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/maintenance/:id/costs', ...maintenanceManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const actualCost = Number(req.body?.actualCost);
    if (!Number.isFinite(actualCost) || actualCost < 0 || actualCost > 9999999999.99) throw new Error('Coût réel invalide.');
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '';
    const updated = await db.transaction(async (tx) => {
      const [current] = await tx.select({ id: maintenanceTickets.id, status: maintenanceTickets.status })
        .from(maintenanceTickets).where(and(eq(maintenanceTickets.id, req.params.id), eq(maintenanceTickets.organizationId, org)))
        .for('update').limit(1);
      if (!current) return null;
      if (current.status === 'CANCELLED') throw new Error('Impossible de modifier les coûts d’une intervention annulée.');
      const [row] = await tx.update(maintenanceTickets).set({ actualCost: actualCost.toFixed(2), updatedAt: new Date() })
        .where(and(eq(maintenanceTickets.id, current.id), eq(maintenanceTickets.organizationId, org))).returning();
      await tx.insert(maintenanceTicketEvents).values({
        id: 'maint_event_' + crypto.randomUUID(), organizationId: org, ticketId: current.id,
        eventType: 'COST_UPDATED', note: note || 'Coût réel mis à jour',
        performedByUserId: req.user!.id,
      });
      return row;
    });
    if (!updated) return res.status(404).json({ error: 'Intervention introuvable.' });
    await audit(req, org, 'MAINTENANCE_COST_UPDATED', 'MAINTENANCE_TICKET', updated.id, actualCost.toFixed(2));
    return res.json(updated);
  } catch (e) { return fail(res, e); }
});

// 7. Human resources: employee records, contracts, leave and payroll
schoolOperationsRouter.get('/operations/hr/users', ...hrRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true)));
    return res.json(rows.filter((item) => !['ELEVE', 'PARENT', 'PLATFORM_SUPERADMIN'].includes(item.role || '')));
  } catch { return res.status(500).json({ error: 'Impossible de charger les comptes du personnel.' }); }
});

schoolOperationsRouter.get('/operations/hr/employees', ...hrRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.select({ id: hrEmployees.id, organizationId: hrEmployees.organizationId, userId: hrEmployees.userId, employeeName: users.fullName, matricule: hrEmployees.matricule, department: hrEmployees.department, position: hrEmployees.position, hireDate: hrEmployees.hireDate, status: hrEmployees.status, createdAt: hrEmployees.createdAt }).from(hrEmployees).innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).where(eq(hrEmployees.organizationId, org)); await audit(req, org, 'HR_EMPLOYEE_RECORDS_VIEWED', 'HR_EMPLOYEE', org, `Consultation de ${rows.length} dossier(s) RH.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger les dossiers RH.' }); }
});
schoolOperationsRouter.get('/operations/hr/payroll/employees', ...payrollRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: hrEmployees.id, employeeName: users.fullName, matricule: hrEmployees.matricule,
      department: hrEmployees.department, position: hrEmployees.position,
      baseSalary: hrEmployees.baseSalary, status: hrEmployees.status,
    }).from(hrEmployees)
      .innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org)))
      .where(and(eq(hrEmployees.organizationId, org), eq(hrEmployees.status, 'ACTIVE')))
      .orderBy(users.fullName);
    await audit(req, org, 'HR_PAYROLL_EMPLOYEE_LOOKUP_VIEWED', 'HR_EMPLOYEE', org, `Consultation de ${rows.length} dossier(s) de paie.`);
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les dossiers employés autorisés pour la paie.' }); }
});

schoolOperationsRouter.post('/operations/hr/employees', ...hrEmployeeManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const userId = requiredText(b.userId, 'Compte utilisateur', 100);
    const matricule = requiredText(b.matricule, 'Matricule', 60).toUpperCase();
    const salary = Number(b.baseSalary);
    if (!Number.isFinite(salary) || salary < 0 || salary > 100000000) throw new Error('Salaire de base invalide.');
    const department = requiredText(b.department, 'Service', 100);
    const position = requiredText(b.position, 'Fonction', 100);
    const hireDate = validDate(b.hireDate, 'Date d’embauche');
    const result = await db.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-user:${userId}`}))`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-matricule:${matricule.toLowerCase()}`}))`);
      const [u] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.id, userId), eq(users.organizationId, org), eq(users.isActive, true))).limit(1);
      if (!u) throw new Error('Le compte utilisateur doit être actif et appartenir à cet établissement.');
      const byUser = await tx.select({ id: hrEmployees.id }).from(hrEmployees)
        .where(and(eq(hrEmployees.organizationId, org), eq(hrEmployees.userId, userId))).limit(1);
      if (byUser.length) throw new Error('Ce compte possède déjà un dossier RH dans cet établissement.');
      const byMatricule = await tx.select({ id: hrEmployees.id }).from(hrEmployees)
        .where(and(eq(hrEmployees.organizationId, org), sql`lower(trim(${hrEmployees.matricule})) = ${matricule.toLowerCase()}`)).limit(1);
      if (byMatricule.length) throw new Error('Ce matricule est déjà utilisé dans cet établissement.');
      const id = 'hr_' + crypto.randomUUID();
      const [row] = await tx.insert(hrEmployees).values({
        id, organizationId: org, userId, matricule, department, position, hireDate,
        baseSalary: salary.toFixed(2), status: 'ACTIVE',
      }).returning();
      return row;
    });
    await audit(req, org, 'HR_EMPLOYEE_CREATED', 'HR_EMPLOYEE', result.id, result.matricule);
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/hr/employees/:id/status', ...hrEmployeeManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['ACTIVE', 'SUSPENDED', 'ENDED'].includes(status)) throw new Error('Statut du dossier employé invalide.');
    const result = await db.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-status:${req.params.id}`}))`);
      const [current] = await tx.select({ id: hrEmployees.id, status: hrEmployees.status })
        .from(hrEmployees).where(and(eq(hrEmployees.id, req.params.id), eq(hrEmployees.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status === 'ENDED') return { kind: 'TERMINAL' as const };
      const allowed: Record<string, string[]> = { ACTIVE: ['SUSPENDED', 'ENDED'], SUSPENDED: ['ACTIVE', 'ENDED'] };
      if (current.status === status) return { kind: 'UNCHANGED' as const };
      if (!(allowed[current.status] || []).includes(status)) return { kind: 'INVALID' as const };
      const [row] = await tx.update(hrEmployees).set({ status })
        .where(and(eq(hrEmployees.id, current.id), eq(hrEmployees.organizationId, org), eq(hrEmployees.status, current.status)))
        .returning();
      return row ? { kind: 'UPDATED' as const, row } : { kind: 'CONFLICT' as const };
    });
    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Dossier employé introuvable.' });
    if (result.kind === 'TERMINAL') return res.status(409).json({ error: 'Un dossier employé terminé ne peut pas être réactivé.' });
    if (result.kind === 'UNCHANGED') return res.status(409).json({ error: 'Ce dossier possède déjà ce statut.' });
    if (result.kind === 'INVALID') return res.status(400).json({ error: 'Transition de statut non autorisée.' });
    if (result.kind === 'CONFLICT') return res.status(409).json({ error: 'Ce dossier a été modifié par une autre opération.' });
    await audit(req, org, 'HR_EMPLOYEE_STATUS_CHANGED', 'HR_EMPLOYEE', result.row.id, status);
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/hr/contracts', ...hrRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.select({ id: hrContracts.id, employeeId: hrContracts.employeeId, employeeName: users.fullName, employeeMatricule: hrEmployees.matricule, contractType: hrContracts.contractType, startDate: hrContracts.startDate, endDate: hrContracts.endDate, terms: hrContracts.terms, status: hrContracts.status, createdAt: hrContracts.createdAt }).from(hrContracts).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrContracts.employeeId), eq(hrEmployees.organizationId, org))).innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).where(eq(hrContracts.organizationId, org)); await audit(req, org, 'HR_CONTRACTS_VIEWED', 'HR_CONTRACT', org, `Consultation de ${rows.length} contrat(s) RH.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger les contrats.' }); }
});
schoolOperationsRouter.post('/operations/hr/contracts', ...hrManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const employeeId = requiredText(b.employeeId, 'Employé', 100); const type = String(b.contractType || '');
    if (!['CDI', 'CDD', 'VACATION'].includes(type)) throw new Error('Type de contrat invalide.');
    const startDate = validDate(b.startDate, 'Début du contrat');
    const endDate = b.endDate ? validDate(b.endDate, 'Fin du contrat') : null;
    if (endDate && endDate < startDate) throw new Error('La fin du contrat ne peut pas précéder son début.');
    const result = await db.transaction(async (tx: any) => {
      const lockKey = `hr-contract:${org}:${employeeId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const [employee] = await tx.select({ id: hrEmployees.id, status: hrEmployees.status }).from(hrEmployees)
        .where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org))).limit(1);
      if (!employee || employee.status !== 'ACTIVE') throw new Error('Un dossier employé actif est requis pour créer un contrat.');
      const overlapping = await tx.select({ id: hrContracts.id }).from(hrContracts).where(and(
        eq(hrContracts.organizationId, org),
        eq(hrContracts.employeeId, employeeId),
        eq(hrContracts.status, 'ACTIVE'),
        sql`(${hrContracts.endDate} IS NULL OR ${hrContracts.endDate} >= ${startDate})`,
        ...(endDate ? [sql`${hrContracts.startDate} <= ${endDate}`] : []),
      )).limit(1);
      if (overlapping.length) throw new Error('Un contrat actif chevauche déjà cette période pour cet employé.');
      const id = 'contract_' + crypto.randomUUID();
      const [row] = await tx.insert(hrContracts).values({
        id, organizationId: org, employeeId, contractType: type, startDate, endDate,
        terms: typeof b.terms === 'string' ? b.terms.slice(0, 3000) : '', status: 'ACTIVE',
      }).returning();
      return row;
    });
    await audit(req, org, 'HR_CONTRACT_CREATED', 'HR_CONTRACT', result.id, employeeId);
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/hr/contracts/:id/status', ...hrManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['TERMINATED', 'EXPIRED'].includes(status)) throw new Error('Statut de clôture du contrat invalide.');
    const result = await db.transaction(async (tx: any) => {
      const [current] = await tx.select({
        id: hrContracts.id, status: hrContracts.status, employeeId: hrContracts.employeeId,
        endDate: hrContracts.endDate,
      }).from(hrContracts).where(and(eq(hrContracts.id, req.params.id), eq(hrContracts.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status !== 'ACTIVE') return { kind: 'CONFLICT' as const };
      if (status === 'EXPIRED' && (!current.endDate || current.endDate > new Date().toISOString().slice(0, 10))) {
        return { kind: 'NOT_EXPIRED' as const };
      }
      const [row] = await tx.update(hrContracts).set({ status })
        .where(and(eq(hrContracts.id, current.id), eq(hrContracts.organizationId, org), eq(hrContracts.status, 'ACTIVE')))
        .returning();
      return row ? { kind: 'UPDATED' as const, row } : { kind: 'CONFLICT' as const };
    });
    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Contrat introuvable.' });
    if (result.kind === 'CONFLICT') return res.status(409).json({ error: 'Ce contrat est déjà clôturé ou a été modifié.' });
    if (result.kind === 'NOT_EXPIRED') return res.status(400).json({ error: 'Un contrat ne peut être marqué expiré qu’après sa date de fin.' });
    await audit(req, org, 'HR_CONTRACT_CLOSED', 'HR_CONTRACT', result.row.id, status);
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/hr/leaves', ...hrRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.select({ id: hrLeaves.id, employeeId: hrLeaves.employeeId, employeeName: users.fullName, employeeMatricule: hrEmployees.matricule, leaveType: hrLeaves.leaveType, startDate: hrLeaves.startDate, endDate: hrLeaves.endDate, reason: hrLeaves.reason, status: hrLeaves.status, approvedByUserId: hrLeaves.approvedByUserId, createdByUserId: hrLeaves.createdByUserId, decidedByUserId: hrLeaves.decidedByUserId, decidedAt: hrLeaves.decidedAt, createdAt: hrLeaves.createdAt }).from(hrLeaves).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrLeaves.employeeId), eq(hrEmployees.organizationId, org))).innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).where(eq(hrLeaves.organizationId, org)).orderBy(desc(hrLeaves.createdAt)); await audit(req, org, 'HR_LEAVES_VIEWED', 'HR_LEAVE', org, `Consultation de ${rows.length} demande(s) de congé.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger les congés.' }); }
});
schoolOperationsRouter.post('/operations/hr/leaves', ...hrManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const employeeId = requiredText(b.employeeId, 'Employé', 100); const leaveType = String(b.leaveType || '');
    if (!['ANNUAL', 'SICK', 'MATERNITY', 'SPECIAL'].includes(leaveType)) throw new Error('Type de congé invalide.');
    const startDate = validDate(b.startDate, 'Début');
    const endDate = validDate(b.endDate, 'Fin');
    if (endDate < startDate) throw new Error('La date de fin du congé doit être égale ou postérieure à la date de début.');
    const result = await db.transaction(async (tx: any) => {
      const lockKey = `hr-leave:${org}:${employeeId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const [employee] = await tx.select({ id: hrEmployees.id, status: hrEmployees.status }).from(hrEmployees)
        .where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org))).limit(1);
      if (!employee || employee.status !== 'ACTIVE') throw new Error('Un dossier employé actif est requis pour enregistrer un congé.');
      const overlapping = await tx.select({ id: hrLeaves.id }).from(hrLeaves).where(and(
        eq(hrLeaves.organizationId, org), eq(hrLeaves.employeeId, employeeId),
        sql`${hrLeaves.status} IN ('PENDING', 'APPROVED')`,
        sql`${hrLeaves.startDate} <= ${endDate}`,
        sql`${hrLeaves.endDate} >= ${startDate}`,
      )).limit(1);
      if (overlapping.length) throw new Error('Une demande de congé en attente ou approuvée chevauche déjà cette période.');
      const id = 'leave_' + crypto.randomUUID();
      const [row] = await tx.insert(hrLeaves).values({
        id, organizationId: org, employeeId, leaveType, startDate, endDate,
        reason: requiredText(b.reason, 'Motif', 1000), status: 'PENDING', createdByUserId: req.user!.id,
      }).returning();
      return row;
    });
    await audit(req, org, 'HR_LEAVE_CREATED', 'HR_LEAVE', result.id, employeeId);
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.patch('/operations/hr/leaves/:id/status', ...hrManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['APPROVED', 'REJECTED'].includes(status)) throw new Error('Décision invalide.');
    const result = await db.transaction(async (tx: any) => {
      const [current] = await tx.select({
        id: hrLeaves.id, status: hrLeaves.status, employeeId: hrLeaves.employeeId,
        startDate: hrLeaves.startDate, endDate: hrLeaves.endDate,
      }).from(hrLeaves).where(and(eq(hrLeaves.id, req.params.id), eq(hrLeaves.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status !== 'PENDING') return { kind: 'CONFLICT' as const };
      const lockKey = `hr-leave:${org}:${current.employeeId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      if (status === 'APPROVED') {
        const overlapping = await tx.select({ id: hrLeaves.id }).from(hrLeaves).where(and(
          eq(hrLeaves.organizationId, org), eq(hrLeaves.employeeId, current.employeeId),
          sql`${hrLeaves.id} <> ${current.id}`,
          eq(hrLeaves.status, 'APPROVED'),
          sql`${hrLeaves.startDate} <= ${current.endDate}`,
          sql`${hrLeaves.endDate} >= ${current.startDate}`,
        )).limit(1);
        if (overlapping.length) return { kind: 'OVERLAP' as const };
      }
      const [row] = await tx.update(hrLeaves).set({
        status, approvedByUserId: status === 'APPROVED' ? req.user!.id : null,
        decidedByUserId: req.user!.id, decidedAt: new Date(),
      }).where(and(eq(hrLeaves.id, current.id), eq(hrLeaves.organizationId, org), eq(hrLeaves.status, 'PENDING'))).returning();
      return row ? { kind: 'UPDATED' as const, row } : { kind: 'CONFLICT' as const };
    });
    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Demande de congé introuvable.' });
    if (result.kind === 'CONFLICT') return res.status(409).json({ error: 'Cette demande a déjà été traitée ou modifiée.' });
    if (result.kind === 'OVERLAP') return res.status(409).json({ error: 'Un congé déjà approuvé chevauche cette période.' });
    await audit(req, org, 'HR_LEAVE_DECIDED', 'HR_LEAVE', result.row.id, status);
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/hr/payroll', ...payrollRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.select({ id: hrPayroll.id, employeeId: hrPayroll.employeeId, employeeName: users.fullName, employeeMatricule: hrEmployees.matricule, period: hrPayroll.period, baseSalary: hrPayroll.baseSalary, deductions: hrPayroll.deductions, allowances: hrPayroll.allowances, netSalary: hrPayroll.netSalary, status: hrPayroll.status, createdByUserId: hrPayroll.createdByUserId, approvedByUserId: hrPayroll.approvedByUserId, approvedAt: hrPayroll.approvedAt, paymentDate: hrPayroll.paymentDate, createdAt: hrPayroll.createdAt }).from(hrPayroll).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrPayroll.employeeId), eq(hrEmployees.organizationId, org))).innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).where(eq(hrPayroll.organizationId, org)).orderBy(desc(hrPayroll.period)); await audit(req, org, 'HR_PAYROLL_VIEWED', 'HR_PAYROLL', org, `Consultation de ${rows.length} ligne(s) de paie.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger la paie.' }); }
});
schoolOperationsRouter.post('/operations/hr/payroll', ...payrollManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const employeeId = requiredText(b.employeeId, 'Employé', 100);
    const [employee] = await db.select().from(hrEmployees).where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org))).limit(1);
    if (!employee || employee.status !== 'ACTIVE') throw new Error('Un dossier employé actif est requis pour créer une fiche de paie.');
    const period = requiredText(b.period, 'Période', 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('La période doit être un mois valide au format AAAA-MM.');
    const base = Number(b.baseSalary ?? employee.baseSalary), deductions = Number(b.deductions || 0), allowances = Number(b.allowances || 0);
    if (![base, deductions, allowances].every(n => Number.isFinite(n) && n >= 0) || deductions > base + allowances) throw new Error('Montants de paie invalides.');
    // Serialize payroll creation for this employee and period so concurrent requests
    // cannot create duplicate salary lines.
    const result = await db.transaction(async (tx: any) => {
      const lockKey = `hr-payroll:${org}:${employeeId}:${period}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const existing = await tx.select({ id: hrPayroll.id }).from(hrPayroll)
        .where(and(
          eq(hrPayroll.organizationId, org),
          eq(hrPayroll.employeeId, employeeId),
          eq(hrPayroll.period, period),
        )).limit(1);
      if (existing.length) {
        throw new Error('Une fiche de paie existe déjà pour cet employé et cette période.');
      }
      const id = 'payroll_' + crypto.randomUUID();
      const [row] = await tx.insert(hrPayroll).values({
        id, organizationId: org, employeeId, period,
        baseSalary: base.toFixed(2), deductions: deductions.toFixed(2),
        allowances: allowances.toFixed(2),
        netSalary: (base + allowances - deductions).toFixed(2),
        status: 'DRAFT',
        createdByUserId: req.user!.id,
      }).returning();
      return row;
    });
    await audit(req, org, 'HR_PAYROLL_CREATED', 'HR_PAYROLL', result.id, period);
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});

// Payroll approval is a maker-checker action: the creator cannot approve their own draft.
schoolOperationsRouter.post('/operations/hr/payroll/:id/approve', ...payrollManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const result = await db.transaction(async (tx: any) => {
      const [current] = await tx.select({
        id: hrPayroll.id,
        status: hrPayroll.status,
        createdByUserId: hrPayroll.createdByUserId,
      }).from(hrPayroll)
        .where(and(eq(hrPayroll.id, req.params.id), eq(hrPayroll.organizationId, org)))
        .limit(1)
        .for('update');
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status !== 'DRAFT') return { kind: 'CONFLICT' as const };
      if (!current.createdByUserId) return { kind: 'LEGACY' as const };
      if (current.createdByUserId === req.user!.id) return { kind: 'SELF_APPROVAL' as const };
      const [updated] = await tx.update(hrPayroll).set({
        status: 'APPROVED',
        approvedByUserId: req.user!.id,
        approvedAt: new Date(),
      }).where(and(
        eq(hrPayroll.id, current.id),
        eq(hrPayroll.organizationId, org),
        eq(hrPayroll.status, 'DRAFT'),
      )).returning();
      return updated ? { kind: 'APPROVED' as const, row: updated } : { kind: 'CONFLICT' as const };
    });
    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Fiche de paie introuvable.' });
    if (result.kind === 'CONFLICT') return res.status(409).json({ error: 'Cette fiche de paie a déjà été traitée.' });
    if (result.kind === 'LEGACY') return res.status(409).json({ error: 'Cette fiche historique ne possède pas de créateur vérifiable et ne peut pas être approuvée automatiquement. Recréez-la selon la procédure de votre établissement.' });
    if (result.kind === 'SELF_APPROVAL') return res.status(403).json({ error: 'Le créateur d’une fiche de paie ne peut pas approuver sa propre fiche.' });
    await audit(req, org, 'HR_PAYROLL_APPROVED', 'HR_PAYROLL', result.row.id, 'Approbation par un utilisateur distinct du créateur.');
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});

// Payroll payment is recorded only after independent approval; the date is explicit and immutable.
schoolOperationsRouter.post('/operations/hr/payroll/:id/pay', ...payrollManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const paymentDate = validDate(req.body?.paymentDate || new Date().toISOString().slice(0, 10), 'Date de paiement');
    if (paymentDate > new Date().toISOString().slice(0, 10)) throw new Error('La date de paiement ne peut pas être dans le futur.');
    const result = await db.transaction(async (tx: any) => {
      const [current] = await tx.select({ id: hrPayroll.id, status: hrPayroll.status })
        .from(hrPayroll).where(and(eq(hrPayroll.id, req.params.id), eq(hrPayroll.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status !== 'APPROVED') return { kind: 'CONFLICT' as const };
      const [row] = await tx.update(hrPayroll).set({ status: 'PAID', paymentDate })
        .where(and(eq(hrPayroll.id, current.id), eq(hrPayroll.organizationId, org), eq(hrPayroll.status, 'APPROVED')))
        .returning();
      return row ? { kind: 'PAID' as const, row } : { kind: 'CONFLICT' as const };
    });
    if (result.kind === 'NOT_FOUND') return res.status(404).json({ error: 'Fiche de paie introuvable.' });
    if (result.kind === 'CONFLICT') return res.status(409).json({ error: 'Seule une fiche approuvée peut être marquée comme payée.' });
    await audit(req, org, 'HR_PAYROLL_PAID', 'HR_PAYROLL', result.row.id, paymentDate);
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});

// Private payslips: an authenticated employee can retrieve only their own approved or paid records.
schoolOperationsRouter.get('/operations/hr/me/payslips', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({
      id: hrPayroll.id,
      period: hrPayroll.period,
      baseSalary: hrPayroll.baseSalary,
      allowances: hrPayroll.allowances,
      deductions: hrPayroll.deductions,
      netSalary: hrPayroll.netSalary,
      status: hrPayroll.status,
      approvedAt: hrPayroll.approvedAt,
      paymentDate: hrPayroll.paymentDate,
      employeeName: users.fullName,
      employeeMatricule: hrEmployees.matricule,
      department: hrEmployees.department,
      position: hrEmployees.position,
    }).from(hrPayroll)
      .innerJoin(hrEmployees, and(eq(hrEmployees.id, hrPayroll.employeeId), eq(hrEmployees.organizationId, org)))
      .innerJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org)))
      .where(and(
        eq(hrPayroll.organizationId, org),
        eq(hrEmployees.userId, req.user!.id),
        sql`${hrPayroll.status} IN ('APPROVED', 'PAID')`,
      ))
      .orderBy(desc(hrPayroll.period));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    await audit(req, org, 'HR_OWN_PAYSLIPS_VIEWED', 'HR_PAYROLL', req.user!.id, `Consultation de ${rows.length} bulletin(s) personnel(s).`);
    return res.json(rows);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger vos bulletins de paie.' });
  }
});

// 8. Confidential student health records (strict permission, no-store responses and metadata-only history)
schoolOperationsRouter.get('/operations/health/students', ...healthRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const rows = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName, matricule: students.matricule })
      .from(students).where(and(eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les élèves pour les dossiers de santé.' }); }
});

schoolOperationsRouter.get('/operations/health', ...healthRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    // The directory never returns allergy details, emergency instructions or medical notes.
    const rows = await db.select({
      id: healthRecords.id,
      studentId: healthRecords.studentId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      matricule: students.matricule,
      bloodGroup: healthRecords.bloodGroup,
      hasAllergies: sql<boolean>`length(trim(coalesce(${healthRecords.allergies}, ''))) > 0`,
      updatedAt: healthRecords.updatedAt,
      reviewedAt: healthRecords.reviewedAt,
    }).from(healthRecords)
      .innerJoin(students, and(eq(students.id, healthRecords.studentId), eq(students.organizationId, org)))
      .where(eq(healthRecords.organizationId, org))
      .orderBy(desc(healthRecords.updatedAt));
    await audit(req, org, 'STUDENT_HEALTH_RECORDS_VIEWED', 'HEALTH_RECORD', org, `Consultation de ${rows.length} résumé(s) de dossier médical.`);
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les dossiers médicaux.' }); }
});

schoolOperationsRouter.get('/operations/health/:studentId/events', ...healthRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const [record] = await db.select({ id: healthRecords.id }).from(healthRecords)
      .where(and(eq(healthRecords.studentId, req.params.studentId), eq(healthRecords.organizationId, org))).limit(1);
    if (!record) return res.status(404).json({ error: 'Dossier médical introuvable.' });
    const events = await db.select({
      id: healthRecordEvents.id,
      eventType: healthRecordEvents.eventType,
      changedFields: healthRecordEvents.changedFields,
      createdAt: healthRecordEvents.createdAt,
      performerName: users.fullName,
    }).from(healthRecordEvents)
      .innerJoin(users, eq(users.id, healthRecordEvents.performedByUserId))
      .where(and(eq(healthRecordEvents.organizationId, org), eq(healthRecordEvents.healthRecordId, record.id)))
      .orderBy(desc(healthRecordEvents.createdAt));
    await audit(req, org, 'STUDENT_HEALTH_HISTORY_VIEWED', 'HEALTH_RECORD', record.id, `Consultation de ${events.length} événement(s) de suivi.`);
    return res.json(events);
  } catch { return res.status(500).json({ error: 'Impossible de charger l’historique médical.' }); }
});

schoolOperationsRouter.get('/operations/health/:studentId', ...healthRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const [row] = await db.select().from(healthRecords)
      .where(and(eq(healthRecords.studentId, req.params.studentId), eq(healthRecords.organizationId, org))).limit(1);
    if (!row) return res.status(404).json({ error: 'Dossier médical introuvable.' });
    await audit(req, org, 'STUDENT_HEALTH_RECORD_VIEWED', 'HEALTH_RECORD', row.id, 'Consultation d’un dossier médical confidentiel.');
    return res.json(row);
  } catch { return res.status(500).json({ error: 'Impossible de charger le dossier médical.' }); }
});

schoolOperationsRouter.put('/operations/health/:studentId', ...healthManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const studentId = requiredText(req.params.studentId, 'Élève', 100);
    const b = req.body;
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error('Données du dossier médical invalides.');
    const optionalHealthText = (value: unknown, label: string, max: number) => {
      if (value === undefined || value === null) return '';
      if (typeof value !== 'string') throw new Error(`${label} doit être un texte.`);
      const normalized = value.trim();
      if (normalized.length > max) throw new Error(`${label} ne peut pas dépasser ${max} caractères.`);
      return normalized;
    };
    const bloodGroup = optionalHealthText(b.bloodGroup, 'Groupe sanguin', 5).toUpperCase();
    if (!['', 'UNKNOWN', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(bloodGroup)) {
      throw new Error('Groupe sanguin invalide.');
    }
    const values = {
      bloodGroup,
      allergies: optionalHealthText(b.allergies, 'Allergies', 1000),
      emergencyInstructions: optionalHealthText(b.emergencyInstructions, 'Consignes d’urgence', 2000),
      medicalNotes: optionalHealthText(b.medicalNotes, 'Notes médicales', 3000),
      confidential: true,
      updatedAt: new Date(),
      updatedByUserId: req.user!.id,
    };
    const result = await db.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${studentId}))`);
      const [student] = await tx.select({ id: students.id }).from(students)
        .where(and(eq(students.id, studentId), eq(students.organizationId, org))).limit(1);
      if (!student) return null;
      const [existing] = await tx.select().from(healthRecords)
        .where(and(eq(healthRecords.studentId, studentId), eq(healthRecords.organizationId, org)))
        .for('update').limit(1);
      const fieldNames = ['bloodGroup', 'allergies', 'emergencyInstructions', 'medicalNotes'] as const;
      const changedFields = existing
        ? fieldNames.filter((field) => (existing[field] || '') !== values[field])
        : [...fieldNames];
      if (existing && changedFields.length === 0) return { row: existing, changedFields, eventType: null as string | null };
      let row: any;
      let eventType: string;
      if (existing) {
        const [updated] = await tx.update(healthRecords).set({
          ...values, reviewedAt: null, reviewedByUserId: null,
        }).where(and(eq(healthRecords.id, existing.id), eq(healthRecords.organizationId, org))).returning();
        row = updated;
        eventType = 'UPDATED';
      } else {
        const [created] = await tx.insert(healthRecords).values({
          id: 'health_' + crypto.randomUUID(), organizationId: org, studentId,
          ...values, createdByUserId: req.user!.id,
        }).returning();
        row = created;
        eventType = 'CREATED';
      }
      await tx.insert(healthRecordEvents).values({
        id: 'health_event_' + crypto.randomUUID(), organizationId: org,
        healthRecordId: row.id, studentId, eventType, changedFields,
        performedByUserId: req.user!.id,
      });
      return { row, changedFields, eventType };
    });
    if (!result) return res.status(404).json({ error: 'Élève introuvable dans cet établissement.' });
    if (result.eventType) {
      await audit(req, org, result.eventType === 'CREATED' ? 'STUDENT_HEALTH_RECORD_CREATED' : 'STUDENT_HEALTH_RECORD_UPDATED',
        'HEALTH_RECORD', result.row.id, `Champs modifiés : ${result.changedFields.join(', ') || 'aucun'}.`);
    }
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/health/:studentId/review', ...healthManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  try {
    const result = await db.transaction(async (tx: any) => {
      const [row] = await tx.select().from(healthRecords)
        .where(and(eq(healthRecords.studentId, req.params.studentId), eq(healthRecords.organizationId, org)))
        .for('update').limit(1);
      if (!row) return null;
      const reviewedAt = new Date();
      const [updated] = await tx.update(healthRecords).set({
        reviewedAt, reviewedByUserId: req.user!.id,
      }).where(and(eq(healthRecords.id, row.id), eq(healthRecords.organizationId, org))).returning();
      await tx.insert(healthRecordEvents).values({
        id: 'health_event_' + crypto.randomUUID(), organizationId: org,
        healthRecordId: row.id, studentId: row.studentId, eventType: 'REVIEWED',
        changedFields: [], performedByUserId: req.user!.id,
      });
      return updated;
    });
    if (!result) return res.status(404).json({ error: 'Dossier médical introuvable.' });
    await audit(req, org, 'STUDENT_HEALTH_RECORD_REVIEWED', 'HEALTH_RECORD', result.id, 'Vérification périodique du dossier enregistrée.');
    return res.json(result);
  } catch (e) { return fail(res, e); }
});

// 9. Student discipline and safeguarding incidents
const disciplineNoStore = (res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
};

const disciplineStatusTransitions: Record<string, string[]> = {
  RECORDED: ['UNDER_REVIEW', 'DISMISSED'],
  UNDER_REVIEW: ['RESOLVED', 'DISMISSED'],
  RESOLVED: [],
  DISMISSED: [],
};

schoolOperationsRouter.get('/operations/discipline/students', ...disciplineRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const rows = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName, matricule: students.matricule })
      .from(students).where(and(eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les élèves pour la discipline.' }); }
});

schoolOperationsRouter.get('/operations/discipline/personnel', ...disciplineRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const rows = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true)));
    return res.json(rows.filter((row) => ['DIRECTION', 'SERVICES_SCOLAIRES', 'ADMINISTRATION'].includes(row.role)));
  } catch { return res.status(500).json({ error: 'Impossible de charger le personnel habilitable.' }); }
});

schoolOperationsRouter.get('/operations/discipline', ...disciplineRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const rows = await db.select({
      id: disciplineIncidents.id, studentId: disciplineIncidents.studentId,
      incidentDate: disciplineIncidents.incidentDate, incidentType: disciplineIncidents.incidentType,
      severity: disciplineIncidents.severity, status: disciplineIncidents.status,
      assignedToUserId: disciplineIncidents.assignedToUserId,
      createdAt: disciplineIncidents.createdAt, updatedAt: disciplineIncidents.updatedAt,
      studentFirstName: students.firstName, studentLastName: students.lastName,
      studentMatricule: students.matricule,
    }).from(disciplineIncidents)
      .innerJoin(students, and(eq(students.id, disciplineIncidents.studentId), eq(students.organizationId, org)))
      .where(eq(disciplineIncidents.organizationId, org))
      .orderBy(desc(disciplineIncidents.incidentDate), desc(disciplineIncidents.createdAt));
    await audit(req, org, 'DISCIPLINE_RECORDS_VIEWED', 'DISCIPLINE_INCIDENT', org, `Consultation de ${rows.length} résumé(s) d’incident(s).`);
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les incidents.' }); }
});

schoolOperationsRouter.get('/operations/discipline/:id/events', ...disciplineRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const incidentId = requiredText(req.params.id, 'Incident', 120);
    const [incident] = await db.select({ id: disciplineIncidents.id }).from(disciplineIncidents)
      .where(and(eq(disciplineIncidents.id, incidentId), eq(disciplineIncidents.organizationId, org))).limit(1);
    if (!incident) return res.status(404).json({ error: 'Incident introuvable.' });
    const rows = await db.select({
      id: disciplineIncidentEvents.id, eventType: disciplineIncidentEvents.eventType,
      fromStatus: disciplineIncidentEvents.fromStatus, toStatus: disciplineIncidentEvents.toStatus,
      changedFields: disciplineIncidentEvents.changedFields, createdAt: disciplineIncidentEvents.createdAt,
      performerName: users.fullName,
    }).from(disciplineIncidentEvents)
      .innerJoin(users, and(eq(users.id, disciplineIncidentEvents.performedByUserId), eq(users.organizationId, org)))
      .where(and(eq(disciplineIncidentEvents.organizationId, org), eq(disciplineIncidentEvents.incidentId, incidentId)))
      .orderBy(desc(disciplineIncidentEvents.createdAt));
    return res.json(rows);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/discipline/:id', ...disciplineRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const incidentId = requiredText(req.params.id, 'Incident', 120);
    const [row] = await db.select({
      id: disciplineIncidents.id, organizationId: disciplineIncidents.organizationId,
      studentId: disciplineIncidents.studentId, reportedByUserId: disciplineIncidents.reportedByUserId,
      assignedToUserId: disciplineIncidents.assignedToUserId, incidentDate: disciplineIncidents.incidentDate,
      incidentType: disciplineIncidents.incidentType, description: disciplineIncidents.description,
      severity: disciplineIncidents.severity, sanction: disciplineIncidents.sanction,
      resolutionNote: disciplineIncidents.resolutionNote, status: disciplineIncidents.status,
      resolvedAt: disciplineIncidents.resolvedAt, resolvedByUserId: disciplineIncidents.resolvedByUserId,
      createdAt: disciplineIncidents.createdAt, updatedAt: disciplineIncidents.updatedAt,
      studentFirstName: students.firstName, studentLastName: students.lastName, studentMatricule: students.matricule,
      reporterName: users.fullName,
    }).from(disciplineIncidents)
      .innerJoin(students, and(eq(students.id, disciplineIncidents.studentId), eq(students.organizationId, org)))
      .innerJoin(users, and(eq(users.id, disciplineIncidents.reportedByUserId), eq(users.organizationId, org)))
      .where(and(eq(disciplineIncidents.id, incidentId), eq(disciplineIncidents.organizationId, org))).limit(1);
    if (!row) return res.status(404).json({ error: 'Incident introuvable.' });
    return res.json(row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/discipline', ...disciplineManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const b = req.body || {};
    const studentId = requiredText(b.studentId, 'Élève', 100);
    const severity = String(b.severity || '');
    const incidentType = String(b.incidentType || 'BEHAVIOR');
    if (!['MINOR', 'MODERATE', 'MAJOR', 'CRITICAL'].includes(severity)) throw new Error('Niveau de gravité invalide.');
    if (!['BEHAVIOR', 'ATTENDANCE', 'SAFETY', 'PROPERTY', 'ACADEMIC', 'OTHER'].includes(incidentType)) throw new Error('Type d’incident invalide.');
    const [student] = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.id, studentId), eq(students.organizationId, org), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
    if (!student) throw new Error('Élève inscrit introuvable dans cet établissement.');
    let assignedToUserId: string | null = null;
    if (b.assignedToUserId) {
      assignedToUserId = requiredText(b.assignedToUserId, 'Responsable', 100);
      const [assignee] = await db.select({ id: users.id, role: users.role }).from(users)
        .where(and(eq(users.id, assignedToUserId), eq(users.organizationId, org), eq(users.isActive, true))).limit(1);
      if (!assignee || !['DIRECTION', 'SERVICES_SCOLAIRES', 'ADMINISTRATION'].includes(assignee.role)) {
        throw new Error('Le responsable doit être un membre actif et habilité du même établissement.');
      }
    }
    const description = requiredText(b.description, 'Description factuelle', 3000);
    if (typeof b.sanction !== 'undefined' && typeof b.sanction !== 'string') throw new Error('La mesure prise doit être un texte.');
    if (typeof b.sanction === 'string' && b.sanction.length > 1000) throw new Error('La mesure prise dépasse 1000 caractères.');
    const id = 'incident_' + crypto.randomUUID();
    const [row] = await db.transaction(async (tx) => {
      const [created] = await tx.insert(disciplineIncidents).values({
        id, organizationId: org, studentId, reportedByUserId: req.user!.id, assignedToUserId,
        incidentDate: validDate(b.incidentDate, 'Date de l’incident'), incidentType,
        description, severity, sanction: typeof b.sanction === 'string' ? b.sanction.trim() : '',
        status: 'RECORDED', updatedAt: new Date(),
      }).returning();
      await tx.insert(disciplineIncidentEvents).values({
        id: 'discipline_event_' + crypto.randomUUID(), organizationId: org, incidentId: id,
        eventType: 'CREATED', toStatus: 'RECORDED',
        changedFields: ['studentId', 'incidentDate', 'incidentType', 'description', 'severity', 'assignedToUserId'],
        performedByUserId: req.user!.id,
      });
      return [created];
    });
    await audit(req, org, 'DISCIPLINE_INCIDENT_RECORDED', 'DISCIPLINE_INCIDENT', id, severity);
    return res.status(201).json(row);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.patch('/operations/discipline/:id/status', ...disciplineManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  disciplineNoStore(res);
  try {
    const incidentId = requiredText(req.params.id, 'Incident', 120);
    const nextStatus = String(req.body?.status || '');
    if (!['RECORDED', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'].includes(nextStatus)) throw new Error('Statut disciplinaire invalide.');
    if (typeof req.body?.resolutionNote !== 'undefined' && typeof req.body.resolutionNote !== 'string') throw new Error('La note de clôture doit être un texte.');
    const resolutionNote = typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote.trim() : '';
    if (resolutionNote.length > 1000) throw new Error('La note de clôture dépasse 1000 caractères.');
    if (['RESOLVED', 'DISMISSED'].includes(nextStatus) && !resolutionNote) throw new Error('Une note de clôture est obligatoire pour terminer un incident.');
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM discipline_incidents WHERE id = ${incidentId} AND organization_id = ${org} FOR UPDATE`);
      const [current] = await tx.select().from(disciplineIncidents)
        .where(and(eq(disciplineIncidents.id, incidentId), eq(disciplineIncidents.organizationId, org))).limit(1);
      if (!current) throw new Error('Incident introuvable.');
      if (!(disciplineStatusTransitions[current.status] || []).includes(nextStatus)) {
        throw new Error(`Transition impossible : ${current.status} → ${nextStatus}.`);
      }
      const now = new Date();
      const [updated] = await tx.update(disciplineIncidents).set({
        status: nextStatus, resolutionNote: ['RESOLVED', 'DISMISSED'].includes(nextStatus) ? resolutionNote : current.resolutionNote,
        resolvedAt: ['RESOLVED', 'DISMISSED'].includes(nextStatus) ? now : null,
        resolvedByUserId: ['RESOLVED', 'DISMISSED'].includes(nextStatus) ? req.user!.id : null,
        updatedAt: now,
      }).where(and(eq(disciplineIncidents.id, incidentId), eq(disciplineIncidents.organizationId, org))).returning();
      await tx.insert(disciplineIncidentEvents).values({
        id: 'discipline_event_' + crypto.randomUUID(), organizationId: org, incidentId,
        eventType: 'STATUS_CHANGED', fromStatus: current.status, toStatus: nextStatus,
        changedFields: ['status', ...(['RESOLVED', 'DISMISSED'].includes(nextStatus) ? ['resolutionNote', 'resolvedAt', 'resolvedByUserId'] : [])],
        performedByUserId: req.user!.id,
      });
      return updated;
    });
    await audit(req, org, 'DISCIPLINE_INCIDENT_STATUS_CHANGED', 'DISCIPLINE_INCIDENT', incidentId, `${result.status}`);
    return res.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    if (message === 'Incident introuvable.') return res.status(404).json({ error: message });
    return fail(res, e);
  }
});
// 10. Notifications scolaires : boîte personnelle, préférences et annonces ciblées.
const notificationTypes = ['GRADE', 'ATTENDANCE', 'MESSAGE', 'ASSIGNMENT', 'PAYMENT', 'ANNOUNCEMENT'] as const;
const notificationRoles = ['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR', 'ELEVE', 'PARENT'] as const;
schoolOperationsRouter.get('/operations/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const conditions = [eq(notifications.organizationId, org), eq(notifications.userId, req.user!.id)];
    if (typeof req.query.type === 'string' && notificationTypes.includes(req.query.type as typeof notificationTypes[number])) conditions.push(eq(notifications.type, req.query.type));
    if (req.query.unreadOnly === 'true') conditions.push(eq(notifications.isRead, false));
    const n = Number(req.query.limit || 100), limit = Number.isInteger(n) ? Math.min(100, Math.max(1, n)) : 100;
    res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Pragma', 'no-cache');
    return res.json(await db.select().from(notifications).where(and(...conditions)).orderBy(desc(notifications.createdAt)).limit(limit));
  } catch { return res.status(500).json({ error: 'Impossible de charger les notifications.' }); }
});
schoolOperationsRouter.get('/operations/notifications/unread-count', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [result] = await db.select({ count: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.organizationId, org), eq(notifications.userId, req.user!.id), eq(notifications.isRead, false)));
    res.setHeader('Cache-Control', 'private, no-store'); return res.json({ count: Number(result?.count || 0) });
  } catch { return res.status(500).json({ error: 'Impossible de compter les notifications non lues.' }); }
});
schoolOperationsRouter.get('/operations/notifications/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const saved = await db.select({ type: notificationPreferences.type, enabled: notificationPreferences.enabled }).from(notificationPreferences).where(and(eq(notificationPreferences.organizationId, org), eq(notificationPreferences.userId, req.user!.id)));
    const byType = new Map(saved.map(item => [item.type, item.enabled]));
    return res.json(notificationTypes.map(type => ({ type, enabled: byType.get(type) ?? true })));
  } catch { return res.status(500).json({ error: 'Impossible de charger les préférences.' }); }
});
schoolOperationsRouter.put('/operations/notifications/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const preferences = req.body?.preferences;
    if (!Array.isArray(preferences) || preferences.length > notificationTypes.length) throw new Error('Liste de préférences invalide.');
    const seen = new Set<string>();
    for (const p of preferences) { if (!p || !notificationTypes.includes(p.type) || typeof p.enabled !== 'boolean' || seen.has(p.type)) throw new Error('Préférence invalide ou dupliquée.'); seen.add(p.type); }
    await db.transaction(async tx => { for (const p of preferences) await tx.insert(notificationPreferences).values({ id: 'ntfp_' + crypto.randomUUID(), organizationId: org, userId: req.user!.id, type: p.type, enabled: p.enabled, updatedAt: new Date() }).onConflictDoUpdate({ target: [notificationPreferences.organizationId, notificationPreferences.userId, notificationPreferences.type], set: { enabled: p.enabled, updatedAt: new Date() } }); });
    return res.json({ saved: preferences.length });
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/notifications/sent', ...notificationsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: notifications.id, title: notifications.title, body: notifications.body, type: notifications.type, userId: notifications.userId, recipientName: users.fullName, recipientRole: users.role, isRead: notifications.isRead, createdAt: notifications.createdAt, readAt: notifications.readAt }).from(notifications).innerJoin(users, and(eq(users.id, notifications.userId), eq(users.organizationId, org))).where(eq(notifications.organizationId, org)).orderBy(desc(notifications.createdAt)).limit(200);
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger l’historique des envois.' }); }
});
schoolOperationsRouter.post('/operations/notifications', ...notificationsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}, title = requiredText(b.title, 'Titre', 160), body = requiredText(b.body, 'Message', 2000), type = String(b.type || 'ANNOUNCEMENT');
    if (!notificationTypes.includes(type as typeof notificationTypes[number])) throw new Error('Type de notification invalide.');
    const userId = typeof b.userId === 'string' && b.userId.trim() ? b.userId.trim() : null, role = typeof b.targetRole === 'string' && b.targetRole ? b.targetRole : null;
    if (userId && role) throw new Error('Choisissez un seul destinataire : compte individuel ou rôle.');
    if (role && !notificationRoles.includes(role as typeof notificationRoles[number])) throw new Error('Rôle destinataire invalide.');
    const link = typeof b.link === 'string' ? b.link.trim() : '';
    if (link && (!link.startsWith('/') || link.startsWith('//') || link.includes('\\') || link.includes('://'))) throw new Error('Le lien doit être un chemin interne à l’établissement.');
    const recipients = await db.select({ id: users.id }).from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true), ...(userId ? [eq(users.id, userId)] : []), ...(role ? [eq(users.role, role)] : [])));
    if (!recipients.length) throw new Error('Aucun destinataire actif trouvé dans cet établissement.');
    const disabledRows = await db.select({ userId: notificationPreferences.userId }).from(notificationPreferences).where(and(eq(notificationPreferences.organizationId, org), eq(notificationPreferences.type, type), eq(notificationPreferences.enabled, false), inArray(notificationPreferences.userId, recipients.map(r => r.id))));
    const disabled = new Set(disabledRows.map(r => r.userId)), eligible = recipients.filter(r => !disabled.has(r.id));
    const rows = eligible.map(r => ({ id: 'ntf_' + crypto.randomUUID(), organizationId: org, userId: r.id, type, title, body, link, isRead: false }));
    if (rows.length) await db.insert(notifications).values(rows);
    await audit(req, org, 'SCHOOL_NOTIFICATION_SENT', 'NOTIFICATION', rows[0]?.id || 'none', `Notification ${type} envoyée à ${rows.length} compte(s); ${disabled.size} préférence(s) respectée(s).`);
    return res.status(201).json({ sent: rows.length, skippedByPreferences: disabled.size });
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.post('/operations/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.update(notifications).set({ isRead: true, readAt: new Date() }).where(and(eq(notifications.organizationId, org), eq(notifications.userId, req.user!.id), eq(notifications.isRead, false))).returning({ id: notifications.id }); return res.json({ markedRead: rows.length }); }
  catch { return res.status(500).json({ error: 'Impossible de marquer les notifications comme lues.' }); }
});
schoolOperationsRouter.post('/operations/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const [row] = await db.update(notifications).set({ isRead: true, readAt: new Date() }).where(and(eq(notifications.id, req.params.id), eq(notifications.organizationId, org), eq(notifications.userId, req.user!.id))).returning(); return row ? res.json(row) : res.status(404).json({ error: 'Notification introuvable.' }); }
  catch { return res.status(500).json({ error: 'Impossible de marquer la notification comme lue.' }); }
});
