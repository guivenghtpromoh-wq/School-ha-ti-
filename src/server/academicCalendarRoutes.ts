import { Router } from 'express';
import crypto from 'crypto';
import { and, asc, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { academicCalendarEvents, notifications, users } from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from './auth.ts';

export const academicCalendarRouter = Router();
const readAccess = [requireAuth] as const;
const manageAccess = [requireAuth, requireRole(['DIRECTION'])] as const;
const validCategory = (value: unknown): value is string => typeof value === 'string' && /^(OPENING|CLOSURE|HOLIDAY|EXAM|ASSESSMENT|MEETING|ADMINISTRATIVE|OTHER)$/.test(value);
const validAcademicYear = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{4}$/.test(value);
const validDate = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

academicCalendarRouter.get('/academic-calendar/events', ...readAccess, async (req: AuthenticatedRequest, res) => {
  const organizationId = req.user?.organizationId;
  if (!organizationId) return res.status(403).json({ error: 'Établissement introuvable.' });
  const year = typeof req.query.year === 'string' && /^\d{4}-\d{4}$/.test(req.query.year) ? req.query.year : '2026-2027';
  try {
    const rows = await db.select().from(academicCalendarEvents).where(and(
      eq(academicCalendarEvents.academicYear, year),
      or(eq(academicCalendarEvents.scope, 'MENFP'), and(eq(academicCalendarEvents.scope, 'SCHOOL'), eq(academicCalendarEvents.organizationId, organizationId))),
    )).orderBy(asc(academicCalendarEvents.startDate));
    return res.json({ events: rows, canManage: req.user?.role === 'DIRECTION', year });
  } catch {
    return res.status(500).json({ error: 'Impossible de charger le calendrier académique.' });
  }
});

academicCalendarRouter.post('/academic-calendar/events', ...manageAccess, async (req: AuthenticatedRequest, res) => {
  const organizationId = req.user?.organizationId;
  if (!organizationId) return res.status(403).json({ error: 'Établissement introuvable.' });
  const b = req.body || {};
  if (!validDate(b.startDate) || !validDate(b.endDate) || b.startDate > b.endDate) return res.status(400).json({ error: 'Les dates sont invalides.' });
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.trim().length > 160) return res.status(400).json({ error: 'Le titre est obligatoire (160 caractères maximum).' });
  if (!validCategory(b.category)) return res.status(400).json({ error: 'Catégorie invalide.' });
  if (b.notifyMembers !== undefined && typeof b.notifyMembers !== 'boolean') return res.status(400).json({ error: 'Option de notification invalide.' });
  const title = b.title.trim();
  const description = typeof b.description === 'string' ? b.description.trim().slice(0, 2000) : '';
  const row = {
    id: 'cal_' + crypto.randomUUID(), scope: 'SCHOOL', organizationId, academicYear: validAcademicYear(b.academicYear) ? b.academicYear : '2026-2027',
    title, description, category: b.category, startDate: b.startDate, endDate: b.endDate, sourceReference: '', createdByUserId: req.user!.id,
  };
  try {
    const created = await db.transaction(async (tx: any) => {
      const [event] = await tx.insert(academicCalendarEvents).values(row).returning();
      if (b.notifyMembers === true) {
        const members = await tx.select({ id: users.id }).from(users).where(and(eq(users.organizationId, organizationId), eq(users.isActive, true)));
        if (members.length) await tx.insert(notifications).values(members.map((member: { id: string }) => ({
          id: 'ntf_' + crypto.randomUUID(), organizationId, userId: member.id, type: 'ANNOUNCEMENT',
          title: 'Calendrier de l’établissement : ' + title,
          body: 'La Direction a publié une date dans le calendrier de l’établissement (' + row.startDate + (row.endDate !== row.startDate ? ' au ' + row.endDate : '') + '). Cette annonce est une décision locale et ne modifie pas le calendrier du MENFP.',
          link: '/academic-calendar', isRead: false,
        })));
      }
      return event;
    });
    return res.status(201).json(created);
  } catch {
    return res.status(500).json({ error: 'Impossible de créer cette date.' });
  }
});

academicCalendarRouter.patch('/academic-calendar/events/:id', ...manageAccess, async (req: AuthenticatedRequest, res) => {
  const organizationId = req.user?.organizationId;
  if (!organizationId) return res.status(403).json({ error: 'Établissement introuvable.' });
  const b = req.body || {};
  if (b.startDate !== undefined && !validDate(b.startDate)) return res.status(400).json({ error: 'Date de début invalide.' });
  if (b.endDate !== undefined && !validDate(b.endDate)) return res.status(400).json({ error: 'Date de fin invalide.' });
  if (b.title !== undefined && (typeof b.title !== 'string' || !b.title.trim() || b.title.trim().length > 160)) return res.status(400).json({ error: 'Le titre doit contenir entre 1 et 160 caractères.' });
  if (b.category !== undefined && !validCategory(b.category)) return res.status(400).json({ error: 'Catégorie invalide.' });
  if (b.description !== undefined && typeof b.description !== 'string') return res.status(400).json({ error: 'Description invalide.' });
  if (b.notifyMembers !== undefined && typeof b.notifyMembers !== 'boolean') return res.status(400).json({ error: 'Option de notification invalide.' });
  try {
    const [current] = await db.select().from(academicCalendarEvents).where(and(eq(academicCalendarEvents.id, req.params.id), eq(academicCalendarEvents.scope, 'SCHOOL'), eq(academicCalendarEvents.organizationId, organizationId))).limit(1);
    if (!current) return res.status(404).json({ error: 'Date locale introuvable.' });
    const startDate = b.startDate ?? current.startDate, endDate = b.endDate ?? current.endDate;
    if (startDate > endDate) return res.status(400).json({ error: 'La date de fin doit être égale ou postérieure à la date de début.' });
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (b.title !== undefined) patch.title = b.title.trim();
    if (typeof b.description === 'string') patch.description = b.description.trim().slice(0, 2000);
    if (b.category !== undefined) patch.category = b.category;
    if (b.startDate !== undefined) patch.startDate = startDate;
    if (b.endDate !== undefined) patch.endDate = endDate;
    const updated = await db.transaction(async (tx: any) => {
      const [event] = await tx.update(academicCalendarEvents).set(patch).where(and(eq(academicCalendarEvents.id, current.id), eq(academicCalendarEvents.scope, 'SCHOOL'), eq(academicCalendarEvents.organizationId, organizationId))).returning();
      if (b.notifyMembers === true) {
        const members = await tx.select({ id: users.id }).from(users).where(and(eq(users.organizationId, organizationId), eq(users.isActive, true)));
        if (members.length) await tx.insert(notifications).values(members.map((member: { id: string }) => ({
          id: 'ntf_' + crypto.randomUUID(), organizationId, userId: member.id, type: 'ANNOUNCEMENT',
          title: 'Mise à jour du calendrier : ' + event.title,
          body: 'La Direction a modifié une date du calendrier de l’établissement (' + event.startDate + (event.endDate !== event.startDate ? ' au ' + event.endDate : '') + '). Cette décision locale ne modifie pas le calendrier du MENFP.',
          link: '/academic-calendar', isRead: false,
        })));
      }
      return event;
    });
    return res.json(updated);
  } catch { return res.status(500).json({ error: 'Impossible de modifier cette date.' }); }
});

academicCalendarRouter.delete('/academic-calendar/events/:id', ...manageAccess, async (req: AuthenticatedRequest, res) => {
  const organizationId = req.user?.organizationId;
  if (!organizationId) return res.status(403).json({ error: 'Établissement introuvable.' });
  try {
    const [deleted] = await db.delete(academicCalendarEvents).where(and(eq(academicCalendarEvents.id, req.params.id), eq(academicCalendarEvents.scope, 'SCHOOL'), eq(academicCalendarEvents.organizationId, organizationId))).returning({ id: academicCalendarEvents.id });
    return deleted ? res.json({ deleted: true }) : res.status(404).json({ error: 'Date locale introuvable ou non modifiable.' });
  } catch { return res.status(500).json({ error: 'Impossible de supprimer cette date.' }); }
});
