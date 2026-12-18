/**
 * CampusLink — noyau serveur.
 * Identité: l'utilisateur authentifié par School Haïti (requireAuth) est la seule identité.
 * Ce module dérive un contexte social (profil, âge, droits CampusLink explicites) à partir
 * de la session vérifiée côté serveur. Aucune donnée d'identité ne provient du navigateur.
 */
import crypto from 'crypto';
import { Response, NextFunction } from 'express';
import { sql, SQL } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import type { AuthenticatedRequest } from '../auth.ts';
import { sendCampusLinkPush } from './push.ts';

export type Row = Record<string, any>;

/** Exécute une requête SQL paramétrée et renvoie les lignes (PGlite et node-postgres). */
export async function q<T = Row>(query: SQL, tx: any = db): Promise<T[]> {
  const result = await tx.execute(query);
  return (result?.rows ?? result ?? []) as T[];
}

export async function q1<T = Row>(query: SQL, tx: any = db): Promise<T | undefined> {
  const rows = await q<T>(query, tx);
  return rows[0];
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function fail(status: number, message: string, code?: string): never {
  throw new HttpError(status, message, code);
}

/** Enveloppe un gestionnaire asynchrone et normalise les erreurs (sans divulguer les détails internes). */
export function handler(fn: (req: ClRequest, res: Response) => Promise<any>) {
  return async (req: ClRequest, res: Response) => {
    try {
      await fn(req, res);
    } catch (err: any) {
      if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      if (err?.name === 'ZodError') {
        return res.status(400).json({ error: err.issues?.[0]?.message || 'Données invalides.', code: 'VALIDATION' });
      }
      const requestId = crypto.randomUUID();
      console.error(`[CAMPUSLINK_ERROR] [${requestId}] user=${req.user?.id || 'anon'}`, err);
      return res.status(500).json({ error: 'Une erreur interne est survenue. Veuillez réessayer.', code: 'INTERNAL', requestId });
    }
  };
}

// ---------------------------------------------------------------------------
// Contexte social de la requête
// ---------------------------------------------------------------------------

export interface Viewer {
  id: string;
  scope: 'SCHOOL' | 'PLATFORM';
  organizationId: string | null;
  schoolRole: string | null;
  fullName: string;
  isMinor: boolean;
  accountStatus: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED';
  restrictedUntil: string | null;
  isPrivate: boolean;
  /** Droits CampusLink explicitement accordés (jamais déduits d'un rôle scolaire). */
  moderatorScopes: { scope: 'GLOBAL' | 'ORGANIZATION'; organizationId: string }[];
  publisherOrgIds: string[];
  platformPermissions: string[];
}

export interface ClRequest extends AuthenticatedRequest {
  viewer?: Viewer;
}

export const CL_PERMISSIONS = {
  ADMIN: 'campuslink.admin',
  MODERATE: 'campuslink.moderate',
} as const;

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function slugifyHandle(value: string): string {
  const base = stripAccents(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `membre_${base}`.slice(0, 18);
}

export function computeAge(birthDate: string | null | undefined, now = new Date()): number | null {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

/**
 * Détermine si un compte doit être traité comme mineur.
 * Règle prudente: un élève sans date de naissance exploitable est traité comme mineur.
 */
export async function resolveIsMinor(userId: string, schoolRole: string | null, organizationId: string | null): Promise<boolean> {
  if (schoolRole !== 'ELEVE') return false;
  const student = await q1<{ birth_date: string }>(sql`
    SELECT birth_date FROM students WHERE user_id = ${userId} AND organization_id = ${organizationId} LIMIT 1
  `);
  const age = computeAge(student?.birth_date);
  return age === null || age < 18;
}

async function generateUniqueHandle(fullName: string): Promise<string> {
  const base = slugifyHandle(fullName);
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = attempt === 0 ? base : `${base}_${crypto.randomInt(100, 99999)}`;
    const taken = await q1(sql`SELECT 1 FROM cl_profiles WHERE LOWER(handle) = LOWER(${candidate}) LIMIT 1`);
    if (!taken) return candidate;
  }
  return `${base}_${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Crée à la volée le profil social d'un utilisateur School Haïti (aucune inscription séparée).
 * Les valeurs de contrôle (établissement, statut mineur) sont resynchronisées depuis School Haïti.
 */
export async function ensureSocialProfile(user: { id: string; fullName: string; organizationId: string | null; role: string | null }) {
  const isMinor = await resolveIsMinor(user.id, user.role, user.organizationId);
  const existing = await q1(sql`SELECT user_id, is_minor, organization_id FROM cl_profiles WHERE user_id = ${user.id}`);
  if (!existing) {
    const handle = await generateUniqueHandle(user.fullName);
    await q(sql`
      INSERT INTO cl_profiles (user_id, handle, display_name, organization_id, is_minor, is_private, show_institution, show_role)
      VALUES (${user.id}, ${handle}, ${user.fullName.slice(0, 60)}, ${user.organizationId}, ${isMinor}, ${isMinor}, ${!isMinor}, FALSE)
      ON CONFLICT (user_id) DO NOTHING
    `);
    // Paramètres adaptés à l'âge: un mineur ne reçoit des messages que de relations mutuelles.
    await q(sql`
      INSERT INTO cl_settings (user_id, who_can_message, allow_message_requests, who_can_mention, who_can_comment)
      VALUES (${user.id}, ${isMinor ? 'MUTUAL' : 'FOLLOWERS'}, ${!isMinor}, 'FOLLOWERS', ${isMinor ? 'FOLLOWERS' : 'EVERYONE'})
      ON CONFLICT (user_id) DO NOTHING
    `);
  } else if (existing.is_minor !== isMinor || existing.organization_id !== user.organizationId) {
    await q(sql`
      UPDATE cl_profiles SET is_minor = ${isMinor}, organization_id = ${user.organizationId},
        is_private = CASE WHEN ${isMinor} THEN TRUE ELSE is_private END, updated_at = NOW()
      WHERE user_id = ${user.id}
    `);
  }
  await q(sql`INSERT INTO cl_settings (user_id) VALUES (${user.id}) ON CONFLICT (user_id) DO NOTHING`);
}

/** Middleware: construit req.viewer à partir de la session School Haïti vérifiée par requireAuth. */
export async function loadViewer(req: ClRequest, res: Response, next: NextFunction) {
  try {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Session School Haïti requise.', code: 'AUTH_REQUIRED' });
    if (u.scope === 'PLATFORM') {
      const perms = await q<{ permission: string }>(sql`
        SELECT pp.permission FROM platform_permissions pp
        JOIN platform_identities pi ON pi.id = pp.platform_identity_id
        WHERE pi.user_id = ${u.id} AND pi.status = 'ACTIVE' AND pp.permission LIKE 'campuslink.%'
      `);
      req.viewer = {
        id: u.id, scope: 'PLATFORM', organizationId: null, schoolRole: null, fullName: u.fullName,
        isMinor: false, accountStatus: 'ACTIVE', restrictedUntil: null, isPrivate: true,
        moderatorScopes: [], publisherOrgIds: [], platformPermissions: perms.map((p) => p.permission),
      };
      return next();
    }
    await ensureSocialProfile({ id: u.id, fullName: u.fullName, organizationId: u.organizationId, role: u.role });
    const profile = await q1(sql`SELECT is_minor, account_status, restricted_until, is_private FROM cl_profiles WHERE user_id = ${u.id}`);
    const mods = await q<{ scope: 'GLOBAL' | 'ORGANIZATION'; organization_id: string }>(sql`
      SELECT scope, organization_id FROM cl_moderators WHERE user_id = ${u.id}
    `);
    const pubs = await q<{ organization_id: string }>(sql`
      SELECT organization_id FROM cl_institution_publishers WHERE user_id = ${u.id} AND organization_id = ${u.organizationId}
    `);
    let status = (profile?.account_status || 'ACTIVE') as Viewer['accountStatus'];
    if (status === 'RESTRICTED' && profile?.restricted_until && new Date(profile.restricted_until).getTime() < Date.now()) {
      await q(sql`UPDATE cl_profiles SET account_status = 'ACTIVE', restricted_until = NULL WHERE user_id = ${u.id}`);
      status = 'ACTIVE';
    }
    req.viewer = {
      id: u.id,
      scope: 'SCHOOL',
      organizationId: u.organizationId,
      schoolRole: u.role,
      fullName: u.fullName,
      isMinor: Boolean(profile?.is_minor),
      accountStatus: status,
      restrictedUntil: profile?.restricted_until ? new Date(profile.restricted_until).toISOString() : null,
      isPrivate: Boolean(profile?.is_private),
      moderatorScopes: mods.map((m) => ({ scope: m.scope, organizationId: m.organization_id })),
      publisherOrgIds: pubs.map((p) => p.organization_id),
      platformPermissions: [],
    };
    next();
  } catch (err) {
    console.error('[CAMPUSLINK] loadViewer error', err);
    res.status(500).json({ error: 'Impossible de charger le contexte CampusLink.', code: 'INTERNAL' });
  }
}

/** Les fonctions sociales (publier, suivre, écrire) sont réservées aux membres d'un établissement. */
export function requireMember(req: ClRequest, res: Response, next: NextFunction) {
  if (req.viewer?.scope !== 'SCHOOL' || !req.viewer.organizationId) {
    return res.status(403).json({ error: 'Fonction réservée aux membres d’un établissement School Haïti.', code: 'MEMBER_ONLY' });
  }
  next();
}

export function assertCanAct(v: Viewer, action: 'POST' | 'COMMENT' | 'MESSAGE' | 'FOLLOW' | 'REACT') {
  if (v.accountStatus === 'SUSPENDED') fail(403, 'Votre compte CampusLink est suspendu. Vous pouvez consulter la décision et faire un recours dans les paramètres.', 'ACCOUNT_SUSPENDED');
  if (v.accountStatus === 'RESTRICTED' && action !== 'REACT' && action !== 'FOLLOW') {
    fail(403, 'Votre compte CampusLink est temporairement restreint.', 'ACCOUNT_RESTRICTED');
  }
}

export function isPlatformAdmin(v: Viewer): boolean {
  return v.scope === 'PLATFORM' && v.platformPermissions.includes(CL_PERMISSIONS.ADMIN);
}

/** Vrai si le spectateur peut modérer un contenu rattaché à cet établissement. */
export function canModerateOrg(v: Viewer, organizationId: string | null | undefined): boolean {
  if (v.scope === 'PLATFORM') {
    return v.platformPermissions.includes(CL_PERMISSIONS.ADMIN) || v.platformPermissions.includes(CL_PERMISSIONS.MODERATE);
  }
  return v.moderatorScopes.some((m) => m.scope === 'GLOBAL' || (m.scope === 'ORGANIZATION' && organizationId && m.organizationId === organizationId));
}

export function isAnyModerator(v: Viewer): boolean {
  return v.scope === 'PLATFORM'
    ? v.platformPermissions.includes(CL_PERMISSIONS.ADMIN) || v.platformPermissions.includes(CL_PERMISSIONS.MODERATE)
    : v.moderatorScopes.length > 0;
}

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  const row = await q1(sql`
    SELECT 1 FROM cl_blocks WHERE (blocker_id = ${a} AND blocked_id = ${b}) OR (blocker_id = ${b} AND blocked_id = ${a}) LIMIT 1
  `);
  return Boolean(row);
}

export async function followStatus(follower: string, following: string): Promise<'NONE' | 'PENDING' | 'ACCEPTED' | 'REJECTED'> {
  const row = await q1<{ status: string }>(sql`SELECT status FROM cl_follows WHERE follower_id = ${follower} AND following_id = ${following}`);
  return (row?.status as any) || 'NONE';
}

export interface TargetUser {
  id: string;
  organization_id: string | null;
  is_minor: boolean;
  is_private: boolean;
  account_status: string;
  is_active: boolean;
}

export async function loadTargetUser(userId: string): Promise<TargetUser | undefined> {
  return q1<TargetUser>(sql`
    SELECT p.user_id AS id, p.organization_id, p.is_minor, p.is_private, p.account_status, u.is_active
    FROM cl_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ${userId}
  `);
}

/**
 * Protection des mineurs: un compte mineur n'est visible et joignable que par les membres
 * de son propre établissement. Les blocages s'appliquent dans les deux sens.
 */
export async function canSeeUser(v: Viewer, target: TargetUser | undefined): Promise<boolean> {
  if (!target || !target.is_active) return false;
  if (target.id === v.id) return true;
  if (v.scope === 'PLATFORM') return isPlatformAdmin(v);
  if (target.account_status === 'SUSPENDED') return false;
  if (target.is_minor && target.organization_id !== v.organizationId) return false;
  if (await isBlockedEitherWay(v.id, target.id)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Visibilité des publications (source unique de vérité, utilisée par tous les flux)
// ---------------------------------------------------------------------------

/**
 * Fragment SQL: la publication `p` (avec profil auteur `ap`) est-elle visible par le spectateur ?
 * Utilisé dans les flux, la recherche, les profils, les liens directs et l'accès aux médias.
 */
export function visiblePostSql(v: Viewer): SQL {
  const uid = v.id;
  const org = v.organizationId || '__none__';
  const followed = sql`EXISTS (SELECT 1 FROM cl_follows f WHERE f.follower_id = ${uid} AND f.following_id = p.author_id AND f.status = 'ACCEPTED')`;
  const communityAccess = sql`EXISTS (
    SELECT 1 FROM cl_communities c WHERE c.id = p.community_id AND c.status <> 'ARCHIVED' AND (
      (c.visibility = 'PUBLIC')
      OR (c.visibility = 'INSTITUTION' AND c.organization_id = ${org})
      OR EXISTS (SELECT 1 FROM cl_community_members cm WHERE cm.community_id = c.id AND cm.user_id = ${uid} AND cm.status = 'ACTIVE')
    )
  )`;
  return sql`(
    p.author_id = ${uid}
    OR (
      p.status = 'AVAILABLE'
      AND ap.account_status <> 'SUSPENDED'
      AND (ap.is_minor = FALSE OR p.organization_id = ${org})
      AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = p.author_id AND b.blocked_id = ${uid}) OR (b.blocker_id = ${uid} AND b.blocked_id = p.author_id))
      AND (
        (p.visibility = 'PUBLIC' AND (p.is_official OR ap.is_private = FALSE OR ${followed}))
        OR (p.visibility = 'INSTITUTION' AND p.organization_id = ${org} AND (p.is_official OR ap.is_private = FALSE OR ${followed}))
        OR (p.visibility = 'FOLLOWERS' AND ${followed})
        OR (p.visibility = 'COMMUNITY' AND p.community_id IS NOT NULL AND ${communityAccess})
      )
    )
  )`;
}

export async function canViewPost(v: Viewer, postId: string): Promise<boolean> {
  if (v.scope === 'PLATFORM') return false; // l'administration passe par les écrans dédiés et journalisés
  const row = await q1(sql`
    SELECT 1 FROM cl_posts p JOIN cl_profiles ap ON ap.user_id = p.author_id
    WHERE p.id = ${postId} AND ${visiblePostSql(v)} LIMIT 1
  `);
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// Filtrage de texte (contenus interdits et protection des informations personnelles)
// ---------------------------------------------------------------------------

const BLOCKED_TERMS = [
  // Liste volontairement courte et configurable; les cas ambigus passent par le signalement.
  'pedophile', 'pédophile', 'nude', 'nudes', 'porn', 'porno', 'sexting',
  'je vais te tuer', 'm ap touye w', 'map touye w', 'kill yourself', 'suicide-toi',
  'masisi sal', 'nèg sal',
];

const PHONE_RE = /(\+?509[\s.-]?)?\b\d{4}[\s.-]?\d{4}\b/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export interface FilterResult { ok: boolean; reason?: string; code?: string }

export function filterText(text: string, opts: { authorIsMinor?: boolean } = {}): FilterResult {
  const normalized = stripAccents(text.toLowerCase());
  for (const term of BLOCKED_TERMS) {
    if (normalized.includes(stripAccents(term))) {
      return { ok: false, reason: 'Ce texte contient un contenu interdit par les règles de CampusLink.', code: 'BLOCKED_CONTENT' };
    }
  }
  if (opts.authorIsMinor && (PHONE_RE.test(text) || EMAIL_RE.test(text))) {
    return { ok: false, reason: 'Pour ta sécurité, ne partage pas de numéro de téléphone ou d’adresse e-mail publiquement.', code: 'PERSONAL_INFO' };
  }
  return { ok: true };
}

export function assertCleanText(text: string, v: Viewer) {
  const r = filterText(text, { authorIsMinor: v.isMinor });
  if (!r.ok) fail(422, r.reason!, r.code);
}

export function extractHashtags(text: string): string[] {
  const tags = new Set<string>();
  const re = /#([\p{L}\p{N}_]{2,40})/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) tags.add(stripAccents(m[1]).toLowerCase());
  return Array.from(tags).slice(0, 15);
}

export function extractMentions(text: string): string[] {
  const handles = new Set<string>();
  const re = /@([a-zA-Z0-9_]{3,30})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) handles.add(m[1].toLowerCase());
  return Array.from(handles).slice(0, 10);
}

// ---------------------------------------------------------------------------
// Notifications (respectent préférences, blocages et âge)
// ---------------------------------------------------------------------------

const NOTIF_PREF: Record<string, string> = {
  LIKE: 'notif_likes', COMMENT: 'notif_comments', REPLY: 'notif_comments', MENTION: 'notif_comments', COMMENT_LIKE: 'notif_likes',
  FOLLOW: 'notif_follows', FOLLOW_REQUEST: 'notif_follows', FOLLOW_ACCEPTED: 'notif_follows', SHARE: 'notif_likes',
  MESSAGE: 'notif_messages', MESSAGE_REQUEST: 'notif_messages',
  COMMUNITY_INVITE: 'notif_communities', COMMUNITY_REQUEST: 'notif_communities', COMMUNITY_ACCEPTED: 'notif_communities',
  EVENT_PUBLISHED: 'notif_events', EVENT_UPDATED: 'notif_events', EVENT_CANCELLED: 'notif_events',
};

const NOTIF_CATEGORY: Record<string, string> = {
  LIKE: 'INTERACTIONS', COMMENT: 'INTERACTIONS', REPLY: 'INTERACTIONS', MENTION: 'INTERACTIONS', COMMENT_LIKE: 'INTERACTIONS', SHARE: 'INTERACTIONS',
  FOLLOW: 'FOLLOWS', FOLLOW_REQUEST: 'FOLLOWS', FOLLOW_ACCEPTED: 'FOLLOWS',
  MESSAGE: 'MESSAGES', MESSAGE_REQUEST: 'MESSAGES',
  COMMUNITY_INVITE: 'COMMUNITIES', COMMUNITY_REQUEST: 'COMMUNITIES', COMMUNITY_ACCEPTED: 'COMMUNITIES',
  EVENT_PUBLISHED: 'EVENTS', EVENT_UPDATED: 'EVENTS', EVENT_CANCELLED: 'EVENTS',
  INSTITUTION_POST: 'INSTITUTIONS',
  MODERATION_DECISION: 'SECURITY', SANCTION: 'SECURITY', APPEAL_DECISION: 'SECURITY', SECURITY_ALERT: 'SECURITY',
};

export async function notify(params: {
  userId: string;
  actorId?: string | null;
  type: string;
  entityType?: string;
  entityId?: string;
  data?: Record<string, any>;
}) {
  try {
    if (params.actorId && params.actorId === params.userId) return;
    if (params.actorId && (await isBlockedEitherWay(params.userId, params.actorId))) return;
    const prefCol = NOTIF_PREF[params.type];
    if (prefCol) {
      const s = await q1<Row>(sql`SELECT * FROM cl_settings WHERE user_id = ${params.userId}`);
      if (s && s[prefCol] === false) return;
    }
    // Évite les doublons (ex: J'aime retiré puis remis) dans un intervalle court.
    if (params.type === 'LIKE' || params.type === 'COMMENT_LIKE' || params.type === 'FOLLOW') {
      const dup = await q1(sql`
        SELECT 1 FROM cl_notifications WHERE user_id = ${params.userId} AND actor_id = ${params.actorId || null}
          AND type = ${params.type} AND entity_id = ${params.entityId || ''} AND created_at > NOW() - INTERVAL '1 day' LIMIT 1
      `);
      if (dup) return;
    }
    await q(sql`
      INSERT INTO cl_notifications (id, user_id, actor_id, type, category, entity_type, entity_id, data)
      VALUES (${newId('cln')}, ${params.userId}, ${params.actorId || null}, ${params.type}, ${NOTIF_CATEGORY[params.type] || 'OTHER'},
              ${params.entityType || ''}, ${params.entityId || ''}, ${JSON.stringify(params.data || {})})
    `)
    void sendCampusLinkPush(params.userId, params.type);;
  } catch (err) {
    console.warn('[CAMPUSLINK] notify failed', err);
  }
}

// ---------------------------------------------------------------------------
// Journal d'audit CampusLink
// ---------------------------------------------------------------------------

export async function clAudit(req: ClRequest, params: {
  action: string; entityType: string; entityId: string; reason?: string; result?: 'SUCCESS' | 'DENIED' | 'FAILED'; details?: string;
}, tx: any = db) {
  const actor = req.viewer?.id || req.user?.id;
  if (!actor) return;
  try {
    await q(sql`
      INSERT INTO cl_audit_logs (id, actor_id, actor_scope, action, entity_type, entity_id, reason, result, details, ip, user_agent)
      VALUES (${newId('clau')}, ${actor}, ${req.viewer?.scope || 'SCHOOL'}, ${params.action}, ${params.entityType}, ${params.entityId},
              ${(params.reason || '').slice(0, 1000)}, ${params.result || 'SUCCESS'}, ${(params.details || '').slice(0, 2000)},
              ${String(req.ip || '').slice(0, 45)}, ${String(req.headers['user-agent'] || '').slice(0, 255)})
    `, tx);
  } catch (err) {
    if (tx !== db) throw err;
    console.error('[CAMPUSLINK] audit write failed', err);
  }
}

export function mediaUrl(id: string | null | undefined): string | null {
  return id ? `/api/campuslink/media/${id}` : null;
}

export function toIso(d: any): string | null {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function clampInt(value: any, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function inList(values: string[]): SQL {
  if (values.length === 0) return sql`(NULL)`;
  return sql`(${sql.join(values.map((v) => sql`${v}`), sql`, `)})`;
}
