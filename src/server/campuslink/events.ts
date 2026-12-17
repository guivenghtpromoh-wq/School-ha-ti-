/**
 * CampusLink — événements. Les participants affichés sont uniquement les inscriptions réelles.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql, SQL } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, requireMember, assertCanAct, assertCleanText, notify, mediaUrl, toIso, clAudit, canModerateOrg,
} from './core.ts';

export function visibleEventSql(v: Viewer): SQL {
  const org = v.organizationId || '__none__';
  return sql`(
    e.status <> 'REMOVED'
    AND (op.is_minor = FALSE OR e.organization_id = ${org})
    AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = e.organizer_id AND b.blocked_id = ${v.id}) OR (b.blocker_id = ${v.id} AND b.blocked_id = e.organizer_id))
    AND (
      e.organizer_id = ${v.id}
      OR e.visibility = 'PUBLIC'
      OR (e.visibility = 'INSTITUTION' AND e.organization_id = ${org})
      OR (e.visibility = 'COMMUNITY' AND EXISTS (SELECT 1 FROM cl_community_members cm WHERE cm.community_id = e.community_id AND cm.user_id = ${v.id} AND cm.status = 'ACTIVE'))
    )
  )`;
}

export function eventSelect(v: Viewer): SQL {
  return sql`
    SELECT e.*, op.handle AS organizer_handle, op.display_name AS organizer_name, op.avatar_media_id AS organizer_avatar,
      o.name AS org_name, c.name AS community_name, c.slug AS community_slug,
      (SELECT COUNT(*) FROM cl_event_participants ep WHERE ep.event_id = e.id)::int AS participant_count,
      EXISTS (SELECT 1 FROM cl_event_participants ep WHERE ep.event_id = e.id AND ep.user_id = ${v.id}) AS viewer_going
    FROM cl_events e JOIN cl_profiles op ON op.user_id = e.organizer_id
    LEFT JOIN organizations o ON o.id = e.organization_id
    LEFT JOIN cl_communities c ON c.id = e.community_id
  `;
}

function canManage(v: Viewer, row: any) {
  return row.organizer_id === v.id || (row.is_official && row.organization_id && v.publisherOrgIds.includes(row.organization_id));
}

export function serializeEvent(row: any, v: Viewer) {
  const manage = canManage(v, row);
  const ended = new Date(row.ends_at || row.starts_at).getTime() < Date.now();
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    rules: row.rules,
    eventType: row.event_type,
    coverUrl: mediaUrl(row.cover_media_id),
    startsAt: toIso(row.starts_at),
    endsAt: toIso(row.ends_at),
    mode: row.mode,
    location: row.location,
    // Le lien en ligne n'est communiqué qu'aux participants et organisateurs
    onlineUrl: row.viewer_going || manage ? row.online_url : '',
    visibility: row.visibility,
    isOfficial: row.is_official,
    capacity: row.capacity,
    showParticipants: row.show_participants,
    status: row.status,
    timeline: row.status === 'CANCELLED' ? 'CANCELLED' : ended ? 'PAST' : new Date(row.starts_at).getTime() <= Date.now() ? 'ONGOING' : 'UPCOMING',
    participantCount: row.participant_count ?? 0,
    organizer: { id: row.organizer_id, handle: row.organizer_handle, displayName: row.organizer_name, avatarUrl: mediaUrl(row.organizer_avatar) },
    institution: row.organization_id ? { id: row.organization_id, name: row.org_name } : null,
    community: row.community_id ? { id: row.community_id, name: row.community_name, slug: row.community_slug } : null,
    viewer: { going: Boolean(row.viewer_going), canManage: manage },
  };
}

const eventInput = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(3000).default(''),
  rules: z.string().trim().max(2000).default(''),
  eventType: z.enum(['MEETING', 'CONFERENCE', 'COMPETITION', 'WORKSHOP', 'CULTURE', 'SPORT', 'OTHER']).default('MEETING'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }).nullish(),
  mode: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']).default('IN_PERSON'),
  location: z.string().trim().max(200).default(''),
  onlineUrl: z.string().trim().max(400).default(''),
  visibility: z.enum(['PUBLIC', 'INSTITUTION', 'COMMUNITY']).default('INSTITUTION'),
  communityId: z.string().max(64).nullish(),
  isOfficial: z.boolean().default(false),
  capacity: z.number().int().min(1).max(100000).nullish(),
  showParticipants: z.boolean().default(true),
  coverMediaId: z.string().max(64).nullish(),
});

async function loadEvent(v: Viewer, id: string) {
  const row = await q1(sql`${eventSelect(v)} WHERE e.id = ${id} AND ${visibleEventSql(v)}`);
  if (!row) fail(404, 'Événement introuvable ou non accessible.', 'NOT_FOUND');
  return row;
}

async function validateEvent(v: Viewer, body: z.infer<typeof eventInput>) {
  assertCleanText(`${body.title} ${body.description} ${body.rules} ${body.location}`, v);
  const start = new Date(body.startsAt);
  if (body.endsAt && new Date(body.endsAt) < start) fail(400, 'La fin doit être après le début.', 'BAD_DATES');
  if ((body.mode === 'ONLINE' || body.mode === 'HYBRID') && body.onlineUrl && !/^https:\/\//i.test(body.onlineUrl)) fail(400, 'Le lien en ligne doit commencer par https://', 'BAD_URL');
  if (body.mode !== 'ONLINE' && !body.location) fail(400, 'Indique un lieu.', 'NO_LOCATION');
  if (body.isOfficial && !(v.organizationId && v.publisherOrgIds.includes(v.organizationId))) fail(403, 'Seuls les comptes autorisés de l’établissement publient des événements officiels.', 'NOT_PUBLISHER');
  if (body.visibility === 'PUBLIC' && v.isMinor) fail(403, 'Les comptes mineurs organisent des événements limités à leur établissement ou communauté.', 'MINOR_PUBLIC');
  if (body.visibility === 'INSTITUTION' && !v.organizationId) fail(400, 'Aucun établissement associé.', 'NO_INSTITUTION');
  if (body.visibility === 'COMMUNITY') {
    if (!body.communityId) fail(400, 'Choisis une communauté.', 'NO_COMMUNITY');
    const m = await q1(sql`SELECT role FROM cl_community_members WHERE community_id = ${body.communityId} AND user_id = ${v.id} AND status = 'ACTIVE'`);
    if (!m || !['OWNER', 'ADMIN', 'MODERATOR'].includes(m.role)) fail(403, 'Seuls les responsables de la communauté créent ses événements.', 'FORBIDDEN');
  }
  if (body.coverMediaId) {
    const m = await q1(sql`SELECT id FROM cl_media WHERE id = ${body.coverMediaId} AND owner_id = ${v.id} AND kind = 'IMAGE' AND status <> 'DELETED'`);
    if (!m) fail(400, 'Image invalide.', 'BAD_MEDIA');
    await q(sql`UPDATE cl_media SET purpose = 'COVER', status = 'READY' WHERE id = ${m.id}`);
  }
}

export function eventsRouter(): Router {
  const r = Router();

  r.get('/events', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const scope = String(req.query.scope || 'upcoming');
    let where = sql`TRUE`;
    let order = sql`ORDER BY e.starts_at ASC`;
    if (scope === 'upcoming') where = sql`COALESCE(e.ends_at, e.starts_at) >= NOW() AND e.status = 'SCHEDULED'`;
    else if (scope === 'past') { where = sql`COALESCE(e.ends_at, e.starts_at) < NOW()`; order = sql`ORDER BY e.starts_at DESC`; }
    else if (scope === 'mine') where = sql`(e.organizer_id = ${v.id} OR EXISTS (SELECT 1 FROM cl_event_participants ep WHERE ep.event_id = e.id AND ep.user_id = ${v.id}))`;
    else if (scope === 'institution') where = sql`e.organization_id = ${v.organizationId || '__none__'} AND COALESCE(e.ends_at, e.starts_at) >= NOW()`;
    const communityId = typeof req.query.communityId === 'string' ? req.query.communityId : null;
    const rows = await q(sql`${eventSelect(v)} WHERE ${visibleEventSql(v)} AND ${where} ${communityId ? sql`AND e.community_id = ${communityId}` : sql``} ${order} LIMIT 60`);
    res.json({ items: rows.map((x) => serializeEvent(x, v)) });
  }));

  r.get('/events/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    res.json({ event: serializeEvent(await loadEvent(v, String(req.params.id)), v) });
  }));

  r.post('/events', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'POST');
    const body = eventInput.parse(req.body || {});
    if (new Date(body.startsAt).getTime() < Date.now() - 60_000) fail(400, 'La date de début est déjà passée.', 'PAST_DATE');
    await validateEvent(v, body);
    const id = newId('clev');
    await q(sql`
      INSERT INTO cl_events (id, organizer_id, organization_id, community_id, is_official, title, description, rules, event_type, cover_media_id,
        starts_at, ends_at, mode, location, online_url, visibility, capacity, show_participants)
      VALUES (${id}, ${v.id}, ${v.organizationId}, ${body.visibility === 'COMMUNITY' ? body.communityId : null}, ${body.isOfficial}, ${body.title},
        ${body.description}, ${body.rules}, ${body.eventType}, ${body.coverMediaId || null}, ${body.startsAt}, ${body.endsAt || null},
        ${body.mode}, ${body.location}, ${body.onlineUrl}, ${body.visibility}, ${body.capacity ?? null}, ${body.showParticipants})
    `);
    await clAudit(req, { action: 'EVENT_CREATED', entityType: 'EVENT', entityId: id });
    res.status(201).json({ event: serializeEvent(await loadEvent(v, id), v) });
  }));

  r.patch('/events/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadEvent(v, String(req.params.id));
    if (!canManage(v, row)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    if (row.status !== 'SCHEDULED') fail(400, 'Cet événement ne peut plus être modifié.', 'NOT_EDITABLE');
    const merged = eventInput.parse({
      title: row.title, description: row.description, rules: row.rules, eventType: row.event_type,
      startsAt: toIso(row.starts_at), endsAt: toIso(row.ends_at), mode: row.mode, location: row.location, onlineUrl: row.online_url,
      visibility: row.visibility, communityId: row.community_id, isOfficial: row.is_official, capacity: row.capacity,
      showParticipants: row.show_participants, coverMediaId: row.cover_media_id, ...(req.body || {}),
    });
    await validateEvent(v, merged);
    await q(sql`
      UPDATE cl_events SET title = ${merged.title}, description = ${merged.description}, rules = ${merged.rules}, event_type = ${merged.eventType},
        starts_at = ${merged.startsAt}, ends_at = ${merged.endsAt || null}, mode = ${merged.mode}, location = ${merged.location},
        online_url = ${merged.onlineUrl}, visibility = ${merged.visibility}, capacity = ${merged.capacity ?? null},
        show_participants = ${merged.showParticipants}, cover_media_id = ${merged.coverMediaId || null}, updated_at = NOW()
      WHERE id = ${row.id}
    `);
    const participants = await q(sql`SELECT user_id FROM cl_event_participants WHERE event_id = ${row.id}`);
    for (const p of participants) await notify({ userId: p.user_id, actorId: v.id, type: 'EVENT_UPDATED', entityType: 'EVENT', entityId: row.id });
    res.json({ event: serializeEvent(await loadEvent(v, row.id), v) });
  }));

  r.post('/events/:id/cancel', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await q1(sql`${eventSelect(v)} WHERE e.id = ${req.params.id}`);
    if (!row) fail(404, 'Événement introuvable.', 'NOT_FOUND');
    if (!canManage(v, row) && !canModerateOrg(v, row.organization_id)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    await q(sql`UPDATE cl_events SET status = 'CANCELLED', updated_at = NOW() WHERE id = ${row.id}`);
    const participants = await q(sql`SELECT user_id FROM cl_event_participants WHERE event_id = ${row.id}`);
    for (const p of participants) await notify({ userId: p.user_id, actorId: v.id, type: 'EVENT_CANCELLED', entityType: 'EVENT', entityId: row.id });
    await clAudit(req, { action: 'EVENT_CANCELLED', entityType: 'EVENT', entityId: row.id, reason: String(req.body?.reason || '').slice(0, 500) });
    res.json({ ok: true });
  }));

  r.put('/events/:id/participation', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'REACT');
    const row = await loadEvent(v, String(req.params.id));
    if (row.status !== 'SCHEDULED') fail(400, 'Cet événement n’accepte plus de participants.', 'NOT_OPEN');
    if (new Date(row.ends_at || row.starts_at).getTime() < Date.now()) fail(400, 'Cet événement est terminé.', 'ENDED');
    if (row.viewer_going) return res.json({ going: true, participantCount: row.participant_count });
    if (row.capacity && row.participant_count >= row.capacity) fail(409, 'Plus de places disponibles.', 'FULL');
    await q(sql`INSERT INTO cl_event_participants (event_id, user_id) VALUES (${row.id}, ${v.id}) ON CONFLICT DO NOTHING`);
    const n = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_event_participants WHERE event_id = ${row.id}`);
    res.json({ going: true, participantCount: n?.n || 0 });
  }));

  r.delete('/events/:id/participation', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_event_participants WHERE event_id = ${req.params.id} AND user_id = ${v.id}`);
    const n = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_event_participants WHERE event_id = ${req.params.id}`);
    res.json({ going: false, participantCount: n?.n || 0 });
  }));

  r.get('/events/:id/participants', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadEvent(v, String(req.params.id));
    if (!row.show_participants && !canManage(v, row)) return res.json({ items: [], hidden: true, total: row.participant_count });
    const items = await q(sql`
      SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id FROM cl_event_participants ep JOIN cl_profiles p ON p.user_id = ep.user_id
      WHERE ep.event_id = ${row.id}
        AND (p.is_minor = FALSE OR p.organization_id = ${v.organizationId || '__none__'} OR p.user_id = ${v.id})
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ${v.id}))
      ORDER BY ep.created_at ASC LIMIT 200
    `);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id) })), hidden: false, total: row.participant_count });
  }));

  return r;
}
