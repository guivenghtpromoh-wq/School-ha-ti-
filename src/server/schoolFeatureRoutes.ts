import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { schoolFeatureRecords, students } from '../db/schema.ts';
import { type AuthenticatedRequest, requireAuth, requireRole } from './auth.ts';
import { logAudit } from './audit.ts';

export const schoolFeatureRouter = Router();
const directionOnly = [requireAuth, requireRole(['DIRECTION'])] as const;

type FeatureField = {
  name: string;
  label: string;
  type?: 'text' | 'date' | 'number' | 'textarea' | 'select';
  required?: boolean;
  options?: readonly { value: string; label: string }[];
  min?: number;
  max?: number;
};

export const SCHOOL_FEATURES = [
  { key: 'lesson-planning', title: 'Planification pédagogique', description: 'Préparation structurée des leçons, objectifs, ressources et durées par classe.', group: 'PEDAGOGY', fields: [
    { name: 'className', label: 'Classe concernée' }, { name: 'subject', label: 'Matière' }, { name: 'teacherName', label: 'Enseignant responsable' }, { name: 'unitTitle', label: 'Chapitre ou unité' }, { name: 'learningObjectives', label: 'Objectifs pédagogiques', type: 'textarea' }, { name: 'lessonContent', label: 'Contenu et déroulement', type: 'textarea' }, { name: 'teachingMethod', label: 'Méthode pédagogique' }, { name: 'materials', label: 'Ressources nécessaires', type: 'textarea', required: false }, { name: 'plannedDate', label: 'Date prévue', type: 'date' }, { name: 'durationMinutes', label: 'Durée en minutes', type: 'number', min: 1, max: 600 },
  ] },
  { key: 'assignments', title: 'Devoirs et travaux scolaires', description: 'Ouvrez l’espace dédié pour publier les devoirs par classe, matière et enseignant.', group: 'PEDAGOGY', existingTab: 'ASSIGNMENTS' },
  { key: 'digital-lab', title: 'Laboratoire numérique', description: 'Équipements, salles, ateliers et responsables.', group: 'PEDAGOGY', fields: [
    { name: 'labName', label: 'Nom du laboratoire' }, { name: 'location', label: 'Salle ou emplacement' }, { name: 'supervisor', label: 'Responsable' }, { name: 'equipment', label: 'Équipements disponibles', type: 'textarea' }, { name: 'capacity', label: 'Capacité', type: 'number', min: 1, max: 1000 }, { name: 'availability', label: 'Disponibilité', type: 'select', options: [{ value: 'AVAILABLE', label: 'Disponible' }, { value: 'LIMITED', label: 'Disponibilité limitée' }, { value: 'UNAVAILABLE', label: 'Indisponible' }] },
  ] },
  { key: 'competitions', title: 'Concours et olympiades', description: 'Événements, catégories, inscriptions et échéances.', group: 'PEDAGOGY', fields: [
    { name: 'competitionName', label: 'Nom du concours' }, { name: 'category', label: 'Matière ou catégorie' }, { name: 'level', label: 'Niveau concerné' }, { name: 'eventDate', label: 'Date du concours', type: 'date' }, { name: 'registrationDeadline', label: 'Date limite d’inscription', type: 'date' }, { name: 'organizer', label: 'Organisateur' }, { name: 'location', label: 'Lieu', required: false },
  ] },
  { key: 'student-portfolio', title: 'Portfolio académique', description: 'Projets, réalisations, compétences et pièces justificatives.', group: 'PEDAGOGY', fields: [
    { name: 'studentMatricule', label: 'Matricule de l’élève' }, { name: 'projectTitle', label: 'Titre de la réalisation' }, { name: 'category', label: 'Catégorie' }, { name: 'summary', label: 'Description de la réalisation', type: 'textarea' }, { name: 'achievementDate', label: 'Date de réalisation', type: 'date' }, { name: 'evidenceUrl', label: 'Lien vers une pièce justificative', required: false },
  ] },
  { key: 'facility-maintenance', title: 'Maintenance des infrastructures', description: 'Utilisez le module Opérations pour les demandes et interventions.', group: 'OPERATIONS', existingTab: 'OPERATIONS' },
  { key: 'supplies-inventory', title: 'Stocks et fournitures', description: 'Utilisez le module Opérations pour les stocks et mouvements.', group: 'OPERATIONS', existingTab: 'OPERATIONS' },
  { key: 'school-transport', title: 'Transport scolaire', description: 'Utilisez le module Opérations pour les véhicules et itinéraires.', group: 'OPERATIONS', existingTab: 'OPERATIONS' },
  { key: 'school-canteen', title: 'Cantine scolaire', description: 'Utilisez le module Opérations pour les menus et abonnements.', group: 'OPERATIONS', existingTab: 'OPERATIONS' },
  { key: 'school-events', title: 'Événements scolaires', description: 'Calendrier des réunions, cérémonies, sorties et activités.', group: 'COMMUNITY', fields: [
    { name: 'eventType', label: 'Type d’événement', type: 'select', options: [{ value: 'MEETING', label: 'Réunion' }, { value: 'CEREMONY', label: 'Cérémonie' }, { value: 'TRIP', label: 'Sortie scolaire' }, { value: 'SPORT', label: 'Activité sportive' }, { value: 'CULTURAL', label: 'Activité culturelle' }, { value: 'OTHER', label: 'Autre' }] }, { name: 'location', label: 'Lieu' }, { name: 'responsible', label: 'Responsable' }, { name: 'audience', label: 'Public concerné' }, { name: 'startTime', label: 'Date et heure de début', type: 'text' }, { name: 'endTime', label: 'Date et heure de fin', type: 'text', required: false },
  ] },
  { key: 'visitor-register', title: 'Registre des visiteurs', description: 'Registre des entrées et sorties avec données de contact limitées.', group: 'COMMUNITY', fields: [
    { name: 'visitorName', label: 'Nom du visiteur' }, { name: 'organization', label: 'Organisation', required: false }, { name: 'phone', label: 'Téléphone', required: false }, { name: 'purpose', label: 'Motif de la visite' }, { name: 'hostName', label: 'Personne visitée' }, { name: 'checkIn', label: 'Heure d’arrivée' }, { name: 'checkOut', label: 'Heure de départ', required: false },
  ] },
  { key: 'student-clubs', title: 'Clubs et activités extrascolaires', description: 'Clubs, encadrants, horaires et capacités.', group: 'COMMUNITY', fields: [
    { name: 'clubName', label: 'Nom du club' }, { name: 'supervisor', label: 'Encadrant' }, { name: 'activity', label: 'Activité principale' }, { name: 'meetingSchedule', label: 'Jour et horaire des rencontres' }, { name: 'location', label: 'Lieu' }, { name: 'capacity', label: 'Nombre maximal de membres', type: 'number', min: 1, max: 1000 },
  ] },
  { key: 'career-guidance', title: 'Orientation professionnelle', description: 'Entretiens, domaines d’intérêt et actions de suivi.', group: 'COMMUNITY', fields: [
    { name: 'studentMatricule', label: 'Matricule de l’élève' }, { name: 'careerField', label: 'Domaine professionnel envisagé' }, { name: 'counselor', label: 'Conseiller ou responsable' }, { name: 'sessionDate', label: 'Date de l’entretien', type: 'date' }, { name: 'studentInterests', label: 'Intérêts et objectifs', type: 'textarea' }, { name: 'nextStep', label: 'Prochaine étape', type: 'textarea' },
  ] },
  { key: 'scholarships', title: 'Bourses scolaires', description: 'Programmes, critères, candidatures et décisions.', group: 'COMMUNITY', fields: [
    { name: 'programName', label: 'Nom du programme' }, { name: 'sponsor', label: 'Organisme partenaire' }, { name: 'eligibility', label: 'Critères d’admissibilité', type: 'textarea' }, { name: 'applicationDeadline', label: 'Date limite', type: 'date' }, { name: 'applicationContact', label: 'Contact pour candidature', required: false }, { name: 'status', label: 'État du programme', type: 'select', options: [{ value: 'OPEN', label: 'Candidatures ouvertes' }, { value: 'CLOSED', label: 'Candidatures fermées' }, { value: 'REVIEW', label: 'Évaluation en cours' }] },
  ] },
  { key: 'staff-development', title: 'Formation du personnel', description: 'Formations, certifications, calendrier et suivi des participants.', group: 'PEOPLE', fields: [
    { name: 'trainingTitle', label: 'Intitulé de la formation' }, { name: 'provider', label: 'Organisme formateur' }, { name: 'targetRoles', label: 'Fonctions concernées' }, { name: 'startDate', label: 'Date de début', type: 'date' }, { name: 'endDate', label: 'Date de fin', type: 'date' }, { name: 'participants', label: 'Participants (matricules)', type: 'textarea' }, { name: 'outcome', label: 'Compétence ou résultat attendu', type: 'textarea' },
  ] },
] as const;

// The Director's former 15 complementary modules are reduced to this
// explicitly approved set. Enforce the same allowlist in every API operation.
const DIRECTION_FEATURE_KEYS = new Set([
  'lesson-planning',
  'digital-lab',
  'competitions',
  'student-portfolio',
  'facility-maintenance',
  'school-events',
]);
const DIRECTION_SCHOOL_FEATURES = SCHOOL_FEATURES.filter((feature) => DIRECTION_FEATURE_KEYS.has(feature.key));
const featureByKey = new Map<string, (typeof SCHOOL_FEATURES)[number]>(
  DIRECTION_SCHOOL_FEATURES.map((feature) => [feature.key, feature] as const),
);

function getOrganizationId(req: AuthenticatedRequest, res: Response): string | null {
  const id = req.user?.organizationId;
  if (!id || req.user?.scope === 'PLATFORM') {
    res.status(403).json({ error: 'Cette fonction est réservée aux comptes d’un établissement scolaire.' });
    return null;
  }
  return id;
}

function parsePayload(value: unknown, featureKey: string): string {
  const feature = featureByKey.get(featureKey);
  if (!feature || !('fields' in feature) || !feature.fields) {
    throw new Error('Ce module utilise déjà un espace de gestion existant.');
  }
  if (value === undefined || value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Les informations propres à ce module sont obligatoires.');
  }
  const input = value as Record<string, unknown>;
  const allowedFields = new Set((feature.fields as readonly FeatureField[]).map((field) => field.name));
  const unexpected = Object.keys(input).filter((key) => !allowedFields.has(key));
  if (unexpected.length) throw new Error('Des champs non reconnus ont été transmis à ce module.');
  const output: Record<string, string | number> = {};
  for (const field of feature.fields as readonly FeatureField[]) {
    const raw = input[field.name];
    if (raw === undefined || raw === null || raw === '') {
      if (field.required !== false) throw new Error(`${field.label} est obligatoire.`);
      continue;
    }
    if (field.type === 'number') {
      const numberValue = typeof raw === 'number' ? raw : Number(raw);
      const minimum = field.min ?? 0;
      const maximum = field.max ?? 1000000;
      if (!Number.isFinite(numberValue) || numberValue < minimum || numberValue > maximum) {
        throw new Error(`${field.label} doit être compris entre ${minimum} et ${maximum}.`);
      }
      output[field.name] = numberValue;
      continue;
    }
    if (typeof raw !== 'string' || raw.trim().length > 2000) throw new Error(`${field.label} est invalide ou trop long.`);
    const normalized = raw.trim();
    if (field.type === 'date') {
      const date = new Date(`${normalized}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalized) {
        throw new Error(`${field.label} doit être une date valide.`);
      }
    }
    if (field.type === 'select' && !field.options?.some((option) => option.value === normalized)) {
      throw new Error(`Valeur invalide pour ${field.label}.`);
    }
    output[field.name] = normalized;
  }
  const serialized = JSON.stringify(output);
  if (Buffer.byteLength(serialized, 'utf8') > 24000) throw new Error('Les détails dépassent la taille maximale autorisée.');
  return serialized;
}

async function validateFeaturePayloadReferences(organizationId: string, payloadJson: string): Promise<void> {
  const payload = JSON.parse(payloadJson) as Record<string, unknown>;
  const matricules = ['studentMatricule'].filter((key) => typeof payload[key] === 'string').map((key) => String(payload[key]).trim());
  for (const matricule of matricules) {
    const [student] = await db.select({ id: students.id }).from(students).where(and(
      eq(students.organizationId, organizationId),
      eq(students.matricule, matricule.toUpperCase()),
    )).limit(1);
    if (!student) throw new Error('Le matricule indiqué ne correspond à aucun élève de cet établissement.');
  }
  if (typeof payload.assignedDate === 'string' && typeof payload.dueDate === 'string' && payload.dueDate < payload.assignedDate) {
    throw new Error('La date limite du devoir doit être égale ou postérieure à la date de publication.');
  }
}

function requiredString(value: unknown, label: string, max = 180): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${label} est obligatoire (maximum ${max} caractères).`);
  return value.trim();
}

function dateOrNull(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} doit respecter le format AAAA-MM-JJ.`);
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) throw new Error(`${label} est invalide.`);
  return value;
}

async function audit(req: AuthenticatedRequest, org: string, action: string, id: string, featureKey: string) {
  await logAudit({ organizationId: org, userId: req.user!.id, action, entity: 'SCHOOL_FEATURE_RECORD', entityId: id, details: `Module ${featureKey}: ${action}` });
}

schoolFeatureRouter.get('/operations/features', ...directionOnly, (_req, res) => res.json(DIRECTION_SCHOOL_FEATURES));

schoolFeatureRouter.get('/operations/features/:featureKey/records', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  const feature = featureByKey.get(featureKey);
  if (!feature) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  if ('existingTab' in feature) return res.json([]);
  try {
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
    const conditions = [eq(schoolFeatureRecords.organizationId, org), eq(schoolFeatureRecords.featureKey, featureKey)];
    if (req.query.includeArchived !== 'true') conditions.push(ne(schoolFeatureRecords.status, 'ARCHIVED'));
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
    if (search) conditions.push(sql`lower(${schoolFeatureRecords.title}) LIKE ${'%' + search.toLowerCase() + '%'}`);
    const rows = await db.select().from(schoolFeatureRecords)
      .where(and(...conditions))
      .orderBy(desc(schoolFeatureRecords.updatedAt)).limit(limit).offset(offset);
    return res.json(rows.map((row) => ({ ...row, payload: JSON.parse(row.payloadJson || '{}'), payloadJson: undefined })));
  } catch {
    return res.status(500).json({ error: 'Impossible de charger les éléments de ce module.' });
  }
});

schoolFeatureRouter.post('/operations/features/:featureKey/records', ...directionOnly, async (req: AuthenticatedRequest, res) => {
  const org = getOrganizationId(req, res); if (!org) return;
  const featureKey = req.params.featureKey;
  if (!featureByKey.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const body = req.body || {};
    const title = requiredString(body.title, 'Titre');
    if (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > 3000)) throw new Error('La description dépasse 3 000 caractères.');
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const allowedStatuses = ['ACTIVE', 'PENDING', 'COMPLETED', 'CANCELLED', 'ARCHIVED'];
    const status = body.status === undefined ? 'ACTIVE' : body.status;
    if (typeof status !== 'string' || !allowedStatuses.includes(status)) throw new Error('Statut invalide.');
    const payloadJson = parsePayload(body.payload, featureKey);
    await validateFeaturePayloadReferences(org, payloadJson);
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
  if (!featureByKey.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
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
    const payloadJson = body.payload === undefined ? currentRow.payloadJson : parsePayload(body.payload, featureKey);
    const [row] = await db.update(schoolFeatureRecords).set({
      title: body.title === undefined ? currentRow.title : requiredString(body.title, 'Titre'),
      description: body.description === undefined ? currentRow.description : (typeof body.description === 'string' && body.description.length <= 3000 ? body.description.trim() : (() => { throw new Error('La description dépasse 3 000 caractères ou est invalide.'); })()),
      status, payloadJson, startDate, endDate, updatedAt: new Date(),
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
  if (!featureByKey.has(featureKey)) return res.status(404).json({ error: 'Module scolaire inconnu.' });
  try {
    const [current] = await db.select({ id: schoolFeatureRecords.id, status: schoolFeatureRecords.status })
      .from(schoolFeatureRecords)
      .where(and(
        eq(schoolFeatureRecords.id, req.params.id),
        eq(schoolFeatureRecords.organizationId, org),
        eq(schoolFeatureRecords.featureKey, featureKey),
      )).limit(1);
    if (!current) return res.status(404).json({ error: 'Élément introuvable.' });
    if (current.status === 'ARCHIVED') return res.json({ success: true, id: current.id, status: 'ARCHIVED' });
    const [archived] = await db.update(schoolFeatureRecords)
      .set({ status: 'ARCHIVED', updatedAt: new Date() })
      .where(and(
        eq(schoolFeatureRecords.id, current.id),
        eq(schoolFeatureRecords.organizationId, org),
        eq(schoolFeatureRecords.featureKey, featureKey),
      )).returning({ id: schoolFeatureRecords.id, status: schoolFeatureRecords.status });
    if (!archived) return res.status(404).json({ error: 'Élément introuvable.' });
    await audit(req, org, 'SCHOOL_FEATURE_RECORD_ARCHIVED', archived.id, featureKey);
    return res.json({ success: true, ...archived });
  } catch {
    return res.status(500).json({ error: 'Impossible d’archiver cet élément.' });
  }
});
