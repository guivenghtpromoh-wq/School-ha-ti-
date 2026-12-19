import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  admissions, classes, students, users, sessions, activationCodes, guardians, studentGuardians, appointmentSlots, appointments, appointmentEvents, organizations, documents,
  accounts, cashRegisters, cashSessions, journalEntries, journalLines,
  libraryBooks, libraryLoans,
  transportVehicles, transportRoutes, transportAssignments,
  canteenMenus, canteenSubscriptions,
  inventoryItems, inventoryTransactions,
  maintenanceTickets, maintenanceTicketEvents,
  boardingRooms, boardingAssignments,
  hrEmployees, hrContracts, hrLeaves, hrPayroll, personnel, personnelHistory,
  healthRecords, healthRecordEvents, disciplineIncidents, disciplineIncidentEvents, notifications, notificationPreferences, demoDataRegistry,
} from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth, requireRole, requireReauth, requirePersonnelPermission, requireOperationalPermission } from './auth.ts';
import { logAudit } from './audit.ts';
import { createCertificatePdf, decryptCertificateVerificationToken, encryptCertificateVerificationToken } from './certificatePdf.ts';

export const schoolOperationsRouter = Router();
const directionOnly = [requireAuth, requireRole(['DIRECTION'])] as const;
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

function moneyToCents(value: unknown, label: string): number {
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`${label} invalide.`);
  const raw = String(value).trim();
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(raw)) throw new Error(`${label} doit être un montant positif avec au plus deux décimales.`);
  const [whole, fraction = ''] = raw.split('.');
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents > 999999999999) throw new Error(`${label} dépasse la limite autorisée.`);
  return cents;
}

function centsToMoney(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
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
  const message = err instanceof Error ? err.message : 'Une erreur est survenue.';
  return res.status(400).json({ error: message });
}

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
    }).from(students).where(and(eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).orderBy(students.lastName, students.firstName));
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
        .where(and(eq(students.id, studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
    const row = await db.transaction(async (tx: any) => {
      const [current] = await tx.select({
        id: boardingAssignments.id, startDate: boardingAssignments.startDate,
      }).from(boardingAssignments).where(and(
        eq(boardingAssignments.id, req.params.id), eq(boardingAssignments.organizationId, org),
        eq(boardingAssignments.status, 'ACTIVE'),
      )).for('update').limit(1);
      if (!current) return null;
      if (endDate < current.startDate) throw new Error('La date de fin ne peut pas précéder la date de début de l’affectation.');
      const [updated] = await tx.update(boardingAssignments).set({ status, endDate, updatedAt: new Date() })
        .where(and(eq(boardingAssignments.id, current.id), eq(boardingAssignments.organizationId, org), eq(boardingAssignments.status, 'ACTIVE'))).returning();
      return updated || null;
    });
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

schoolOperationsRouter.get('/operations/admissions', ...admissionsRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { return res.json(await db.select().from(admissions).where(eq(admissions.organizationId, org)).orderBy(desc(admissions.submittedAt))); }
  catch { return res.status(500).json({ error: 'Impossible de charger les admissions.' }); }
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
schoolOperationsRouter.patch('/operations/admissions/:id/status', ...admissionsManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const status = String(req.body?.status || '');
    if (!['PENDING', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'ENROLLED'].includes(status)) throw new Error('Statut d’admission invalide.');
    const row = await db.transaction(async (tx) => {
      const [current] = await tx.select({ id: admissions.id, status: admissions.status })
        .from(admissions)
        .where(and(eq(admissions.id, req.params.id), eq(admissions.organizationId, org)))
        .for('update').limit(1);
      if (!current) return null;
      const allowed: Record<string, string[]> = {
        PENDING: ['UNDER_REVIEW', 'ACCEPTED', 'REJECTED'],
        UNDER_REVIEW: ['ACCEPTED', 'REJECTED'],
        ACCEPTED: ['ENROLLED'],
        REJECTED: [],
        ENROLLED: [],
      };
      if (current.status === status) throw new Error('Cette demande possède déjà ce statut.');
      if (!(allowed[current.status] || []).includes(status)) {
        throw new Error('Transition de statut non autorisée pour cette demande d’admission.');
      }
      const [updated] = await tx.update(admissions).set({ status })
        .where(and(eq(admissions.id, current.id), eq(admissions.organizationId, org))).returning();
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
      const [restocked] = await tx.update(libraryBooks)
        .set({ availableCopies: sql`${libraryBooks.availableCopies} + 1` })
        .where(and(
          eq(libraryBooks.id, loan.bookId), eq(libraryBooks.organizationId, org),
          sql`${libraryBooks.availableCopies} < ${libraryBooks.totalCopies}`,
        )).returning({ id: libraryBooks.id });
      if (!restocked) throw new Error('Le stock disponible est déjà au maximum ou le livre est introuvable. Vérifiez le registre des prêts.');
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
      .from(students).where(and(eq(students.organizationId, org), eq(students.status, 'ENROLLED')));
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
        .where(and(eq(students.id, studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
          .where(and(eq(students.id, assignment.studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
      .from(students).where(and(eq(students.organizationId, org), eq(students.status, 'ENROLLED')));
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
    const [student] = await db.select({ id: students.id }).from(students).where(and(eq(students.id, studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
          .where(and(eq(students.id, subscription.studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
schoolOperationsRouter.get('/operations/hr/personnel', ...hrRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [staff, linked] = await Promise.all([
      db.select({
        id: personnel.id, userId: personnel.userId, matricule: personnel.matricule,
        firstName: personnel.firstName, lastName: personnel.lastName,
        functionTitle: personnel.functionTitle, departmentName: personnel.departmentName,
        status: personnel.status, contractStartDate: personnel.contractStartDate,
      }).from(personnel).where(and(eq(personnel.organizationId, org), eq(personnel.status, 'ACTIVE'))),
      db.select({ personnelId: hrEmployees.personnelId }).from(hrEmployees)
        .where(and(eq(hrEmployees.organizationId, org), sql`${hrEmployees.personnelId} IS NOT NULL`)),
    ]);
    const linkedIds = new Set(linked.map((row) => row.personnelId));
    return res.json(staff.filter((row) => !linkedIds.has(row.id)));
  } catch { return res.status(500).json({ error: 'Impossible de charger les dossiers administratifs disponibles pour les RH.' }); }
});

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
  try { const rows = await db.select({ id: hrEmployees.id, organizationId: hrEmployees.organizationId, userId: hrEmployees.userId, personnelId: hrEmployees.personnelId, employeeName: sql<string>`COALESCE(NULLIF(CONCAT_WS(' ', ${personnel.firstName}, ${personnel.lastName}), ''), ${users.fullName}, 'Personnel sans compte')`, firstName: personnel.firstName, lastName: personnel.lastName, email: personnel.email, phone: personnel.phone, matricule: hrEmployees.matricule, department: hrEmployees.department, position: hrEmployees.position, hireDate: hrEmployees.hireDate, status: hrEmployees.status, createdAt: hrEmployees.createdAt }).from(hrEmployees).leftJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).leftJoin(personnel, and(eq(personnel.id, hrEmployees.personnelId), eq(personnel.organizationId, org))).where(eq(hrEmployees.organizationId, org)); await audit(req, org, 'HR_EMPLOYEE_RECORDS_VIEWED', 'HR_EMPLOYEE', org, `Consultation de ${rows.length} dossier(s) RH.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger les dossiers RH.' }); }
});
schoolOperationsRouter.post('/operations/hr/employees', ...hrEmployeeManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const requestedPersonnelId = b.personnelId ? requiredText(b.personnelId, 'Dossier administratif', 100) : null;
    const requestedUserId = b.userId ? requiredText(b.userId, 'Compte utilisateur', 100) : null;
    if (!requestedPersonnelId && !requestedUserId) throw new Error('Sélectionnez un dossier administratif du personnel.');
    const salaryCents = moneyToCents(b.baseSalary, 'Salaire de base');
    const hireDate = validDate(b.hireDate, 'Date d’embauche');
    const result = await db.transaction(async (tx: any) => {
      const linkedRows = requestedPersonnelId
        ? await tx.select({
            id: personnel.id, userId: personnel.userId, matricule: personnel.matricule,
            departmentName: personnel.departmentName, functionTitle: personnel.functionTitle,
            status: personnel.status,
          }).from(personnel).where(and(eq(personnel.id, requestedPersonnelId), eq(personnel.organizationId, org))).for('update').limit(1)
        : await tx.select({
            id: personnel.id, userId: personnel.userId, matricule: personnel.matricule,
            departmentName: personnel.departmentName, functionTitle: personnel.functionTitle,
            status: personnel.status,
          }).from(personnel).where(and(eq(personnel.userId, requestedUserId!), eq(personnel.organizationId, org))).for('update').limit(2);
      if (linkedRows.length !== 1) throw new Error('Le dossier administratif du personnel est introuvable ou ambigu dans cet établissement.');
      const staff = linkedRows[0];
      if (staff.status !== 'ACTIVE') throw new Error('Le dossier administratif doit être actif avant la création du dossier RH.');
      if (requestedUserId && staff.userId !== requestedUserId) throw new Error('Le compte sélectionné ne correspond pas au dossier administratif.');
      const userId = staff.userId ?? null;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-personnel:${staff.id}`}))`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-matricule:${staff.matricule.toLowerCase()}`}))`);
      if (userId) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org}), hashtext(${`hr-employee-user:${userId}`}))`);
        const [u] = await tx.select({ id: users.id }).from(users)
          .where(and(eq(users.id, userId), eq(users.organizationId, org), eq(users.isActive, true))).limit(1);
        if (!u) throw new Error('Le compte lié au dossier doit être actif dans cet établissement.');
        const byUser = await tx.select({ id: hrEmployees.id }).from(hrEmployees)
          .where(and(eq(hrEmployees.organizationId, org), eq(hrEmployees.userId, userId))).limit(1);
        if (byUser.length) throw new Error('Ce compte possède déjà un dossier RH dans cet établissement.');
      }
      const byPersonnel = await tx.select({ id: hrEmployees.id }).from(hrEmployees)
        .where(and(eq(hrEmployees.organizationId, org), eq(hrEmployees.personnelId, staff.id))).limit(1);
      if (byPersonnel.length) throw new Error('Ce dossier administratif possède déjà un dossier RH.');
      const suppliedMatricule = b.matricule ? requiredText(b.matricule, 'Matricule', 60).toUpperCase() : staff.matricule.trim().toUpperCase();
      if (suppliedMatricule !== staff.matricule.trim().toUpperCase()) throw new Error('Le matricule doit correspondre au dossier administratif du personnel.');
      const byMatricule = await tx.select({ id: hrEmployees.id }).from(hrEmployees)
        .where(and(eq(hrEmployees.organizationId, org), sql`lower(trim(${hrEmployees.matricule})) = ${suppliedMatricule.toLowerCase()}`)).limit(1);
      if (byMatricule.length) throw new Error('Ce matricule est déjà utilisé dans cet établissement.');
      const department = staff.departmentName?.trim() ||
        (typeof b.department === 'string' ? b.department.trim().slice(0, 100) : '');
      const position = staff.functionTitle?.trim() || requiredText(b.position, 'Fonction', 100);
      const id = 'hr_' + crypto.randomUUID();
      const [row] = await tx.insert(hrEmployees).values({
        id, organizationId: org, userId, personnelId: staff.id, matricule: suppliedMatricule,
        department, position, hireDate, baseSalary: centsToMoney(salaryCents), status: 'ACTIVE',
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
      const [current] = await tx.select({
        id: hrEmployees.id, status: hrEmployees.status, personnelId: hrEmployees.personnelId,
        userId: hrEmployees.userId, matricule: hrEmployees.matricule,
      }).from(hrEmployees).where(and(eq(hrEmployees.id, req.params.id), eq(hrEmployees.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status === 'ENDED') return { kind: 'TERMINAL' as const };
      const allowed: Record<string, string[]> = { ACTIVE: ['SUSPENDED', 'ENDED'], SUSPENDED: ['ACTIVE', 'ENDED'] };
      if (current.status === status) return { kind: 'UNCHANGED' as const };
      if (!(allowed[current.status] || []).includes(status)) return { kind: 'INVALID' as const };
      const [canonicalPersonnel] = current.personnelId
        ? await tx.select({ status: personnel.status }).from(personnel)
            .where(and(eq(personnel.id, current.personnelId), eq(personnel.organizationId, org))).limit(1)
        : [];
      if (status === 'ACTIVE' && canonicalPersonnel?.status === 'ARCHIVED') return { kind: 'TERMINAL' as const };
      const [row] = await tx.update(hrEmployees).set({ status })
        .where(and(eq(hrEmployees.id, current.id), eq(hrEmployees.organizationId, org), eq(hrEmployees.status, current.status)))
        .returning();
      if (!row) return { kind: 'CONFLICT' as const };
      if (status === 'SUSPENDED' || status === 'ENDED') {
        if (current.personnelId) {
          await tx.update(personnel).set({
            status: status === 'ENDED' ? 'ARCHIVED' : 'SUSPENDED', updatedAt: new Date(),
          }).where(and(eq(personnel.id, current.personnelId), eq(personnel.organizationId, org)));
          await tx.insert(personnelHistory).values({
            id: 'ph_' + crypto.randomUUID(), organizationId: org, personnelId: current.personnelId,
            action: status === 'ENDED' ? 'ARCHIVED' : 'SUSPENDED',
            performedByUserId: req.user!.id,
            details: status === 'ENDED' ? 'Fin du dossier RH et archivage du dossier administratif.' : 'Suspension effectuée depuis le module RH.',
          });
        }
        if (status === 'ENDED') {
          await tx.update(hrContracts).set({ status: 'TERMINATED' }).where(and(
            eq(hrContracts.organizationId, org), eq(hrContracts.employeeId, current.id),
            eq(hrContracts.status, 'ACTIVE'),
          ));
          await tx.update(hrLeaves).set({
            status: 'REJECTED', approvedByUserId: null,
            decidedByUserId: req.user!.id, decidedAt: new Date(),
          }).where(and(
            eq(hrLeaves.organizationId, org), eq(hrLeaves.employeeId, current.id),
            eq(hrLeaves.status, 'PENDING'),
          ));
        }
        if (current.userId) {
          await tx.update(users).set({ isActive: false }).where(and(eq(users.id, current.userId), eq(users.organizationId, org)));
          await tx.update(sessions).set({ isRevoked: true }).where(and(
            eq(sessions.userId, current.userId), eq(sessions.organizationId, org),
          ));
        }
        await tx.update(activationCodes).set({ isRevoked: true }).where(and(
          eq(activationCodes.organizationId, org),
          eq(activationCodes.targetIdentifier, current.matricule),
          eq(activationCodes.isUsed, false),
          eq(activationCodes.isRevoked, false),
        ));
      } else if (status === 'ACTIVE' && canonicalPersonnel?.status === 'SUSPENDED') {
        if (current.personnelId) {
          await tx.update(personnel).set({ status: 'ACTIVE', updatedAt: new Date() }).where(and(
            eq(personnel.id, current.personnelId), eq(personnel.organizationId, org),
          ));
          await tx.insert(personnelHistory).values({
            id: 'ph_' + crypto.randomUUID(), organizationId: org, personnelId: current.personnelId,
            action: 'REACTIVATED', performedByUserId: req.user!.id,
            details: 'Réactivation effectuée depuis le module RH.',
          });
        }
        if (current.userId) {
          await tx.update(users).set({ isActive: true }).where(and(eq(users.id, current.userId), eq(users.organizationId, org)));
        }
      }
      return { kind: 'UPDATED' as const, row };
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
  try { const rows = await db.select({ id: hrContracts.id, employeeId: hrContracts.employeeId, employeeName: sql<string>`COALESCE(NULLIF(CONCAT_WS(' ', ${personnel.firstName}, ${personnel.lastName}), ''), ${users.fullName}, 'Personnel sans compte')`, employeeMatricule: hrEmployees.matricule, contractType: hrContracts.contractType, startDate: hrContracts.startDate, endDate: hrContracts.endDate, terms: hrContracts.terms, status: hrContracts.status, createdAt: hrContracts.createdAt }).from(hrContracts).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrContracts.employeeId), eq(hrEmployees.organizationId, org))).leftJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).leftJoin(personnel, and(eq(personnel.id, hrEmployees.personnelId), eq(personnel.organizationId, org))).where(eq(hrContracts.organizationId, org)); await audit(req, org, 'HR_CONTRACTS_VIEWED', 'HR_CONTRACT', org, `Consultation de ${rows.length} contrat(s) RH.`); return res.json(rows); }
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
        .where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org))).for('update').limit(1);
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
  try { const rows = await db.select({ id: hrLeaves.id, employeeId: hrLeaves.employeeId, employeeName: sql<string>`COALESCE(NULLIF(CONCAT_WS(' ', ${personnel.firstName}, ${personnel.lastName}), ''), ${users.fullName}, 'Personnel sans compte')`, employeeMatricule: hrEmployees.matricule, leaveType: hrLeaves.leaveType, startDate: hrLeaves.startDate, endDate: hrLeaves.endDate, reason: hrLeaves.reason, status: hrLeaves.status, approvedByUserId: hrLeaves.approvedByUserId, createdByUserId: hrLeaves.createdByUserId, decidedByUserId: hrLeaves.decidedByUserId, decidedAt: hrLeaves.decidedAt, createdAt: hrLeaves.createdAt }).from(hrLeaves).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrLeaves.employeeId), eq(hrEmployees.organizationId, org))).leftJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).leftJoin(personnel, and(eq(personnel.id, hrEmployees.personnelId), eq(personnel.organizationId, org))).where(eq(hrLeaves.organizationId, org)).orderBy(desc(hrLeaves.createdAt)); await audit(req, org, 'HR_LEAVES_VIEWED', 'HR_LEAVE', org, `Consultation de ${rows.length} demande(s) de congé.`); return res.json(rows); }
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
        .where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org))).for('update').limit(1);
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
      const [snapshot] = await tx.select({
        id: hrLeaves.id, status: hrLeaves.status, employeeId: hrLeaves.employeeId,
      }).from(hrLeaves).where(and(eq(hrLeaves.id, req.params.id), eq(hrLeaves.organizationId, org))).limit(1);
      if (!snapshot) return { kind: 'NOT_FOUND' as const };
      const lockKey = `hr-leave:${org}:${snapshot.employeeId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const [employee] = await tx.select({ status: hrEmployees.status }).from(hrEmployees)
        .where(and(eq(hrEmployees.id, snapshot.employeeId), eq(hrEmployees.organizationId, org)))
        .for('update').limit(1);
      if (!employee || employee.status !== 'ACTIVE') return { kind: 'EMPLOYEE_INACTIVE' as const };
      const [current] = await tx.select({
        id: hrLeaves.id, status: hrLeaves.status, employeeId: hrLeaves.employeeId,
        startDate: hrLeaves.startDate, endDate: hrLeaves.endDate, createdByUserId: hrLeaves.createdByUserId,
      }).from(hrLeaves).where(and(eq(hrLeaves.id, snapshot.id), eq(hrLeaves.organizationId, org)))
        .for('update').limit(1);
      if (!current) return { kind: 'NOT_FOUND' as const };
      if (current.status !== 'PENDING') return { kind: 'CONFLICT' as const };
      if (current.createdByUserId && current.createdByUserId === req.user!.id) return { kind: 'SELF_APPROVAL' as const };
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
    if (result.kind === 'SELF_APPROVAL') return res.status(403).json({ error: 'La personne qui a créé une demande de congé ne peut pas approuver sa propre demande.' });
    if (result.kind === 'OVERLAP') return res.status(409).json({ error: 'Un congé déjà approuvé chevauche cette période.' });
    if (result.kind === 'EMPLOYEE_INACTIVE') return res.status(409).json({ error: 'Le dossier employé doit être actif pour approuver ou traiter cette demande de congé.' });
    await audit(req, org, 'HR_LEAVE_DECIDED', 'HR_LEAVE', result.row.id, status);
    return res.json(result.row);
  } catch (e) { return fail(res, e); }
});
schoolOperationsRouter.get('/operations/hr/payroll', ...payrollRead, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try { const rows = await db.select({ id: hrPayroll.id, employeeId: hrPayroll.employeeId, employeeName: sql<string>`COALESCE(NULLIF(CONCAT_WS(' ', ${personnel.firstName}, ${personnel.lastName}), ''), ${users.fullName}, 'Personnel sans compte')`, employeeMatricule: hrEmployees.matricule, period: hrPayroll.period, baseSalary: hrPayroll.baseSalary, deductions: hrPayroll.deductions, allowances: hrPayroll.allowances, netSalary: hrPayroll.netSalary, status: hrPayroll.status, createdByUserId: hrPayroll.createdByUserId, approvedByUserId: hrPayroll.approvedByUserId, approvedAt: hrPayroll.approvedAt, paidByUserId: hrPayroll.paidByUserId, paymentDate: hrPayroll.paymentDate, createdAt: hrPayroll.createdAt }).from(hrPayroll).innerJoin(hrEmployees, and(eq(hrEmployees.id, hrPayroll.employeeId), eq(hrEmployees.organizationId, org))).leftJoin(users, and(eq(users.id, hrEmployees.userId), eq(users.organizationId, org))).leftJoin(personnel, and(eq(personnel.id, hrEmployees.personnelId), eq(personnel.organizationId, org))).where(eq(hrPayroll.organizationId, org)).orderBy(desc(hrPayroll.period)); await audit(req, org, 'HR_PAYROLL_VIEWED', 'HR_PAYROLL', org, `Consultation de ${rows.length} ligne(s) de paie.`); return res.json(rows); }
  catch { return res.status(500).json({ error: 'Impossible de charger la paie.' }); }
});
schoolOperationsRouter.post('/operations/hr/payroll', ...payrollManage, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {}; const employeeId = requiredText(b.employeeId, 'Employé', 100);
    const period = requiredText(b.period, 'Période', 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('La période doit être un mois valide au format AAAA-MM.');
    // Serialize the period and lock the employee row so payroll cannot be created
    // concurrently with a suspension or employment end.
    const result = await db.transaction(async (tx: any) => {
      const lockKey = `hr-payroll:${org}:${employeeId}:${period}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const [employee] = await tx.select().from(hrEmployees)
        .where(and(eq(hrEmployees.id, employeeId), eq(hrEmployees.organizationId, org)))
        .for('update').limit(1);
      if (!employee || employee.status !== 'ACTIVE') throw new Error('Un dossier employé actif est requis pour créer une fiche de paie.');
      const baseInput = b.baseSalary === undefined || b.baseSalary === null || b.baseSalary === ''
        ? employee.baseSalary : b.baseSalary;
      const deductionsInput = b.deductions === undefined || b.deductions === null || b.deductions === '' ? '0' : b.deductions;
      const allowancesInput = b.allowances === undefined || b.allowances === null || b.allowances === '' ? '0' : b.allowances;
      const baseCents = moneyToCents(baseInput, 'Salaire de base');
      const deductionsCents = moneyToCents(deductionsInput, 'Déductions');
      const allowancesCents = moneyToCents(allowancesInput, 'Indemnités');
      if (baseCents + allowancesCents > 999999999999) throw new Error('Le salaire brut dépasse la limite de montant autorisée.');
      if (deductionsCents > baseCents + allowancesCents) throw new Error('Les déductions ne peuvent pas dépasser le salaire et les indemnités.');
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
        baseSalary: centsToMoney(baseCents), deductions: centsToMoney(deductionsCents),
        allowances: centsToMoney(allowancesCents),
        netSalary: centsToMoney(baseCents + allowancesCents - deductionsCents),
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
      const [row] = await tx.update(hrPayroll).set({ status: 'PAID', paymentDate, paidByUserId: req.user!.id })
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
      .from(students).where(and(eq(students.organizationId, org), eq(students.status, 'ENROLLED')));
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
      .from(students).where(and(eq(students.organizationId, org), eq(students.status, 'ENROLLED')));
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
      .where(and(eq(students.id, studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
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
schoolOperationsRouter.get('/operations/notifications/sent', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: notifications.id, title: notifications.title, body: notifications.body, type: notifications.type, userId: notifications.userId, recipientName: users.fullName, recipientRole: users.role, isRead: notifications.isRead, createdAt: notifications.createdAt, readAt: notifications.readAt }).from(notifications).innerJoin(users, and(eq(users.id, notifications.userId), eq(users.organizationId, org))).where(eq(notifications.organizationId, org)).orderBy(desc(notifications.createdAt)).limit(200);
    return res.json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger l’historique des envois.' }); }
});
schoolOperationsRouter.post('/operations/notifications', ...directionOnly, async (req: AuthenticatedRequest, res) => {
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


// 9. Appointment scheduling: school-scoped slots, parent/student requests and audited lifecycle.
const appointmentStaffRoles = ['DIRECTION', 'ADMINISTRATION', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR'] as const;
const appointmentRequesterRoles = ['PARENT', 'ELEVE'] as const;

function appointmentDate(value: unknown, label: string): Date {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new Error(label + ' doit être une date ISO-8601 avec fuseau horaire.');
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new Error(label + ' invalide.');
  return parsed;
}

async function appointmentEvent(tx: any, org: string, appointmentId: string, actor: string, type: string, note = '') {
  await tx.insert(appointmentEvents).values({
    id: 'appointment_event_' + crypto.randomUUID(), organizationId: org,
    appointmentId, actorUserId: actor, eventType: type, note: note.slice(0, 500),
  });
}

async function appointmentNotification(tx: any, org: string, userId: string, appointmentId: string, title: string, body: string) {
  const [preference] = await tx.select({ enabled: notificationPreferences.enabled })
    .from(notificationPreferences)
    .where(and(
      eq(notificationPreferences.organizationId, org),
      eq(notificationPreferences.userId, userId),
      eq(notificationPreferences.type, 'APPOINTMENT'),
    )).limit(1);
  if (preference && !preference.enabled) return;
  await tx.insert(notifications).values({
    id: 'ntf_' + crypto.randomUUID(), organizationId: org, userId,
    type: 'APPOINTMENT', title, body: body.slice(0, 500),
    link: '/appointments?id=' + encodeURIComponent(appointmentId), isRead: false,
  });
}


schoolOperationsRouter.get('/appointments/timezone', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [row] = await db.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, org)).limit(1);
    return res.set('Cache-Control', 'private, no-store').json({ timezone: row?.timezone || 'America/Port-au-Prince' });
  } catch { return res.status(500).json({ error: 'Impossible de charger le fuseau horaire de l’établissement.' }); }
});

schoolOperationsRouter.patch('/appointments/timezone', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const timezone = requiredText(req.body?.timezone, 'Fuseau horaire', 64);
    try { new Intl.DateTimeFormat('fr-FR', { timeZone: timezone }); }
    catch { throw new Error('Fuseau horaire IANA non reconnu.'); }
    await db.update(organizations).set({ timezone }).where(eq(organizations.id, org));
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'SCHOOL_TIMEZONE_UPDATED', entity: 'ORGANIZATION', entityId: org, details: timezone });
    return res.json({ timezone });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/appointments/staff', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, org), eq(users.isActive, true)))
      .orderBy(users.fullName);
    return res.set('Cache-Control', 'private, no-store').json(rows.filter((row) => appointmentStaffRoles.some((role) => role === row.role)));
  } catch { return res.status(500).json({ error: 'Impossible de charger le personnel disponible.' }); }
});

schoolOperationsRouter.get('/appointments/children', requireAuth, requireRole(['PARENT']), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const rows = await db.select({ id: students.id, firstName: students.firstName, lastName: students.lastName, matricule: students.matricule })
      .from(studentGuardians)
      .innerJoin(guardians, and(eq(guardians.id, studentGuardians.guardianId), eq(guardians.organizationId, org)))
      .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, org)))
      .where(and(eq(studentGuardians.organizationId, org), eq(guardians.userId, req.user!.id), eq(students.status, 'ENROLLED')))
      .orderBy(students.lastName, students.firstName);
    return res.set('Cache-Control', 'private, no-store').json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les élèves liés à votre compte.' }); }
});

schoolOperationsRouter.get('/appointments/slots', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const staffId = typeof req.query.staffUserId === 'string' ? req.query.staffUserId : req.user!.id;
    const rows = await db.select({
      id: appointmentSlots.id, staffUserId: appointmentSlots.staffUserId,
      staffName: users.fullName, startsAt: appointmentSlots.startsAt, endsAt: appointmentSlots.endsAt,
    }).from(appointmentSlots)
      .innerJoin(users, and(eq(users.id, appointmentSlots.staffUserId), eq(users.organizationId, org)))
      .where(and(eq(appointmentSlots.organizationId, org), eq(appointmentSlots.staffUserId, staffId), eq(users.isActive, true),
        eq(appointmentSlots.status, 'OPEN'), sql`${appointmentSlots.startsAt} > now()`))
      .orderBy(appointmentSlots.startsAt);
    return res.set('Cache-Control', 'private, no-store').json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les créneaux.' }); }
});

schoolOperationsRouter.post('/appointments/slots', requireAuth, requireRole([...appointmentStaffRoles]), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const startsAt = appointmentDate(req.body?.startsAt, 'Début');
    const endsAt = appointmentDate(req.body?.endsAt, 'Fin');
    const duration = endsAt.getTime() - startsAt.getTime();
    if (startsAt <= new Date() || duration < 15 * 60000 || duration > 4 * 60 * 60000) throw new Error('Le créneau doit être futur et durer entre 15 minutes et 4 heures.');
    const id = 'appointment_slot_' + crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(and(eq(users.id, req.user!.id), eq(users.organizationId, org))).for('update');
      const overlaps = await tx.select({ id: appointmentSlots.id }).from(appointmentSlots).where(and(
        eq(appointmentSlots.organizationId, org), eq(appointmentSlots.staffUserId, req.user!.id),
        sql`${appointmentSlots.status} IN ('OPEN', 'BOOKED')`,
        sql`${appointmentSlots.startsAt} < ${endsAt} AND ${appointmentSlots.endsAt} > ${startsAt}`,
      )).limit(1);
      if (overlaps.length) throw new Error('Ce créneau chevauche une disponibilité existante.');
      await tx.insert(appointmentSlots).values({
        id, organizationId: org, staffUserId: req.user!.id, startsAt, endsAt,
        createdByUserId: req.user!.id, status: 'OPEN',
      });
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'APPOINTMENT_SLOT_CREATED', entity: 'APPOINTMENT_SLOT', entityId: id });
    return res.status(201).json({ id, startsAt, endsAt, status: 'OPEN' });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/appointments', requireAuth, requireRole([...appointmentRequesterRoles]), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const slotId = requiredText(req.body?.slotId, 'Créneau', 120);
    const subject = requiredText(req.body?.subject, 'Objet', 160);
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';
    let studentId: string | null = req.body?.studentId ? requiredText(req.body.studentId, 'Élève', 120) : null;
    if (req.user!.role === 'ELEVE') {
      const own = await db.select({ id: students.id }).from(students)
        .where(and(eq(students.organizationId, org), eq(students.userId, req.user!.id), eq(students.status, 'ENROLLED'))).limit(1);
      if (!own.length) return res.status(403).json({ error: 'Profil élève actif introuvable.' });
      if (studentId && studentId !== own[0].id) return res.status(403).json({ error: 'Vous ne pouvez demander un rendez-vous que pour votre propre dossier.' });
      studentId = own[0].id;
    } else {
      if (!studentId) throw new Error('Veuillez sélectionner l’élève concerné.');
      const [activeStudent] = await db.select({ id: students.id }).from(students)
        .where(and(eq(students.id, studentId), eq(students.organizationId, org), eq(students.status, 'ENROLLED'))).limit(1);
      if (!activeStudent) return res.status(403).json({ error: 'Le rendez-vous doit concerner un élève actuellement inscrit.' });
      const linked = await db.select({ studentId: studentGuardians.studentId }).from(studentGuardians)
        .innerJoin(guardians, and(eq(guardians.id, studentGuardians.guardianId), eq(guardians.organizationId, org)))
        .where(and(eq(studentGuardians.organizationId, org), eq(studentGuardians.studentId, studentId), eq(guardians.userId, req.user!.id))).limit(1);
      if (!linked.length) return res.status(403).json({ error: 'Cet élève ne figure pas parmi vos enfants autorisés.' });
    }
    const id = 'appointment_' + crypto.randomUUID();
    await db.transaction(async (tx) => {
      const [slot] = await tx.select().from(appointmentSlots)
        .where(and(eq(appointmentSlots.id, slotId), eq(appointmentSlots.organizationId, org))).for('update');
      if (!slot || slot.status !== 'OPEN' || slot.startsAt <= new Date()) throw new Error('Ce créneau n’est plus disponible.');
      await tx.update(appointmentSlots).set({ status: 'BOOKED' })
        .where(and(eq(appointmentSlots.id, slotId), eq(appointmentSlots.organizationId, org), eq(appointmentSlots.status, 'OPEN')));
      await tx.insert(appointments).values({
        id, organizationId: org, slotId, requesterUserId: req.user!.id, studentId,
        subject, message, status: 'PENDING',
      });
      await appointmentEvent(tx, org, id, req.user!.id, 'REQUESTED');
      await appointmentNotification(tx, org, slot.staffUserId, id, 'Nouvelle demande de rendez-vous', subject);
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'APPOINTMENT_REQUESTED', entity: 'APPOINTMENT', entityId: id });
    return res.status(201).json({ id, status: 'PENDING' });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const isStaff = appointmentStaffRoles.some((role) => role === req.user!.role);
    const conditions = [eq(appointments.organizationId, org)];
    if (!isStaff) conditions.push(eq(appointments.requesterUserId, req.user!.id));
    else if (!['DIRECTION', 'ADMINISTRATION'].includes(req.user!.role || '')) conditions.push(eq(appointmentSlots.staffUserId, req.user!.id));
    const rows = await db.select({
      id: appointments.id, subject: appointments.subject, message: appointments.message,
      status: appointments.status, responseNote: appointments.responseNote,
      createdAt: appointments.createdAt, requesterUserId: appointments.requesterUserId,
      requesterName: users.fullName, studentId: appointments.studentId,
      slotId: appointments.slotId, startsAt: appointmentSlots.startsAt, endsAt: appointmentSlots.endsAt,
      proposedStartsAt: sql<Date | null>`(SELECT starts_at FROM appointment_slots WHERE id = ${appointments.proposedSlotId} AND organization_id = ${org})`,
      proposedEndsAt: sql<Date | null>`(SELECT ends_at FROM appointment_slots WHERE id = ${appointments.proposedSlotId} AND organization_id = ${org})`,
      staffUserId: appointmentSlots.staffUserId,
    }).from(appointments)
      .innerJoin(appointmentSlots, eq(appointmentSlots.id, appointments.slotId))
      .innerJoin(users, eq(users.id, appointments.requesterUserId))
      .where(and(...conditions)).orderBy(desc(appointments.createdAt)).limit(200);
    return res.set('Cache-Control', 'private, no-store').json(rows);
  } catch { return res.status(500).json({ error: 'Impossible de charger les rendez-vous.' }); }
});

schoolOperationsRouter.patch('/appointments/:id/respond', requireAuth, requireRole([...appointmentStaffRoles]), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const action = requiredText(req.body?.action, 'Action', 30);
    if (!['CONFIRM', 'DECLINE', 'PROPOSE', 'COMPLETE'].includes(action)) throw new Error('Action de rendez-vous invalide.');
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const result = await db.transaction(async (tx) => {
      const [row] = await tx.select({ appointment: appointments, slot: appointmentSlots })
        .from(appointments).innerJoin(appointmentSlots, eq(appointmentSlots.id, appointments.slotId))
        .where(and(eq(appointments.id, req.params.id), eq(appointments.organizationId, org), eq(appointmentSlots.staffUserId, req.user!.id)))
        .for('update');
      if (!row) throw new Error('Rendez-vous introuvable ou non autorisé.');
      const current = row.appointment;
      if (action === 'CONFIRM' && current.status === 'PENDING') {
        await tx.update(appointments).set({ status: 'CONFIRMED', responseNote: note, respondedByUserId: req.user!.id, respondedAt: new Date(), updatedAt: new Date() }).where(eq(appointments.id, current.id));
        await appointmentEvent(tx, org, current.id, req.user!.id, 'CONFIRMED', note);
      } else if (action === 'DECLINE' && ['PENDING', 'PROPOSED'].includes(current.status)) {
        await tx.update(appointments).set({ status: 'DECLINED', responseNote: note, respondedByUserId: req.user!.id, respondedAt: new Date(), updatedAt: new Date() }).where(eq(appointments.id, current.id));
        await tx.update(appointmentSlots).set({ status: 'OPEN' }).where(and(eq(appointmentSlots.id, current.slotId), eq(appointmentSlots.status, 'BOOKED')));
        if (current.proposedSlotId) await tx.update(appointmentSlots).set({ status: 'OPEN' }).where(and(eq(appointmentSlots.id, current.proposedSlotId), eq(appointmentSlots.status, 'BOOKED')));
        await appointmentEvent(tx, org, current.id, req.user!.id, 'DECLINED', note);
      } else if (action === 'PROPOSE' && current.status === 'PENDING') {
        const proposedSlotId = requiredText(req.body?.proposedSlotId, 'Créneau alternatif', 120);
        const [alternative] = await tx.select().from(appointmentSlots)
          .where(and(eq(appointmentSlots.id, proposedSlotId), eq(appointmentSlots.organizationId, org), eq(appointmentSlots.staffUserId, req.user!.id))).for('update');
        if (!alternative || alternative.status !== 'OPEN' || alternative.startsAt <= new Date()) throw new Error('Le créneau alternatif n’est plus disponible.');
        await tx.update(appointmentSlots).set({ status: 'BOOKED' }).where(and(eq(appointmentSlots.id, proposedSlotId), eq(appointmentSlots.status, 'OPEN')));
        await tx.update(appointments).set({ status: 'PROPOSED', proposedSlotId, responseNote: note, respondedByUserId: req.user!.id, respondedAt: new Date(), updatedAt: new Date() }).where(eq(appointments.id, current.id));
        await appointmentEvent(tx, org, current.id, req.user!.id, 'ALTERNATIVE_PROPOSED', note);
      } else if (action === 'COMPLETE' && current.status === 'CONFIRMED') {
        await tx.update(appointments).set({ status: 'COMPLETED', updatedAt: new Date() }).where(eq(appointments.id, current.id));
        await appointmentEvent(tx, org, current.id, req.user!.id, 'COMPLETED', note);
      } else throw new Error('Cette transition de statut n’est pas autorisée.');
      const notificationTitles: Record<string, string> = {
        CONFIRM: 'Rendez-vous confirmé',
        DECLINE: 'Demande de rendez-vous refusée',
        PROPOSE: 'Nouvel horaire proposé',
        COMPLETE: 'Rendez-vous terminé',
      };
      await appointmentNotification(tx, org, current.requesterUserId, current.id,
        notificationTitles[action], note || current.subject);
      return { id: current.id, action };
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'APPOINTMENT_' + result.action, entity: 'APPOINTMENT', entityId: result.id, details: note });
    return res.json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/appointments/:id/accept-proposal', requireAuth, requireRole([...appointmentRequesterRoles]), async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(appointments)
        .where(and(eq(appointments.id, req.params.id), eq(appointments.organizationId, org), eq(appointments.requesterUserId, req.user!.id))).for('update');
      if (!row || row.status !== 'PROPOSED' || !row.proposedSlotId) throw new Error('Aucune proposition active pour ce rendez-vous.');
      const [staffSlot] = await tx.select({ staffUserId: appointmentSlots.staffUserId }).from(appointmentSlots)
        .where(and(eq(appointmentSlots.id, row.proposedSlotId), eq(appointmentSlots.organizationId, org))).limit(1);
      await tx.update(appointmentSlots).set({ status: 'OPEN' }).where(and(eq(appointmentSlots.id, row.slotId), eq(appointmentSlots.status, 'BOOKED')));
      await tx.update(appointments).set({ slotId: row.proposedSlotId, proposedSlotId: null, status: 'CONFIRMED', updatedAt: new Date() }).where(eq(appointments.id, row.id));
      await appointmentEvent(tx, org, row.id, req.user!.id, 'ALTERNATIVE_ACCEPTED');
      if (staffSlot) await appointmentNotification(tx, org, staffSlot.staffUserId, row.id, 'Proposition de rendez-vous acceptée', row.subject);
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'APPOINTMENT_ALTERNATIVE_ACCEPTED', entity: 'APPOINTMENT', entityId: req.params.id });
    return res.json({ id: req.params.id, status: 'CONFIRMED' });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/appointments/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx.select().from(appointments)
        .where(and(eq(appointments.id, req.params.id), eq(appointments.organizationId, org), eq(appointments.requesterUserId, req.user!.id))).for('update');
      if (!row || !['PENDING', 'PROPOSED', 'CONFIRMED'].includes(row.status)) throw new Error('Ce rendez-vous ne peut plus être annulé.');
      const [staffSlot] = await tx.select({ staffUserId: appointmentSlots.staffUserId }).from(appointmentSlots)
        .where(and(eq(appointmentSlots.id, row.slotId), eq(appointmentSlots.organizationId, org))).limit(1);
      await tx.update(appointments).set({ status: 'CANCELLED', updatedAt: new Date() }).where(eq(appointments.id, row.id));
      await tx.update(appointmentSlots).set({ status: 'OPEN' }).where(and(eq(appointmentSlots.id, row.slotId), eq(appointmentSlots.status, 'BOOKED')));
      if (row.proposedSlotId) await tx.update(appointmentSlots).set({ status: 'OPEN' }).where(and(eq(appointmentSlots.id, row.proposedSlotId), eq(appointmentSlots.status, 'BOOKED')));
      await appointmentEvent(tx, org, row.id, req.user!.id, 'CANCELLED');
      if (staffSlot) await appointmentNotification(tx, org, staffSlot.staffUserId, row.id, 'Rendez-vous annulé', row.subject);
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'APPOINTMENT_CANCELLED', entity: 'APPOINTMENT', entityId: req.params.id });
    return res.json({ id: req.params.id, status: 'CANCELLED' });
  } catch (e) { return fail(res, e); }
});


schoolOperationsRouter.get('/appointments/:id/events', requireAuth, async (req: AuthenticatedRequest, res) => {
  const org = orgId(req, res); if (!org) return;
  try {
    const [access] = await db.select({ requesterUserId: appointments.requesterUserId, staffUserId: appointmentSlots.staffUserId })
      .from(appointments).innerJoin(appointmentSlots, eq(appointmentSlots.id, appointments.slotId))
      .where(and(eq(appointments.id, req.params.id), eq(appointments.organizationId, org))).limit(1);
    if (!access) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
    const isStaff = appointmentStaffRoles.some((role) => role === req.user!.role);
    if (access.requesterUserId !== req.user!.id && !(isStaff && (
      ['DIRECTION', 'ADMINISTRATION'].includes(req.user!.role || '') || access.staffUserId === req.user!.id
    ))) return res.status(403).json({ error: 'Accès refusé à cet historique.' });
    const events = await db.select({
      id: appointmentEvents.id, eventType: appointmentEvents.eventType,
      note: appointmentEvents.note, createdAt: appointmentEvents.createdAt,
      actorName: users.fullName,
    }).from(appointmentEvents)
      .innerJoin(users, eq(users.id, appointmentEvents.actorUserId))
      .where(and(eq(appointmentEvents.organizationId, org), eq(appointmentEvents.appointmentId, req.params.id)))
      .orderBy(appointmentEvents.createdAt);
    return res.set('Cache-Control', 'private, no-store').json(events);
  } catch { return res.status(500).json({ error: 'Impossible de charger l’historique du rendez-vous.' }); }
});


// Phase 9: controlled certificate register, tenant-scoped numbering and privacy-preserving public verification.
schoolOperationsRouter.get('/certificates/verify/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store, private').set('Referrer-Policy', 'no-referrer');
  const token = req.params.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.set('Cache-Control', 'no-store').status(404).json({ status: 'NOT_FOUND' });
  }
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const result = await db.execute(sql`
      SELECT c.certificate_number, c.certificate_type, c.status, c.issued_at,
             o.name AS organization_name
      FROM certificate_records c
      INNER JOIN organizations o ON o.id = c.organization_id
      WHERE c.verification_token_hash = ${tokenHash}
      LIMIT 1
    `);
    const rows = (result as any).rows || result;
    const certificate = rows[0];
    if (!certificate) return res.status(404).json({ status: 'NOT_FOUND' });
    return res.json({
      status: certificate.status === 'ISSUED' ? 'VALID' : 'REVOKED',
      certificateNumber: certificate.certificate_number,
      certificateType: certificate.certificate_type,
      organizationName: certificate.organization_name,
      issuedAt: certificate.issued_at,
    });
  } catch {
    return res.status(500).json({ error: 'Vérification temporairement indisponible.' });
  }
});

schoolOperationsRouter.get('/certificates', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : '';
    if (status && !['ISSUED', 'REVOKED'].includes(status)) return res.status(400).json({ error: 'Filtre de statut invalide.' });
    const result = await db.execute(sql`
      SELECT c.id, c.student_id, c.document_id, c.archive_document_id, c.certificate_number, c.certificate_type,
             c.title, c.academic_year, c.status, c.issued_at, c.revoked_at,
             c.revocation_reason, s.first_name, s.last_name
      FROM certificate_records c
      INNER JOIN students s ON s.id = c.student_id AND s.organization_id = c.organization_id
      WHERE c.organization_id = ${org}
        AND (${status} = '' OR c.status = ${status})
        AND (${studentId} = '' OR c.student_id = ${studentId})
      ORDER BY c.issued_at DESC
      LIMIT 200
    `);
    const rows = (result as any).rows || result;
    return res.set('Cache-Control', 'private, no-store').json(rows);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger le registre des certificats.' });
  }
});

schoolOperationsRouter.post('/certificates', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const studentId = requiredText(req.body?.studentId, 'Élève', 128);
    const documentId = req.body?.documentId == null || req.body.documentId === '' ? null : requiredText(req.body.documentId, 'Document officiel', 128);
    const certificateType = requiredText(req.body?.certificateType, 'Type de certificat', 40).toUpperCase();
    const title = requiredText(req.body?.title, 'Titre du certificat', 180);
    const academicYear = req.body?.academicYear == null || req.body.academicYear === ''
      ? null : requiredText(req.body.academicYear, 'Année scolaire', 20);
    if (!['ENROLLMENT', 'ATTENDANCE', 'COMPLETION', 'CONDUCT', 'TRANSFER', 'OTHER'].includes(certificateType)) {
      return res.status(400).json({ error: 'Type de certificat non pris en charge.' });
    }

    const issued = await db.transaction(async (tx) => {
      const studentResult = await tx.execute(sql`
        SELECT s.id, s.first_name, s.last_name, s.matricule, o.name AS organization_name
        FROM students s
        INNER JOIN organizations o ON o.id = s.organization_id
        WHERE s.id = ${studentId} AND s.organization_id = ${org}
          AND (s.status = 'ENROLLED' OR (${certificateType} = 'TRANSFER' AND s.status = 'TRANSFERRED'))
        FOR SHARE OF s
      `);
      const studentRows = (studentResult as any).rows || studentResult;
      if (!studentRows.length) throw new Error('Élève actif introuvable dans cet établissement.');

      if (documentId) {
        const documentResult = await tx.execute(sql`
          SELECT id FROM documents
          WHERE id = ${documentId} AND organization_id = ${org}
            AND student_id = ${studentId} AND category IN ('CERTIFICAT', 'CERTIFICATE')
          FOR UPDATE
        `);
        const documentRows = (documentResult as any).rows || documentResult;
        if (!documentRows.length) throw new Error('Le document doit être un certificat téléversé pour cet élève.');
      }

      const sequenceResult = await tx.execute(sql`
        INSERT INTO certificate_sequences (organization_id, current_value)
        VALUES (${org}, 1)
        ON CONFLICT (organization_id)
        DO UPDATE SET current_value = certificate_sequences.current_value + 1
        RETURNING current_value
      `);
      const sequenceRows = (sequenceResult as any).rows || sequenceResult;
      const sequence = Number(sequenceRows[0]?.current_value);
      if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('Impossible de réserver un numéro de certificat.');

      const year = new Date().getUTCFullYear();
      const certificateNumber = 'CERT-' + year + '-' + String(sequence).padStart(6, '0');
      const verificationToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(verificationToken).digest('hex');
      const tokenCiphertext = encryptCertificateVerificationToken(verificationToken);
      const id = 'cert_' + crypto.randomUUID();
      const archiveDocumentId = 'doc_certificate_archive_' + crypto.randomUUID();
      const insertResult = await tx.execute(sql`
        INSERT INTO certificate_records (
          id, organization_id, student_id, document_id, certificate_number,
          certificate_type, title, academic_year, verification_token_hash,
          verification_token_ciphertext, status, issued_by_user_id
        ) VALUES (
          ${id}, ${org}, ${studentId}, ${documentId}, ${certificateNumber},
          ${certificateType}, ${title}, ${academicYear}, ${tokenHash},
          ${tokenCiphertext}, 'ISSUED', ${req.user!.id}
        )
        RETURNING id, certificate_number, status, issued_at
      `);
      const insertedRows = (insertResult as any).rows || insertResult;
      await tx.insert(documents).values({
        id: archiveDocumentId, organizationId: org,
        title: 'Certificat officiel ' + certificateNumber,
        category: 'CERTIFICAT',
        fileUrl: '/api/certificates/' + id + '/pdf',
        studentId, uploadedByUserId: req.user!.id,
      });
      const archiveSnapshot = JSON.stringify({
        organizationName: studentRows[0].organization_name,
        studentName: studentRows[0].first_name + ' ' + studentRows[0].last_name,
        studentNumber: studentRows[0].matricule,
        certificateNumber,
        certificateTitle: title,
        certificateType,
        academicYear: academicYear || '',
        issuedAt: new Date(insertedRows[0].issued_at).toISOString().slice(0, 10),
      });
      await tx.execute(sql`
        UPDATE certificate_records
        SET archive_document_id = ${archiveDocumentId},
            archive_snapshot = ${archiveSnapshot}
        WHERE id = ${id} AND organization_id = ${org}
      `);
      return { ...insertedRows[0], verificationToken, archiveDocumentId };
    });

    await audit(req, org, 'CERTIFICATE_ISSUED', 'CERTIFICATE', issued.id,
      'Émission du certificat ' + issued.certificate_number + ' (' + certificateType + ').');
    return res.status(201).set('Cache-Control', 'no-store').json({
      id: issued.id,
      certificateNumber: issued.certificate_number,
      status: issued.status,
      issuedAt: issued.issued_at,
      verificationToken: issued.verificationToken,
      verificationPath: '/api/certificates/verify/' + issued.verificationToken,
      publicPagePath: '/verify/certificate/' + issued.verificationToken,
      archiveDocumentId: issued.archiveDocumentId,
      pdfPath: '/api/certificates/' + issued.id + '/pdf',
    });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/certificates/:id/pdf', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store').set('Referrer-Policy', 'no-referrer').set('X-Content-Type-Options', 'nosniff');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Certificat', 128);
    const result = await db.execute(sql`
      SELECT c.id, c.student_id, c.certificate_number, c.status,
             c.verification_token_ciphertext, c.archive_snapshot
      FROM certificate_records c
      WHERE c.id = ${id} AND c.organization_id = ${org}
      LIMIT 1
    `);
    const rows = (result as any).rows || result;
    const certificate = rows[0];
    if (!certificate) return res.status(404).json({ error: 'Certificat introuvable.' });

    let allowed = ['DIRECTION', 'ADMINISTRATION'].includes(req.user!.role || '');
    if (req.user!.role === 'ELEVE') {
      const own = await db.execute(sql`
        SELECT id FROM students
        WHERE id = ${certificate.student_id} AND organization_id = ${org} AND user_id = ${req.user!.id}
        LIMIT 1
      `);
      allowed = (((own as any).rows || own).length > 0);
    } else if (req.user!.role === 'PARENT') {
      const linked = await db.execute(sql`
        SELECT sg.student_id FROM student_guardians sg
        INNER JOIN guardians g ON g.id = sg.guardian_id AND g.organization_id = ${org}
        WHERE sg.organization_id = ${org} AND sg.student_id = ${certificate.student_id} AND g.user_id = ${req.user!.id}
        LIMIT 1
      `);
      allowed = (((linked as any).rows || linked).length > 0);
    }
    if (!allowed) return res.status(403).json({ error: 'Accès non autorisé à ce certificat.' });
    if (!certificate.verification_token_ciphertext) {
      return res.status(409).json({ error: 'Ce certificat ancien ne possède pas encore d’archive PDF vérifiable.' });
    }

    if (!certificate.archive_snapshot) {
      return res.status(409).json({ error: 'L’archive de ce certificat doit être régénérée par la Direction.' });
    }
    const snapshot = JSON.parse(certificate.archive_snapshot);
    const snapshotFields = ['organizationName', 'studentName', 'studentNumber', 'certificateNumber', 'certificateTitle', 'certificateType', 'academicYear', 'issuedAt'];
    if (!snapshot || snapshotFields.some((field) => typeof snapshot[field] !== 'string')) {
      return res.status(409).json({ error: 'Les données immuables de cette archive sont invalides.' });
    }
    const verificationToken = decryptCertificateVerificationToken(certificate.verification_token_ciphertext);
    const configuredPublicUrl = process.env.PUBLIC_APP_URL || process.env.APP_URL;
    if (!configuredPublicUrl) return res.status(503).json({ error: 'URL publique de la plateforme non configurée.' });
    const publicUrl = new URL(configuredPublicUrl);
    if (!['http:', 'https:'].includes(publicUrl.protocol) || publicUrl.username || publicUrl.password) {
      return res.status(503).json({ error: 'URL publique de la plateforme invalide.' });
    }
    const verificationUrl = publicUrl.origin + '/verify/certificate/' + verificationToken;
    const pdf = createCertificatePdf({
      ...snapshot,
      verificationUrl,
      revoked: certificate.status === 'REVOKED',
    });
    return res.status(200)
      .set('Content-Type', 'application/pdf')
      .set('Content-Disposition', `inline; filename="${certificate.certificate_number}.pdf"`)
      .set('Content-Length', String(pdf.length))
      .send(pdf);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/certificates/:id/revoke', requireAuth, requireRole(['DIRECTION']), requireReauth, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const reason = requiredText(req.body?.reason, 'Motif de révocation', 500);
    if (reason.length < 12) throw new Error('Le motif de révocation doit contenir au moins 12 caractères.');
    const id = requiredText(req.params.id, 'Certificat', 128);
    const revoked = await db.transaction(async (tx) => {
      const result = await tx.execute(sql`
        SELECT id, certificate_number, status FROM certificate_records
        WHERE id = ${id} AND organization_id = ${org}
        FOR UPDATE
      `);
      const rows = (result as any).rows || result;
      if (!rows.length) throw new Error('Certificat introuvable.');
      if (rows[0].status !== 'ISSUED') throw new Error('Seul un certificat émis peut être révoqué.');
      const update = await tx.execute(sql`
        UPDATE certificate_records
        SET status = 'REVOKED', revoked_at = NOW(), revoked_by_user_id = ${req.user!.id},
            revocation_reason = ${reason}
        WHERE id = ${id} AND organization_id = ${org}
        RETURNING id, certificate_number, status, revoked_at
      `);
      const updatedRows = (update as any).rows || update;
      return updatedRows[0];
    });
    await audit(req, org, 'CERTIFICATE_REVOKED', 'CERTIFICATE', id,
      'Révocation du certificat ' + revoked.certificate_number + '. Motif enregistré dans le registre privé.');
    return res.set('Cache-Control', 'no-store').json(revoked);
  } catch (e) { return fail(res, e); }
});


// Phase 9: supplier procurement with independent approval, stock receipt and payable reconciliation.
const purchaseRead = [requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES', 'COMPTABILITE'])] as const;
const purchaseRequestManage = [requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES'])] as const;
const purchaseSupplierManage = [requireAuth, requireRole(['DIRECTION', 'COMPTABILITE'])] as const;
const purchaseApprove = [requireAuth, requireRole(['DIRECTION', 'COMPTABILITE'])] as const;
const purchaseReceive = [requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES'])] as const;

schoolOperationsRouter.get('/operations/purchases/suppliers', ...purchaseRead, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const result = await db.execute(sql`
      SELECT id, name, contact_name, phone, email, tax_id, address, status, created_at
      FROM purchase_suppliers WHERE organization_id = ${org}
      ORDER BY name LIMIT 300
    `);
    return res.json((result as any).rows || result);
  } catch { return res.status(500).json({ error: 'Impossible de charger les fournisseurs.' }); }
});

schoolOperationsRouter.post('/operations/purchases/suppliers', ...purchaseSupplierManage, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const id = 'supplier_' + crypto.randomUUID();
    const name = requiredText(b.name, 'Nom du fournisseur', 180);
    const contactName = typeof b.contactName === 'string' ? b.contactName.trim().slice(0, 160) : '';
    const phone = typeof b.phone === 'string' ? b.phone.trim().slice(0, 40) : '';
    const email = typeof b.email === 'string' ? b.email.trim().slice(0, 180).toLowerCase() : '';
    const taxId = typeof b.taxId === 'string' ? b.taxId.trim().slice(0, 80) : '';
    const address = typeof b.address === 'string' ? b.address.trim().slice(0, 500) : '';
    const result = await db.execute(sql`
      INSERT INTO purchase_suppliers
        (id, organization_id, name, contact_name, phone, email, tax_id, address, created_by_user_id)
      VALUES
        (${id}, ${org}, ${name}, ${contactName}, ${phone}, ${email}, ${taxId}, ${address}, ${req.user!.id})
      RETURNING id, name, contact_name, phone, email, tax_id, address, status, created_at
    `);
    const rows = (result as any).rows || result;
    await audit(req, org, 'PURCHASE_SUPPLIER_CREATED', 'PURCHASE_SUPPLIER', id, name);
    return res.status(201).json(rows[0]);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/purchases', ...purchaseRead, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const result = await db.execute(sql`
      SELECT p.id, p.request_number, p.purpose, p.status, p.created_at, p.submitted_at,
             p.decided_at, p.decision_note, p.requester_user_id, u.full_name AS requester_name,
             s.id AS supplier_id, s.name AS supplier_name,
             (SELECT COUNT(*)::int FROM purchase_request_lines l WHERE l.organization_id = p.organization_id AND l.request_id = p.id) AS line_count,
             (SELECT COALESCE(SUM(l.quantity_requested * l.unit_cost), 0)
                FROM purchase_request_lines l WHERE l.organization_id = p.organization_id AND l.request_id = p.id) AS requested_total
      FROM purchase_requests p
      INNER JOIN purchase_suppliers s ON s.id = p.supplier_id AND s.organization_id = p.organization_id
      INNER JOIN users u ON u.id = p.requester_user_id
      WHERE p.organization_id = ${org} AND (${status} = '' OR p.status = ${status})
      ORDER BY p.created_at DESC LIMIT 200
    `);
    return res.json((result as any).rows || result);
  } catch { return res.status(500).json({ error: 'Impossible de charger les demandes d’achat.' }); }
});

schoolOperationsRouter.get('/operations/purchases/:id', ...purchaseRead, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const requestId = requiredText(req.params.id, 'Demande', 128);
    const headerResult = await db.execute(sql`
      SELECT p.*, s.name AS supplier_name, u.full_name AS requester_name
      FROM purchase_requests p
      INNER JOIN purchase_suppliers s ON s.id = p.supplier_id AND s.organization_id = p.organization_id
      INNER JOIN users u ON u.id = p.requester_user_id
      WHERE p.id = ${requestId} AND p.organization_id = ${org}
      LIMIT 1
    `);
    const headers = (headerResult as any).rows || headerResult;
    if (!headers.length) return res.status(404).json({ error: 'Demande d’achat introuvable.' });
    const [linesResult, approvalsResult, receiptsResult] = await Promise.all([
      db.execute(sql`
        SELECT l.id, l.item_id, l.description, l.quantity_requested, l.quantity_received,
               l.unit, l.unit_cost, i.code AS item_code, i.name AS item_name
        FROM purchase_request_lines l
        INNER JOIN inventory_items i ON i.id = l.item_id AND i.organization_id = l.organization_id
        WHERE l.organization_id = ${org} AND l.request_id = ${requestId}
        ORDER BY l.created_at
      `),
      db.execute(sql`
        SELECT a.id, a.decision, a.note, a.created_at, u.full_name AS actor_name
        FROM purchase_approvals a INNER JOIN users u ON u.id = a.actor_user_id
        WHERE a.organization_id = ${org} AND a.request_id = ${requestId}
        ORDER BY a.created_at
      `),
      db.execute(sql`
        SELECT r.id, r.delivery_reference, r.notes, r.received_at, u.full_name AS received_by_name
        FROM purchase_receipts r INNER JOIN users u ON u.id = r.received_by_user_id
        WHERE r.organization_id = ${org} AND r.request_id = ${requestId}
        ORDER BY r.received_at DESC
      `),
    ]);
    return res.json({
      ...headers[0],
      lines: (linesResult as any).rows || linesResult,
      approvals: (approvalsResult as any).rows || approvalsResult,
      receipts: (receiptsResult as any).rows || receiptsResult,
    });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/purchases', ...purchaseRequestManage, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const b = req.body || {};
    const supplierId = requiredText(b.supplierId, 'Fournisseur', 128);
    const purpose = requiredText(b.purpose, 'Motif de l’achat', 500);
    if (!Array.isArray(b.lines) || b.lines.length < 1 || b.lines.length > 50) {
      throw new Error('Une demande doit contenir entre 1 et 50 lignes.');
    }
    const id = 'purchase_' + crypto.randomUUID();
    const created = await db.transaction(async (tx) => {
      const supplierResult = await tx.execute(sql`
        SELECT id FROM purchase_suppliers
        WHERE id = ${supplierId} AND organization_id = ${org} AND status = 'ACTIVE'
        FOR SHARE
      `);
      const supplierRows = (supplierResult as any).rows || supplierResult;
      if (!supplierRows.length) throw new Error('Fournisseur actif introuvable dans cet établissement.');

      const sequenceResult = await tx.execute(sql`
        INSERT INTO purchase_sequences (organization_id, current_value)
        VALUES (${org}, 1)
        ON CONFLICT (organization_id)
        DO UPDATE SET current_value = purchase_sequences.current_value + 1
        RETURNING current_value
      `);
      const sequenceRows = (sequenceResult as any).rows || sequenceResult;
      const sequence = Number(sequenceRows[0]?.current_value);
      if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('Impossible de numéroter la demande.');
      const requestNumber = 'ACH-' + new Date().getUTCFullYear() + '-' + String(sequence).padStart(6, '0');
      await tx.execute(sql`
        INSERT INTO purchase_requests (id, organization_id, request_number, requester_user_id, supplier_id, purpose)
        VALUES (${id}, ${org}, ${requestNumber}, ${req.user!.id}, ${supplierId}, ${purpose})
      `);

      for (const rawLine of b.lines) {
        const line = rawLine || {};
        const itemId = requiredText(line.itemId, 'Article', 128);
        const quantity = positiveInt(line.quantityRequested, 'Quantité demandée', 1000000);
        const unitCostCents = moneyToCents(line.unitCost, 'Coût unitaire');
        if (unitCostCents <= 0) throw new Error('Le coût unitaire doit être supérieur à zéro.');
        const itemResult = await tx.execute(sql`
          SELECT id, name, unit FROM inventory_items
          WHERE id = ${itemId} AND organization_id = ${org}
          FOR SHARE
        `);
        const itemRows = (itemResult as any).rows || itemResult;
        if (!itemRows.length) throw new Error('Un article de la demande est introuvable dans cet établissement.');
        const description = typeof line.description === 'string' && line.description.trim()
          ? line.description.trim().slice(0, 180) : itemRows[0].name;
        const unit = typeof line.unit === 'string' && line.unit.trim()
          ? requiredText(line.unit, 'Unité', 30) : itemRows[0].unit;
        await tx.execute(sql`
          INSERT INTO purchase_request_lines
            (id, organization_id, request_id, item_id, description, quantity_requested, unit, unit_cost)
          VALUES
            (${'purchase_line_' + crypto.randomUUID()}, ${org}, ${id}, ${itemId}, ${description}, ${quantity}, ${unit}, ${centsToMoney(unitCostCents)})
        `);
      }
      return { id, requestNumber };
    });
    await audit(req, org, 'PURCHASE_REQUEST_CREATED', 'PURCHASE_REQUEST', id, created.requestNumber);
    return res.status(201).json({ ...created, status: 'DRAFT' });
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/purchases/:id/submit', ...purchaseRequestManage, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Demande', 128);
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`
        SELECT id, requester_user_id, status FROM purchase_requests
        WHERE id = ${id} AND organization_id = ${org} FOR UPDATE
      `);
      const rows = (locked as any).rows || locked;
      if (!rows.length) throw new Error('Demande d’achat introuvable.');
      if (rows[0].requester_user_id !== req.user!.id) throw new Error('Seul le demandeur peut soumettre sa demande.');
      if (rows[0].status !== 'DRAFT') throw new Error('Seule une demande en brouillon peut être soumise.');
      const countResult = await tx.execute(sql`
        SELECT COUNT(*)::int AS count FROM purchase_request_lines
        WHERE organization_id = ${org} AND request_id = ${id}
      `);
      const countRows = (countResult as any).rows || countResult;
      if (Number(countRows[0]?.count || 0) < 1) throw new Error('Ajoutez au moins une ligne avant la soumission.');
      const updated = await tx.execute(sql`
        UPDATE purchase_requests SET status = 'SUBMITTED', submitted_at = NOW(), updated_at = NOW()
        WHERE id = ${id} AND organization_id = ${org}
        RETURNING id, request_number, status, submitted_at
      `);
      return ((updated as any).rows || updated)[0];
    });
    await audit(req, org, 'PURCHASE_REQUEST_SUBMITTED', 'PURCHASE_REQUEST', id, result.request_number);
    return res.json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/purchases/:id/decision', ...purchaseApprove, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Demande', 128);
    const decision = String(req.body?.decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) throw new Error('Décision invalide.');
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    if (decision === 'REJECTED' && note.length < 12) throw new Error('Un motif détaillé est obligatoire pour refuser une demande.');
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`
        SELECT id, request_number, requester_user_id, status FROM purchase_requests
        WHERE id = ${id} AND organization_id = ${org} FOR UPDATE
      `);
      const rows = (locked as any).rows || locked;
      if (!rows.length) throw new Error('Demande d’achat introuvable.');
      if (rows[0].requester_user_id === req.user!.id) throw new Error('Le demandeur ne peut pas approuver ou refuser sa propre demande.');
      if (rows[0].status !== 'SUBMITTED') throw new Error('Cette demande n’est plus en attente de décision.');
      await tx.execute(sql`
        INSERT INTO purchase_approvals (id, organization_id, request_id, decision, actor_user_id, note)
        VALUES (${'purchase_approval_' + crypto.randomUUID()}, ${org}, ${id}, ${decision}, ${req.user!.id}, ${note})
      `);
      const updated = await tx.execute(sql`
        UPDATE purchase_requests
        SET status = ${decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'},
            decided_at = NOW(), decided_by_user_id = ${req.user!.id},
            decision_note = ${note}, updated_at = NOW()
        WHERE id = ${id} AND organization_id = ${org}
        RETURNING id, request_number, status, decided_at
      `);
      return ((updated as any).rows || updated)[0];
    });
    await audit(req, org, decision === 'APPROVED' ? 'PURCHASE_REQUEST_APPROVED' : 'PURCHASE_REQUEST_REJECTED',
      'PURCHASE_REQUEST', id, result.request_number + (note ? ' — ' + note : ''));
    return res.json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/purchases/:id/receive', ...purchaseReceive, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Demande', 128);
    const lines = req.body?.lines;
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 50) throw new Error('Indiquez au moins une ligne reçue.');
    const deliveryReference = typeof req.body?.deliveryReference === 'string' ? req.body.deliveryReference.trim().slice(0, 120) : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';
    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`
        SELECT id, request_number, status FROM purchase_requests
        WHERE id = ${id} AND organization_id = ${org} FOR UPDATE
      `);
      const rows = (locked as any).rows || locked;
      if (!rows.length) throw new Error('Demande d’achat introuvable.');
      if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(rows[0].status)) throw new Error('La demande doit être approuvée avant réception.');
      const receiptId = 'purchase_receipt_' + crypto.randomUUID();
      await tx.execute(sql`
        INSERT INTO purchase_receipts (id, organization_id, request_id, received_by_user_id, delivery_reference, notes)
        VALUES (${receiptId}, ${org}, ${id}, ${req.user!.id}, ${deliveryReference}, ${notes})
      `);
      let receivedTotal = 0;
      for (const rawLine of lines) {
        const lineId = requiredText(rawLine?.lineId, 'Ligne de demande', 128);
        const quantity = positiveInt(rawLine?.quantityReceived, 'Quantité reçue', 1000000);
        const lineResult = await tx.execute(sql`
          SELECT l.id, l.item_id, l.quantity_requested, l.quantity_received, l.unit_cost,
                 i.name AS item_name
          FROM purchase_request_lines l
          INNER JOIN inventory_items i ON i.id = l.item_id AND i.organization_id = l.organization_id
          WHERE l.id = ${lineId} AND l.request_id = ${id} AND l.organization_id = ${org}
          FOR UPDATE OF l, i
        `);
        const lineRows = (lineResult as any).rows || lineResult;
        if (!lineRows.length) throw new Error('Une ligne de réception est invalide.');
        const line = lineRows[0];
        if (Number(line.quantity_received) + quantity > Number(line.quantity_requested)) {
          throw new Error('La quantité reçue dépasse la quantité commandée pour ' + line.item_name + '.');
        }
        await tx.execute(sql`
          UPDATE purchase_request_lines
          SET quantity_received = quantity_received + ${quantity}
          WHERE id = ${lineId} AND organization_id = ${org}
        `);
        await tx.execute(sql`
          UPDATE inventory_items
          SET unit_value = CASE WHEN quantity + ${quantity} > 0
                THEN ((quantity * unit_value + ${quantity} * CAST(${line.unit_cost} AS NUMERIC(12,2))) / (quantity + ${quantity}))
                ELSE unit_value END,
              quantity = quantity + ${quantity}
          WHERE id = ${line.item_id} AND organization_id = ${org}
        `);
        await tx.execute(sql`
          INSERT INTO inventory_transactions
            (id, organization_id, item_id, transaction_type, quantity, reference, performed_by_user_id, date, notes)
          VALUES
            (${'stock_' + crypto.randomUUID()}, ${org}, ${line.item_id}, 'ENTRY', ${quantity},
             ${rows[0].request_number}, ${req.user!.id}, ${new Date().toISOString().slice(0, 10)},
             ${'Réception achat — ' + rows[0].request_number})
        `);
        await tx.execute(sql`
          INSERT INTO purchase_receipt_lines (id, organization_id, receipt_id, request_line_id, quantity_received)
          VALUES (${'purchase_receipt_line_' + crypto.randomUUID()}, ${org}, ${receiptId}, ${lineId}, ${quantity})
        `);
        receivedTotal += quantity;
      }
      const remainingResult = await tx.execute(sql`
        SELECT COUNT(*)::int AS remaining FROM purchase_request_lines
        WHERE organization_id = ${org} AND request_id = ${id} AND quantity_received < quantity_requested
      `);
      const remainingRows = (remainingResult as any).rows || remainingResult;
      const status = Number(remainingRows[0]?.remaining || 0) === 0 ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      await tx.execute(sql`
        UPDATE purchase_requests SET status = ${status}, updated_at = NOW()
        WHERE id = ${id} AND organization_id = ${org}
      `);
      return { receiptId, requestNumber: rows[0].request_number, status, receivedQuantity: receivedTotal };
    });
    await audit(req, org, 'PURCHASE_RECEIVED', 'PURCHASE_REQUEST', id,
      result.requestNumber + ' — ' + result.receivedQuantity + ' unité(s) reçue(s).');
    return res.status(201).json(result);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/purchases-finance', ...purchaseApprove, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const result = await db.execute(sql`
      SELECT f.id, f.request_id, p.request_number, f.supplier_id, s.name AS supplier_name,
             f.invoice_number, f.invoice_date, f.amount, f.amount_paid, f.status, f.created_at
      FROM purchase_finance_entries f
      INNER JOIN purchase_requests p ON p.id = f.request_id AND p.organization_id = f.organization_id
      INNER JOIN purchase_suppliers s ON s.id = f.supplier_id AND s.organization_id = f.organization_id
      WHERE f.organization_id = ${org}
      ORDER BY f.invoice_date DESC, f.created_at DESC LIMIT 200
    `);
    return res.json((result as any).rows || result);
  } catch { return res.status(500).json({ error: 'Impossible de charger les engagements fournisseurs.' }); }
});

schoolOperationsRouter.post('/operations/purchases/:id/invoices', ...purchaseApprove, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Demande', 128);
    const invoiceNumber = requiredText(req.body?.invoiceNumber, 'Numéro de facture fournisseur', 100);
    const invoiceDate = validDate(req.body?.invoiceDate, 'Date de facture');
    const amountCents = moneyToCents(req.body?.amount, 'Montant de facture');
    if (amountCents <= 0) throw new Error('Le montant de la facture doit être supérieur à zéro.');
    const entry = await db.transaction(async (tx) => {
      const requestResult = await tx.execute(sql`
        SELECT id, request_number, supplier_id, status FROM purchase_requests
        WHERE id = ${id} AND organization_id = ${org} FOR SHARE
      `);
      const rows = (requestResult as any).rows || requestResult;
      if (!rows.length) throw new Error('Demande d’achat introuvable.');
      if (!['APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(rows[0].status)) {
        throw new Error('La facture ne peut être enregistrée qu’après approbation.');
      }

      const [expenseAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.organizationId, org), eq(accounts.code, '601'))).limit(1);
      const [supplierAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.organizationId, org), eq(accounts.code, '401'))).limit(1);
      if (!expenseAccount || expenseAccount.type !== 'EXPENSE' || !supplierAccount || supplierAccount.type !== 'LIABILITY') {
        throw new Error('Plan comptable incomplet : les comptes 601 (achats) et 401 (fournisseurs) doivent être configurés avant de comptabiliser une facture.');
      }

      const financeId = 'purchase_invoice_' + crypto.randomUUID();
      const journalId = 'je_purchase_invoice_' + crypto.randomUUID();
      const year = Number(invoiceDate.slice(0, 4));
      const entryNumber = `ECR-${year}-ACH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      await tx.insert(journalEntries).values({
        id: journalId, organizationId: org, entryNumber, date: invoiceDate,
        description: `Facture fournisseur ${invoiceNumber} — demande ${rows[0].request_number}`,
        reference: `PURCHASE_INVOICE:${financeId}`,
      });
      await tx.insert(journalLines).values([
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: journalId, accountId: expenseAccount.id, debit: centsToMoney(amountCents), credit: '0.00' },
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: journalId, accountId: supplierAccount.id, debit: '0.00', credit: centsToMoney(amountCents) },
      ]);

      const inserted = await tx.execute(sql`
        INSERT INTO purchase_finance_entries
          (id, organization_id, request_id, supplier_id, invoice_number, invoice_date, amount, journal_entry_id, recorded_by_user_id)
        VALUES
          (${financeId}, ${org}, ${id}, ${rows[0].supplier_id}, ${invoiceNumber}, ${invoiceDate}, ${centsToMoney(amountCents)}, ${journalId}, ${req.user!.id})
        RETURNING id, invoice_number, amount, amount_paid, status, journal_entry_id
      `);
      return ((inserted as any).rows || inserted)[0];
    });
    await audit(req, org, 'PURCHASE_SUPPLIER_INVOICE_RECORDED', 'PURCHASE_FINANCE_ENTRY', entry.id,
      'Facture ' + invoiceNumber + ' — ' + entry.amount + ' ; écriture comptable ' + entry.journal_entry_id);
    return res.status(201).json(entry);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.post('/operations/purchases/finance/:id/payments', ...purchaseApprove, requireReauth, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const id = requiredText(req.params.id, 'Facture fournisseur', 128);
    const cashSessionId = requiredText(req.body?.cashSessionId, 'Session de caisse', 128);
    const amountCents = moneyToCents(req.body?.amount, 'Montant payé');
    if (amountCents <= 0) throw new Error('Le montant payé doit être supérieur à zéro.');
    const reference = requiredText(req.body?.paymentReference, 'Référence interne du paiement', 120);
    const payment = await db.transaction(async (tx) => {
      const locked = await tx.execute(sql`
        SELECT id, amount, amount_paid, status, invoice_number FROM purchase_finance_entries
        WHERE id = ${id} AND organization_id = ${org} FOR UPDATE
      `);
      const rows = (locked as any).rows || locked;
      if (!rows.length) throw new Error('Facture fournisseur introuvable.');
      if (rows[0].status === 'PAID') throw new Error('Cette facture est déjà réglée.');
      const totalCents = moneyToCents(String(rows[0].amount), 'Montant de facture');
      const paidCents = moneyToCents(String(rows[0].amount_paid), 'Montant déjà payé');
      if (paidCents + amountCents > totalCents) throw new Error('Le paiement dépasse le solde restant.');

      const sessionResult = await tx.execute(sql`
        SELECT s.id, s.cashier_id, s.status, s.theoretical_balance, s.cash_register_id,
               r.current_balance, r.currency AS register_currency, o.currency AS organization_currency
        FROM cash_sessions s
        INNER JOIN cash_registers r ON r.id = s.cash_register_id
        INNER JOIN organizations o ON o.id = r.organization_id
        WHERE s.id = ${cashSessionId} AND r.organization_id = ${org}
        FOR UPDATE OF s, r
      `);
      const sessionRows = (sessionResult as any).rows || sessionResult;
      if (!sessionRows.length) throw new Error('Session de caisse introuvable dans cet établissement.');
      const session = sessionRows[0];
      if (session.status !== 'OPEN') throw new Error('La session de caisse est clôturée.');
      if (session.cashier_id !== req.user!.id) throw new Error('Seul le caissier propriétaire de la session peut effectuer ce décaissement.');
      if ((session.register_currency || 'HTG') !== (session.organization_currency || 'HTG')) {
        throw new Error('La devise de la caisse ne correspond pas à celle de l’établissement.');
      }
      const sessionBalanceCents = moneyToCents(String(session.theoretical_balance), 'Solde théorique de caisse');
      const registerBalanceCents = moneyToCents(String(session.current_balance), 'Solde de caisse');
      if (sessionBalanceCents < amountCents || registerBalanceCents < amountCents) {
        throw new Error('Solde de caisse insuffisant pour ce paiement fournisseur.');
      }

      const [supplierAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.organizationId, org), eq(accounts.code, '401'))).limit(1);
      const [cashAccount] = await tx.select().from(accounts)
        .where(and(eq(accounts.organizationId, org), eq(accounts.code, '531'))).limit(1);
      if (!supplierAccount || supplierAccount.type !== 'LIABILITY' || !cashAccount || cashAccount.type !== 'ASSET') {
        throw new Error('Plan comptable incomplet : les comptes 401 (fournisseurs) et 531 (caisse) doivent être configurés avant le paiement.');
      }

      const paymentId = 'purchase_payment_' + crypto.randomUUID();
      const journalId = 'je_purchase_payment_' + crypto.randomUUID();
      const year = new Date().getFullYear();
      const entryNumber = `ECR-${year}-ACH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      await tx.insert(journalEntries).values({
        id: journalId, organizationId: org, entryNumber, date: new Date().toISOString().slice(0, 10),
        description: `Paiement fournisseur facture ${rows[0].invoice_number}`,
        reference: `PURCHASE_PAYMENT:${paymentId}`,
      });
      await tx.insert(journalLines).values([
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: journalId, accountId: supplierAccount.id, debit: centsToMoney(amountCents), credit: '0.00' },
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: journalId, accountId: cashAccount.id, debit: '0.00', credit: centsToMoney(amountCents) },
      ]);

      await tx.execute(sql`
        INSERT INTO purchase_payment_events
          (id, organization_id, finance_entry_id, amount, payment_reference, cash_session_id, journal_entry_id, paid_by_user_id)
        VALUES
          (${paymentId}, ${org}, ${id}, ${centsToMoney(amountCents)}, ${reference}, ${cashSessionId}, ${journalId}, ${req.user!.id})
      `);
      const newPaid = paidCents + amountCents;
      const status = newPaid === totalCents ? 'PAID' : 'PARTIALLY_PAID';
      const updated = await tx.execute(sql`
        UPDATE purchase_finance_entries
        SET amount_paid = ${centsToMoney(newPaid)}, status = ${status}, updated_at = NOW()
        WHERE id = ${id} AND organization_id = ${org}
        RETURNING id, invoice_number, amount, amount_paid, status, journal_entry_id
      `);
      await tx.execute(sql`
        UPDATE cash_sessions
        SET theoretical_balance = ${centsToMoney(sessionBalanceCents - amountCents)}
        WHERE id = ${cashSessionId} AND status = 'OPEN'
      `);
      await tx.execute(sql`
        UPDATE cash_registers
        SET current_balance = ${centsToMoney(registerBalanceCents - amountCents)}
        WHERE id = ${session.cash_register_id} AND organization_id = ${org}
      `);
      return { ...((updated as any).rows || updated)[0], paymentEventId: paymentId, paymentJournalEntryId: journalId, cashSessionId };
    });
    await audit(req, org, 'PURCHASE_SUPPLIER_PAYMENT_RECORDED', 'PURCHASE_FINANCE_ENTRY', id,
      'Paiement fournisseur enregistré — ' + payment.amount_paid + ' / ' + payment.amount + ' ; écriture comptable ' + payment.paymentJournalEntryId);
    return res.json(payment);
  } catch (e) { return fail(res, e); }
});

schoolOperationsRouter.get('/operations/purchase-items', ...purchaseRead, async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'private, no-store');
  const org = orgId(req, res); if (!org) return;
  try {
    const result = await db.execute(sql`
      SELECT id, code, name, unit, quantity, unit_value AS "unitValue"
      FROM inventory_items
      WHERE organization_id = ${org}
      ORDER BY name LIMIT 500
    `);
    return res.json((result as any).rows || result);
  } catch { return res.status(500).json({ error: 'Impossible de charger les articles disponibles pour les achats.' }); }
});
