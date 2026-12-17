/**
 * CampusLink — flux et recommandations.
 *
 * « Pour toi » : classement calculé côté serveur à partir de signaux réels (temps de visionnage,
 * complétion, passages rapides, J'aime, enregistrements, abonnements, hashtags suivis, intérêts déclarés,
 * langue, fraîcheur), puis rééquilibré pour la diversité. Les contenus déjà vus, masqués,
 * marqués « Pas intéressé » ou de créateurs masqués/bloqués sont exclus ou pénalisés.
 * Chaque élément est accompagné d'une raison lisible par l'utilisateur.
 */
import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { ClRequest, Viewer, handler, q, q1, fail, requireMember, visiblePostSql, toIso, clampInt, inList } from './core.ts';
import { postSelect, serializePost } from './posts.ts';

const PAGE = 8;
const CANDIDATE_POOL = 400;
const FRESH_HALF_LIFE_H = 72;

export type ReasonCode = 'FOLLOWING' | 'CATEGORY' | 'HASHTAG' | 'CREATOR' | 'INSTITUTION' | 'COMMUNITY' | 'LANGUAGE' | 'TRENDING' | 'RECENT' | 'EXPLORE';

interface Signals {
  category: Map<string, number>;
  tag: Map<string, number>;
  creator: Map<string, number>;
  following: Set<string>;
  followedTags: Set<string>;
  interests: Set<string>;
  languages: Set<string>;
  communities: Set<string>;
  resetAt: string | null;
}

function bump(map: Map<string, number>, key: string | null | undefined, w: number) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + w);
}

async function loadSignals(v: Viewer): Promise<Signals> {
  const settings = await q1(sql`SELECT preferred_languages, declared_interests, recommendations_reset_at FROM cl_settings WHERE user_id = ${v.id}`);
  const resetAt = settings?.recommendations_reset_at ? new Date(settings.recommendations_reset_at).toISOString() : null;
  const since = resetAt ? sql`AND x.ts > ${resetAt}` : sql``;
  const parse = (s: any) => { try { return JSON.parse(s || '[]'); } catch { return []; } };

  // Interactions explicites et implicites (pondérées), postérieures à la réinitialisation éventuelle
  const interactions = await q(sql`
    SELECT x.post_id, x.w, p.category, p.author_id, (SELECT string_agg(h.tag, ',') FROM cl_post_hashtags h WHERE h.post_id = p.id) AS tags
    FROM (
      SELECT post_id, 3.0 AS w, created_at AS ts FROM cl_likes WHERE user_id = ${v.id}
      UNION ALL SELECT post_id, 4.0, created_at FROM cl_saves WHERE user_id = ${v.id}
      UNION ALL SELECT post_id, 2.0, created_at FROM cl_shares WHERE user_id = ${v.id}
      UNION ALL SELECT post_id,
        (LEAST(completions, 3) * 1.5 + max_percent / 50.0 - quick_skips * 1.2)::float, last_seen_at
        FROM cl_watch WHERE user_id = ${v.id}
      UNION ALL SELECT post_id, -6.0, created_at FROM cl_feedback WHERE user_id = ${v.id} AND kind = 'NOT_INTERESTED'
    ) x JOIN cl_posts p ON p.id = x.post_id
    WHERE TRUE ${since}
    ORDER BY x.ts DESC LIMIT 600
  `);
  const category = new Map<string, number>();
  const tag = new Map<string, number>();
  const creator = new Map<string, number>();
  for (const row of interactions) {
    const w = Number(row.w) || 0;
    bump(category, row.category, w);
    bump(creator, row.author_id, w);
    for (const t of String(row.tags || '').split(',').filter(Boolean)) bump(tag, t, w * 0.7);
  }
  const follows = await q(sql`SELECT following_id FROM cl_follows WHERE follower_id = ${v.id} AND status = 'ACCEPTED'`);
  const tags = await q(sql`SELECT tag FROM cl_followed_hashtags WHERE user_id = ${v.id}`);
  const comms = await q(sql`SELECT community_id FROM cl_community_members WHERE user_id = ${v.id} AND status = 'ACTIVE'`);
  return {
    category, tag, creator,
    following: new Set(follows.map((f) => f.following_id)),
    followedTags: new Set(tags.map((t) => t.tag)),
    interests: new Set(parse(settings?.declared_interests).map((s: string) => String(s).toUpperCase())),
    languages: new Set(parse(settings?.preferred_languages)),
    communities: new Set(comms.map((c) => c.community_id)),
    resetAt,
  };
}

/** Normalisation douce pour éviter qu'un seul signal domine. */
function soft(x: number, scale: number) {
  return Math.tanh(x / scale);
}

/** Petit bruit déterministe par utilisateur/jour: exploration sans servir le même ordre à tout le monde. */
function jitter(userId: string, postId: string) {
  const day = new Date().toISOString().slice(0, 10);
  let h = 2166136261;
  for (const c of `${userId}|${postId}|${day}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}

interface Scored { row: any; score: number; reason: ReasonCode; reasonDetail?: string }

export function scoreCandidate(row: any, v: Viewer, s: Signals, seen: Map<string, any>, quality: Map<string, any>): Scored {
  const tags: string[] = row.tags ? String(row.tags).split(',') : [];
  const parts: { code: ReasonCode; value: number; detail?: string }[] = [];

  const isFollowing = s.following.has(row.author_id);
  if (isFollowing) parts.push({ code: 'FOLLOWING', value: 1.2 });

  const catAff = soft(s.category.get(row.category) || 0, 12) + (s.interests.has(row.category) ? 0.6 : 0);
  if (catAff > 0) parts.push({ code: 'CATEGORY', value: catAff, detail: row.category });
  else if (catAff < 0) parts.push({ code: 'CATEGORY', value: catAff * 1.5 });

  let bestTag = ''; let tagAff = 0;
  for (const t of tags) {
    const a = soft(s.tag.get(t) || 0, 8) + (s.followedTags.has(t) ? 0.9 : 0);
    if (a > tagAff) { tagAff = a; bestTag = t; }
  }
  if (tagAff > 0) parts.push({ code: 'HASHTAG', value: tagAff, detail: bestTag });

  const creatorAff = soft(s.creator.get(row.author_id) || 0, 10);
  if (creatorAff !== 0) parts.push({ code: 'CREATOR', value: creatorAff * (creatorAff > 0 ? 0.8 : 2) });

  if (row.is_official && row.organization_id && row.organization_id === v.organizationId) parts.push({ code: 'INSTITUTION', value: 0.7 });
  if (row.community_id && s.communities.has(row.community_id)) parts.push({ code: 'COMMUNITY', value: 0.8, detail: row.community_name });
  if (s.languages.size && s.languages.has(row.language)) parts.push({ code: 'LANGUAGE', value: 0.3 });

  // Qualité réelle: complétion moyenne et taux d'engagement observés par l'ensemble des spectateurs
  const qrow = quality.get(row.id);
  if (qrow && qrow.viewers >= 3) {
    const completion = Number(qrow.avg_percent || 0) / 100;
    const engagement = (Number(row.like_count) + 2 * Number(row.save_count) + Number(row.share_count)) / Math.max(1, qrow.viewers);
    const skipRate = Number(qrow.skips || 0) / Math.max(1, qrow.viewers);
    const qual = completion * 0.8 + soft(engagement, 0.5) * 0.6 - skipRate * 0.7;
    if (qual > 0.45) parts.push({ code: 'TRENDING', value: qual });
    else parts.push({ code: 'EXPLORE', value: qual * 0.5 });
  }

  const ageH = (Date.now() - new Date(row.published_at).getTime()) / 3.6e6;
  const fresh = Math.pow(0.5, ageH / FRESH_HALF_LIFE_H);
  parts.push({ code: 'RECENT', value: fresh * 0.6 });

  // Contenu déjà vu: forte pénalité, encore plus s'il a été terminé ou passé rapidement
  const w = seen.get(row.id);
  let seenPenalty = 0;
  if (w) seenPenalty = 1.5 + Math.min(2, Number(w.completions || 0)) * 0.6 + Number(w.quick_skips || 0) * 0.8;

  const score = parts.reduce((acc, p) => acc + p.value, 0) - seenPenalty + jitter(v.id, row.id) * 0.35;
  const positive = parts.filter((p) => p.value > 0 && p.code !== 'RECENT').sort((a, b) => b.value - a.value);
  const top = positive[0];
  const reason: ReasonCode = top ? top.code : ageH < 48 ? 'RECENT' : 'EXPLORE';
  return { row, score, reason, reasonDetail: top?.detail };
}

/** Rééquilibrage pour la diversité: évite les séries d'un même créateur ou d'une même catégorie. */
export function diversify(items: Scored[], size: number): Scored[] {
  const pool = [...items].sort((a, b) => b.score - a.score);
  const out: Scored[] = [];
  const authorCount = new Map<string, number>();
  while (out.length < size && pool.length) {
    let bestIdx = 0; let bestVal = -Infinity;
    for (let i = 0; i < Math.min(pool.length, 40); i++) {
      const c = pool[i];
      let val = c.score;
      const recent = out.slice(-3);
      if (recent.some((x) => x.row.author_id === c.row.author_id)) val -= 1.5;
      if (recent.length >= 2 && recent.every((x) => x.row.category === c.row.category)) val -= 0.8;
      val -= (authorCount.get(c.row.author_id) || 0) * 0.6;
      if (val > bestVal) { bestVal = val; bestIdx = i; }
    }
    const [pick] = pool.splice(bestIdx, 1);
    authorCount.set(pick.row.author_id, (authorCount.get(pick.row.author_id) || 0) + 1);
    out.push(pick);
  }
  return out;
}

function baseFilters(v: Viewer) {
  return sql`
    p.status = 'AVAILABLE' AND p.kind IN ('VIDEO', 'IMAGE') AND ${visiblePostSql(v)}
    AND NOT EXISTS (SELECT 1 FROM cl_hidden_creators hc WHERE hc.user_id = ${v.id} AND hc.creator_id = p.author_id)
    AND NOT EXISTS (SELECT 1 FROM cl_feedback fb WHERE fb.user_id = ${v.id} AND fb.post_id = p.id)
  `;
}

function parseExclude(raw: any): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return list.map((x) => String(x).trim()).filter((x) => /^[a-zA-Z0-9_-]{4,64}$/.test(x)).slice(0, 300);
}

async function forYou(v: Viewer, exclude: string[], size: number) {
  const exclusion = exclude.length ? sql`AND p.id NOT IN ${inList(exclude)}` : sql``;
  let rows = await q(sql`${postSelect(v)} WHERE ${baseFilters(v)} AND p.author_id <> ${v.id}
    AND p.published_at > NOW() - INTERVAL '60 days' ${exclusion}
    ORDER BY p.published_at DESC LIMIT ${CANDIDATE_POOL}`);
  if (rows.length < size) {
    // Catalogue encore petit: on élargit à tout l'historique disponible.
    rows = await q(sql`${postSelect(v)} WHERE ${baseFilters(v)} AND p.author_id <> ${v.id} ${exclusion}
      ORDER BY p.published_at DESC LIMIT ${CANDIDATE_POOL}`);
  }
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const s = await loadSignals(v);
  const seenRows = await q(sql`SELECT post_id, views, completions, quick_skips FROM cl_watch WHERE user_id = ${v.id} AND post_id IN ${inList(ids)}`);
  const seen = new Map(seenRows.map((r) => [r.post_id, r]));
  const qualityRows = await q(sql`
    SELECT post_id, COUNT(*)::int AS viewers, AVG(max_percent)::float AS avg_percent, SUM(CASE WHEN quick_skips > 0 THEN 1 ELSE 0 END)::int AS skips
    FROM cl_watch WHERE post_id IN ${inList(ids)} GROUP BY post_id
  `);
  const quality = new Map(qualityRows.map((r) => [r.post_id, r]));
  const scored = rows.map((row) => scoreCandidate(row, v, s, seen, quality));
  return diversify(scored, size);
}

export function feedRouter(): Router {
  const r = Router();

  r.get('/feed', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const tab = String(req.query.tab || 'foryou');
    const size = clampInt(req.query.limit, 1, 20, PAGE);
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? new Date(req.query.cursor) : null;
    const cursorSql = cursor && !Number.isNaN(cursor.getTime()) ? sql`AND p.published_at < ${cursor.toISOString()}` : sql``;

    if (tab === 'foryou') {
      const exclude = parseExclude(req.query.exclude);
      const picked = await forYou(v, exclude, size);
      return res.json({
        tab,
        items: picked.map((x) => serializePost(x.row, v, { reason: { code: x.reason, detail: x.reasonDetail || null } })),
        hasMore: picked.length === size,
      });
    }

    let where;
    if (tab === 'following') {
      where = sql`EXISTS (SELECT 1 FROM cl_follows f WHERE f.follower_id = ${v.id} AND f.following_id = p.author_id AND f.status = 'ACCEPTED')`;
    } else if (tab === 'institutions') {
      // Publications officielles: celles de mon établissement et des établissements visibles
      where = sql`p.is_official = TRUE`;
    } else if (tab === 'community') {
      where = sql`p.community_id IN (SELECT community_id FROM cl_community_members WHERE user_id = ${v.id} AND status = 'ACTIVE')`;
    } else {
      fail(400, 'Onglet inconnu.', 'BAD_TAB');
    }
    const order = tab === 'institutions'
      ? sql`ORDER BY p.published_at DESC`
      : sql`ORDER BY p.published_at DESC`;
    const rows = await q(sql`${postSelect(v)} WHERE ${baseFilters(v)} AND ${where} ${cursorSql} ${order} LIMIT ${size}`);
    res.json({
      tab,
      items: rows.map((row) => serializePost(row, v, { reason: { code: tab === 'following' ? 'FOLLOWING' : tab === 'institutions' ? 'INSTITUTION' : 'COMMUNITY', detail: tab === 'community' ? row.community_name : null } })),
      nextCursor: rows.length === size ? toIso(rows[rows.length - 1].published_at) : null,
      hasMore: rows.length === size,
    });
  }));

  // Pourquoi cette vidéo m'est-elle proposée ?
  r.get('/posts/:id/why', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await q1(sql`${postSelect(v)} WHERE p.id = ${req.params.id} AND ${visiblePostSql(v)}`);
    if (!row) fail(404, 'Publication introuvable.', 'NOT_FOUND');
    const s = await loadSignals(v);
    const seenRow = await q1(sql`SELECT post_id, views, completions, quick_skips FROM cl_watch WHERE user_id = ${v.id} AND post_id = ${row.id}`);
    const qualityRow = await q1(sql`SELECT post_id, COUNT(*)::int AS viewers, AVG(max_percent)::float AS avg_percent, SUM(CASE WHEN quick_skips > 0 THEN 1 ELSE 0 END)::int AS skips FROM cl_watch WHERE post_id = ${row.id} GROUP BY post_id`);
    const scored = scoreCandidate(row, v, s, new Map(seenRow ? [[row.id, seenRow]] : []), new Map(qualityRow ? [[row.id, qualityRow]] : []));
    const signals: string[] = [];
    if (s.following.has(row.author_id)) signals.push('FOLLOWING');
    if ((s.category.get(row.category) || 0) > 0 || s.interests.has(row.category)) signals.push('CATEGORY');
    if (s.languages.has(row.language)) signals.push('LANGUAGE');
    if (row.is_official && row.organization_id === v.organizationId) signals.push('INSTITUTION');
    res.json({ reason: { code: scored.reason, detail: scored.reasonDetail || null }, signals, category: row.category, resetAt: s.resetAt });
  }));

  return r;
}
