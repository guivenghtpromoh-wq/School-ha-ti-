import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { schoolFeatureRecords } from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from './auth.ts';
import { logAudit } from './audit.ts';

export const schoolFeatureRouter = Router();
const directionOnly = [requireAuth, requireRole(['DIRECTION'])] as const;

export const SCHOOL_FEATURES = [
  { key: 'lesson-planning', title: 'Planification pédagogique', description: 'Plans de cours, objectifs, chapitres et calendrier.', group: 'PEDAGOGY' },
  { key: 'assignments', title: 'Devoirs et travaux scolaires', description: 'Suivi des projets, consignes, échéances et travaux.', group: 'PEDAGOGY' },
  { key: 'digital-lab', title: 'Laboratoire numérique', description: 'Ateliers informatiques, scientifiques et techniques.', group: 'PEDAGOGY' },
  { key: 'competitions', title: 'Concours et olympiades', description: 'Compétitions, inscriptions, catégories et résultats.', group: 'PEDAGOGY' },
  { key: 'student-portfolio', title: 'Portfolio académique', description: 'Réalisations, projets, certificats et compétences.', group: 'PEDAGOGY' },
  { key: 'facility-maintenance', title: 'Maintenance des infrastructures', description: 'Signalements, interventions et entretien des locaux.', group: 'OPERATIONS' },
  { key: 'supplies-inventory', title: 'Stocks et fournitures', description: 'Inventaire, mouvements et seuils de réapprovisionnement.', group: 'OPERATIONS' },
  { key: 'school-transport', title: 'Transport scolaire', description: 'Véhicules, chauffeurs, itinéraires et affectations.', group: 'OPERATIONS' },
  { key: 'school-canteen', title: 'Cantine scolaire', description: 'Menus, inscriptions, repas et approvisionnements.', group: 'OPERATIONS' },
  { key: 'school-events', title: 'Événements scolaires', description: 'Réunions, cérémonies, sorties et activités.', group: 'COMMUNITY' },
  { key: 'visitor-register', title: 'Registre des visiteurs', description: 'Visites, motifs, autorisations et heures de passage.', group: 'COMMUNITY' },
  { key: 'student-clubs', title: 'Clubs et activités extrascolaires', description: 'Clubs, responsables, membres et participations.', group: 'COMMUNITY' },
  { key: 'career-guidance', title: 'Orientation professionnelle', description: 'Parcours, projets professionnels et accompagnement.', group: 'COMMUNITY' },
  { key: 'scholarships', title: 'Bourses scolaires', description: 'Programmes, candidatures, critères et décisions.', group: 'COMMUNITY' },
  { key: 'staff-development', title: 'Formation du personnel', description: 'Formations, certifications et compétences acquises.', group: 'PEOPLE' },
] as const;

const featureKeys = new Set<string>(SCHOOL_FEATURES.map((feature) => feature.key));

function getOrganizationId(req: AuthenticatedRequest, res: Response): string | null {
  const id = req.user?.organizationId;
  if (!id || req.user?.scope === 'PLATFORM') {
    res.status(403).json({ error: 'Cette fonction est réservée aux comptes d’un établissement scolaire.' });
    return null;
  }
  return id;
}

function parsePayload(value: unknown): string {
  if (value === undefined || value === null) return '{}';
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Les détails doivent être un objet JSON.');
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > 24000) throw new Error('Les détails dépassent la taille maximale autorisée.');
  return serialized;
}

function requiredString(value: unknown, label: string, max = 180): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} est obligatoire (maximum ${max} caractères).`);
  return value.trim();
}

function dateOrNull(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) throw new Error(`${label} doit respecter le format AAAA-MM-JJ.`);
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) throw new Error(`${label} est invalide.`);
  return value;
}

async function audit(req: AuthenticatedRequest, org: string, action: string, id: string, featureKey: string) {
  await logAudit({ organizationId: org, userId: req.user!.id, action, entity: 'SCHOOL_FEATURE_RECORD', entityId: id, details: `Module ${featureKey}: ${action}` });
}

schoolFeatureRouter.get('/operations/features', ...directionOnly, (_req, res) => res.json(SCHOOL_FEATURES));

schoolFeatureRouter.get('/operations/features/:featureKey/records', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  if (!featureKeys.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const rows = await db.select().from(schoolFeatureRecords)
      .where(and(eq(schoolFeatureRecords.organizationId, org), eq(schoolFeatureRecords.featureKey, featureKey)))
      .orderBy(desc(schoolFeatureRecords.updatedAt)).limit(200);
    return res.json(rows.map((row) => ({ ...row, payload: JSON.parse(row.payloadJson || '{}'), payloadJson: undefined })));
  } catch {
    return res.status(500).json({ error: 'Impossible de charger les éléments de ce module.' });
  }
});

schoolFeatureRouter.post('/operations/features/:featureKey/records', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  if (!featureKeys.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const body = req.body || {};
    const title = requiredString(body.title, 'Titre');
    const description = typeof body.description === 'string' ? body.description.slice(0, 3000) : '';
    const status = ['ACTIVE', 'PENDING', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(body.status) ? body.status : 'ACTIVE';
    const payloadJson = parsePayload(body.payload);
    const startDate = dateOrNull(body.startDate, 'Date de début');
    const endDate = dateOrNull(body.endDate, 'Date de fin');
    if (startDate && endDate && endDate < startDate) throw new Error('La date de fin doit être postérieure à la date de début.');
    const id = 'sfr_' + crypto.randomUUID();
    const [row] = await db.insert(schoolFeatureRecords).values({
      id, organizationId: org, featureKey, title, description, status, payloadJson,
      startDate, endDate, createdByUserId: req.user!.id,
    }).returning();
    await audit(req, org, 'SCHOOL_FEATURE_RECORD_CREATED', id, featureKey);
    return res.status(201).json({ ...row, payload: JSON.parse(row.payloadJson), payloadJson: undefined });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : 'Données invalides.' });
  }
});

schoolFeatureRouter.patch('/operations/features/:featureKey/records/:id', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  if (!featureKeys.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const body = req.body || {};
    const current = await db.select().from(schoolFeatureRecords).where(and(
      eq(schoolFeatureRecords.id, req.params.id), eq(schoolFeatureRecords.organizationId, org),
      eq(schoolFeatureRecords.featureKey, featureKey),
    )).limit(1);
    if (!current[0]) return res.status(404).json({ error: 'Élément introuvable.' });
    const currentRow = current[0];
    const status = body.status === undefined ? currentRow.status :
      (['ACTIVE', 'PENDING', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(body.status) ? body.status : null);
    if (!status) throw new Error('Statut invalide.');
    const startDate = body.startDate === undefined ? currentRow.startDate : dateOrNull(body.startDate, 'Date de début');
    const endDate = body.endDate === undefined ? currentRow.endDate : dateOrNull(body.endDate, 'Date de fin');
    if (startDate && endDate && endDate < startDate) throw new Error('La date de fin doit être postérieure à la date de début.');
    const [row] = await db.update(schoolFeatureRecords).set({
      title: body.title === undefined ? currentRow.title : requiredString(body.title, 'Titre'),
      description: body.description === undefined ? currentRow.description : (typeof body.description === 'string' ? body.description.slice(0, 3000) : ''),
      status,
      payloadJson: body.payload === undefined ? currentRow.payloadJson : parsePayload(body.payload),
      startDate, endDate, updatedAt: new Date(),
    }).where(and(eq(schoolFeatureRecords.id, currentRow.id), eq(schoolFeatureRecords.organizationId, org))).returning();
    await audit(req, org, 'SCHOOL_FEATURE_RECORD_UPDATED', row.id, featureKey);
    return res.json({ ...row, payload: JSON.parse(row.payloadJson), payloadJson: undefined });
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : 'Données invalides.' });
  }
});

schoolFeatureRouter.delete('/operations/features/:featureKey/records/:id', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  if (!featureKeys.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const [row] = await db.update(schoolFeatureRecords).set({ status: 'ARCHIVED', updatedAt: new Date() }).where(and(
      eq(schoolFeatureRecords.id, req.params.id), eq(schoolFeatureRecords.organizationId, org),
      eq(schoolFeatureRecords.featureKey, featureKey),
    )).returning();
    if (!row) return res.status(404).json({ error: 'Élément introuvable.' });
    await audit(req, org, 'SCHOOL_FEATURE_RECORD_ARCHIVED', row.id, featureKey);
    return res.json({ success: true, id: row.id, status: row.status });
  } catch {
    return res.status(500).json({ error: 'Impossible d’archiver cet élément.' });
  }
});
