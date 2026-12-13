import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { supportTickets, supportTicketMessages, users } from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth } from './auth.ts';
import { logAudit } from './audit.ts';

export const supportRouter = Router();

function tenantId(req: AuthenticatedRequest, res: Response): string | null {
  if (req.user?.scope !== 'SCHOOL' || !req.user.organizationId) {
    res.status(403).json({ error: 'Cette fonction est réservée aux comptes d’un établissement scolaire.' });
    return null;
  }
  return req.user.organizationId;
}

function cleanText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${label} est obligatoire (maximum ${max} caractères).`);
  }
  return value.trim();
}

const categories = ['GENERAL', 'BILLING', 'ACCESS', 'TECHNICAL', 'DATA', 'SECURITY'] as const;
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

supportRouter.get('/support/tickets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const org = tenantId(req, res); if (!org) return;
  try {
    const conditions = [eq(supportTickets.organizationId, org)];
    if (req.user!.role !== 'DIRECTION') conditions.push(eq(supportTickets.requesterUserId, req.user!.id));
    const rows = await db.select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      category: supportTickets.category,
      priority: supportTickets.priority,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
      resolvedAt: supportTickets.resolvedAt,
      requesterName: users.fullName,
    }).from(supportTickets)
      .innerJoin(users, and(eq(users.id, supportTickets.requesterUserId), eq(users.organizationId, supportTickets.organizationId)))
      .where(and(...conditions))
      .orderBy(desc(supportTickets.updatedAt)).limit(100);
    return res.json(rows);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger les demandes de support.' });
  }
});

supportRouter.post('/support/tickets', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const org = tenantId(req, res); if (!org) return;
  try {
    const subject = cleanText(req.body?.subject, 'Objet', 160);
    const description = cleanText(req.body?.description, 'Description', 6000);
    const category = req.body?.category ?? 'GENERAL';
    const priority = req.body?.priority ?? 'NORMAL';
    if (!categories.includes(category)) return res.status(400).json({ error: 'Catégorie de support invalide.' });
    if (!priorities.includes(priority)) return res.status(400).json({ error: 'Priorité invalide.' });
    const id = 'tkt_' + crypto.randomUUID();
    await db.transaction(async (tx: any) => {
      await tx.insert(supportTickets).values({
        id, organizationId: org, requesterUserId: req.user!.id, subject, description,
        category, priority, status: 'OPEN',
      });
      await tx.insert(supportTicketMessages).values({
        id: 'tmsg_' + crypto.randomUUID(), ticketId: id, organizationId: org,
        authorUserId: req.user!.id, authorScope: 'SCHOOL', body: description,
      });
    });
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'SUPPORT_TICKET_CREATED', entity: 'SUPPORT_TICKET', entityId: id, details: 'Demande de support créée.' });
    return res.status(201).json({ id, subject, category, priority, status: 'OPEN' });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : 'Impossible de créer la demande.' });
  }
});

supportRouter.get('/support/tickets/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const org = tenantId(req, res); if (!org) return;
  try {
    const conditions = [eq(supportTickets.id, req.params.id), eq(supportTickets.organizationId, org)];
    if (req.user!.role !== 'DIRECTION') conditions.push(eq(supportTickets.requesterUserId, req.user!.id));
    const [ticket] = await db.select().from(supportTickets).where(and(...conditions)).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Demande introuvable.' });
    const messages = await db.select({
      id: supportTicketMessages.id,
      body: supportTicketMessages.body,
      authorScope: supportTicketMessages.authorScope,
      createdAt: supportTicketMessages.createdAt,
      authorName: users.fullName,
    }).from(supportTicketMessages)
      .innerJoin(users, and(
        eq(users.id, supportTicketMessages.authorUserId),
        or(
          and(eq(supportTicketMessages.authorScope, 'SCHOOL'), eq(users.organizationId, org)),
          and(eq(supportTicketMessages.authorScope, 'PLATFORM'), isNull(users.organizationId)),
        ),
      ))
      .where(and(eq(supportTicketMessages.ticketId, ticket.id), eq(supportTicketMessages.organizationId, org)))
      .orderBy(supportTicketMessages.createdAt);
    return res.json({ ticket, messages });
  } catch {
    return res.status(500).json({ error: 'Impossible de charger cette demande.' });
  }
});

supportRouter.post('/support/tickets/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const org = tenantId(req, res); if (!org) return;
  try {
    const body = cleanText(req.body?.body, 'Message', 6000);
    const [ticket] = await db.select().from(supportTickets).where(and(
      eq(supportTickets.id, req.params.id), eq(supportTickets.organizationId, org),
    )).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Demande introuvable.' });
    if (req.user!.role !== 'DIRECTION' && ticket.requesterUserId !== req.user!.id) {
      return res.status(403).json({ error: 'Vous ne pouvez pas répondre à cette demande.' });
    }
    if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED') {
      return res.status(409).json({ error: 'Cette demande est clôturée. Ouvrez une nouvelle demande si le problème persiste.' });
    }
    const [message] = await db.insert(supportTicketMessages).values({
      id: 'tmsg_' + crypto.randomUUID(), ticketId: ticket.id, organizationId: org,
      authorUserId: req.user!.id, authorScope: 'SCHOOL', body,
    }).returning();
    await db.update(supportTickets).set({ updatedAt: new Date(), status: ticket.status === 'WAITING_SCHOOL' ? 'IN_PROGRESS' : ticket.status })
      .where(and(eq(supportTickets.id, ticket.id), eq(supportTickets.organizationId, org)));
    await logAudit({ organizationId: org, userId: req.user!.id, action: 'SUPPORT_TICKET_MESSAGE_SENT', entity: 'SUPPORT_TICKET', entityId: ticket.id, details: 'Réponse ajoutée à une demande de support.' });
    return res.status(201).json({ id: message.id, createdAt: message.createdAt });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : 'Impossible d’envoyer le message.' });
  }
});
