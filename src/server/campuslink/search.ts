/**
 * CampusLink — recherche, catégories et tendances (calculées uniquement sur des données réelles).
 */
import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { ClRequest, handler, q, requireMember, visiblePostSql, mediaUrl, clampInt, Viewer } from './core.ts';
import { postSelect, serializePost, CATEGORIES } from './posts.ts';
import { communitySelect, serializeCommunity, visibleCommunitySql } from './communities.ts';
import { eventSelect, serializeEvent, visibleEventSql } from './events.ts';

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

async function searchUsers(v: Viewer, term: string, limit: number) {
  const like = `%${escapeLike(term)}%`;
  const rows = await q(sql`
    SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, p.is_verified, p.is_private,
      (SELECT COUNT(*) FROM cl_follows f WHERE f.following_id = p.user_id AND f.status = 'ACCEPTED')::int AS followers,
      (SELECT status FROM cl_follows f WHERE f.follower_id = ${v.id} AND f.following_id = p.user_id) AS my_follow
    FROM cl_profiles p JOIN users u ON u.id = p.user_id
    WHERE u.is_active = TRUE AND p.account_status <> 'SUSPENDED'
      AND (p.is_minor = FALSE OR p.organization_id = ${v.organizationId || '__none__'})
      AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ${v.id}))
      AND (p.handle ILIKE ${like} OR p.display_name ILIKE ${like})
    ORDER BY (LOWER(p.handle) = LOWER(${term})) DESC, p.is_verified DESC, followers DESC LIMIT ${limit}
  `);
  return rows.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified, isPrivate: x.is_private, followers: x.followers, followStatus: x.user_id === v.id ? 'SELF' : x.my_follow || 'NONE' }));
}

async function searchInstitutions(term: string, limit: number) {
  const like = `%${escapeLike(term)}%`;
  const rows = await q(sql`
    SELECT o.id, o.name, isp.logo_media_id, isp.is_verified, isp.description,
      (SELECT COUNT(*) FROM cl_posts p WHERE p.organization_id = o.id AND p.is_official AND p.status = 'AVAILABLE')::int AS official_posts
    FROM organizations o LEFT JOIN cl_institution_spaces isp ON isp.organization_id = o.id
    WHERE o.status = 'ACTIVE' AND COALESCE(isp.status, 'ACTIVE') = 'ACTIVE' AND o.name ILIKE ${like}
    ORDER BY isp.is_verified DESC NULLS LAST, official_posts DESC LIMIT ${limit}
  `);
  return rows.map((x) => ({ id: x.id, name: x.name, logoUrl: mediaUrl(x.logo_media_id), isVerified: Boolean(x.is_verified), description: x.description || '', officialPosts: x.official_posts }));
}

export function searchRouter(): Router {
  const r = Router();

  r.get('/search', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const raw = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const type = String(req.query.type || 'all');
    const category = typeof req.query.category === 'string' && (CATEGORIES as readonly string[]).includes(req.query.category) ? req.query.category : null;
    const language = typeof req.query.language === 'string' && ['fr', 'ht', 'en'].includes(req.query.language) ? req.query.language : null;
    const period = typeof req.query.period === 'string' ? req.query.period : 'any';
    const sort = req.query.sort === 'recent' ? 'recent' : 'relevance';
    const isTag = raw.startsWith('#');
    const term = raw.replace(/^[#@]/, '');
    if (term.length < 1 && !category) return res.json({ query: raw, results: {} });
    const limit = type === 'all' ? 6 : clampInt(req.query.limit, 1, 40, 24);
    const like = `%${escapeLike(term)}%`;
    const periodSql = period === 'week' ? sql`AND p.published_at > NOW() - INTERVAL '7 days'` : period === 'month' ? sql`AND p.published_at > NOW() - INTERVAL '30 days'` : sql``;
    const results: Record<string, any[]> = {};

    if (type === 'all' || type === 'posts') {
      const textMatch = term
        ? isTag
          ? sql`EXISTS (SELECT 1 FROM cl_post_hashtags h WHERE h.post_id = p.id AND h.tag = ${term.toLowerCase()})`
          : sql`(p.title ILIKE ${like} OR p.description ILIKE ${like} OR EXISTS (SELECT 1 FROM cl_post_hashtags h WHERE h.post_id = p.id AND h.tag ILIKE ${like}))`
        : sql`TRUE`;
      const rows = await q(sql`${postSelect(v)} WHERE p.status = 'AVAILABLE' AND p.kind <> 'TEXT' AND ${visiblePostSql(v)} AND ${textMatch}
        ${category ? sql`AND p.category = ${category}` : sql``} ${language ? sql`AND p.language = ${language}` : sql``} ${periodSql}
        ORDER BY ${sort === 'recent' ? sql`p.published_at DESC` : sql`(p.title ILIKE ${like}) DESC, like_count DESC, p.published_at DESC`} LIMIT ${limit}`);
      results.posts = rows.map((x) => serializePost(x, v));
    }
    if (term && !isTag && (type === 'all' || type === 'users')) results.users = await searchUsers(v, term, limit);
    if (term && !isTag && (type === 'all' || type === 'institutions')) results.institutions = await searchInstitutions(term, limit);
    if (term && !isTag && (type === 'all' || type === 'communities' || type === 'clubs')) {
      const kinds = type === 'clubs' ? sql`AND c.kind = 'CLUB'` : type === 'communities' ? sql`AND c.kind = 'COMMUNITY'` : sql``;
      const rows = await q(sql`${communitySelect(v)} WHERE ${visibleCommunitySql(v)} ${kinds} AND (c.name ILIKE ${like} OR c.description ILIKE ${like})
        ${category ? sql`AND c.category = ${category}` : sql``} ORDER BY member_count DESC LIMIT ${limit}`);
      const items = rows.map(serializeCommunity);
      if (type === 'all') { results.communities = items.filter((c) => c.kind === 'COMMUNITY'); results.clubs = items.filter((c) => c.kind === 'CLUB'); }
      else results[type] = items;
    }
    if (term && !isTag && (type === 'all' || type === 'events')) {
      const rows = await q(sql`${eventSelect(v)} WHERE ${visibleEventSql(v)} AND (e.title ILIKE ${like} OR e.description ILIKE ${like})
        ORDER BY (COALESCE(e.ends_at, e.starts_at) >= NOW()) DESC, e.starts_at ASC LIMIT ${limit}`);
      results.events = rows.map((x) => serializeEvent(x, v));
    }
    if (term && (type === 'all' || type === 'hashtags')) {
      const rows = await q(sql`
        SELECT h.tag, COUNT(*)::int AS posts,
          EXISTS (SELECT 1 FROM cl_followed_hashtags fh WHERE fh.user_id = ${v.id} AND fh.tag = h.tag) AS following
        FROM cl_post_hashtags h JOIN cl_posts p ON p.id = h.post_id JOIN cl_profiles ap ON ap.user_id = p.author_id
        WHERE h.tag ILIKE ${`${escapeLike(term.toLowerCase())}%`} AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
        GROUP BY h.tag ORDER BY posts DESC LIMIT ${limit}
      `);
      results.hashtags = rows.map((x) => ({ tag: x.tag, posts: x.posts, following: x.following }));
    }
    res.json({ query: raw, results });
  }));

  // Saisie semi-automatique: uniquement des éléments existants
  r.get('/search/suggest', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const term = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^[#@]/, '').slice(0, 40) : '';
    if (term.length < 2) return res.json({ items: [] });
    const users = await searchUsers(v, term, 4);
    const tags = await q(sql`
      SELECT h.tag, COUNT(*)::int AS n FROM cl_post_hashtags h JOIN cl_posts p ON p.id = h.post_id JOIN cl_profiles ap ON ap.user_id = p.author_id
      WHERE h.tag ILIKE ${`${escapeLike(term.toLowerCase())}%`} AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)} GROUP BY h.tag ORDER BY n DESC LIMIT 4
    `);
    const inst = await searchInstitutions(term, 2);
    res.json({
      items: [
        ...tags.map((t) => ({ type: 'hashtag', label: `#${t.tag}`, value: `#${t.tag}`, count: t.n })),
        ...users.map((u) => ({ type: 'user', label: u.displayName, sub: `@${u.handle}`, value: u.handle, avatarUrl: u.avatarUrl, id: u.id })),
        ...inst.map((i) => ({ type: 'institution', label: i.name, value: i.id, id: i.id })),
      ],
    });
  }));

  // Catégories disponibles: seulement celles qui contiennent des publications visibles
  r.get('/discover/categories', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`
      SELECT p.category, COUNT(*)::int AS n FROM cl_posts p JOIN cl_profiles ap ON ap.user_id = p.author_id
      WHERE p.status = 'AVAILABLE' AND p.kind <> 'TEXT' AND ${visiblePostSql(v)} GROUP BY p.category ORDER BY n DESC
    `);
    res.json({ items: rows.filter((x) => x.n > 0).map((x) => ({ id: x.category, count: x.n })) });
  }));

  // Tendances: hashtags et publications avec une activité réelle sur 7 jours (seuils minimaux)
  r.get('/discover/trends', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const tags = await q(sql`
      SELECT h.tag, COUNT(DISTINCT p.id)::int AS posts, COUNT(DISTINCT p.author_id)::int AS creators,
        (SELECT COUNT(*) FROM cl_likes l JOIN cl_post_hashtags h2 ON h2.post_id = l.post_id WHERE h2.tag = h.tag AND l.created_at > NOW() - INTERVAL '7 days')::int AS likes
      FROM cl_post_hashtags h JOIN cl_posts p ON p.id = h.post_id JOIN cl_profiles ap ON ap.user_id = p.author_id
      WHERE p.status = 'AVAILABLE' AND p.published_at > NOW() - INTERVAL '7 days' AND ${visiblePostSql(v)}
      GROUP BY h.tag HAVING COUNT(DISTINCT p.id) >= 2 AND COUNT(DISTINCT p.author_id) >= 2
      ORDER BY (COUNT(DISTINCT p.id) * 3 + COUNT(DISTINCT p.author_id) * 2) DESC LIMIT 10
    `);
    const posts = await q(sql`${postSelect(v)} WHERE p.status = 'AVAILABLE' AND p.kind <> 'TEXT' AND ${visiblePostSql(v)}
      AND p.published_at > NOW() - INTERVAL '7 days'
      AND (SELECT COUNT(*) FROM cl_watch w WHERE w.post_id = p.id) >= 3
      ORDER BY ((SELECT COUNT(*) FROM cl_likes l WHERE l.post_id = p.id) * 2 + (SELECT COUNT(*) FROM cl_saves s WHERE s.post_id = p.id) * 3
        + (SELECT COALESCE(AVG(w.max_percent), 0) FROM cl_watch w WHERE w.post_id = p.id) / 20) DESC LIMIT 12`);
    const communities = await q(sql`${communitySelect(v)} WHERE ${visibleCommunitySql(v)} AND c.status = 'ACTIVE'
      AND (SELECT COUNT(*) FROM cl_posts p WHERE p.community_id = c.id AND p.status = 'AVAILABLE' AND p.published_at > NOW() - INTERVAL '7 days') > 0
      ORDER BY member_count DESC LIMIT 6`);
    const events = await q(sql`${eventSelect(v)} WHERE ${visibleEventSql(v)} AND e.status = 'SCHEDULED' AND e.starts_at >= NOW() ORDER BY e.starts_at ASC LIMIT 6`);
    res.json({
      hashtags: tags.map((t) => ({ tag: t.tag, posts: t.posts, creators: t.creators, likes: t.likes })),
      posts: posts.map((x) => serializePost(x, v)),
      communities: communities.map(serializeCommunity),
      events: events.map((x) => serializeEvent(x, v)),
    });
  }));

  r.get('/hashtags/:tag', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const tag = String(req.params.tag).toLowerCase().replace(/^#/, '').slice(0, 40);
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = await q(sql`${postSelect(v)} WHERE p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
      AND EXISTS (SELECT 1 FROM cl_post_hashtags h WHERE h.post_id = p.id AND h.tag = ${tag})
      ${cursor ? sql`AND p.published_at < ${cursor}` : sql``} ORDER BY p.published_at DESC LIMIT 24`);
    const following = await q(sql`SELECT 1 FROM cl_followed_hashtags WHERE user_id = ${v.id} AND tag = ${tag}`);
    res.json({ tag, following: following.length > 0, items: rows.map((x) => serializePost(x, v)), nextCursor: rows.length === 24 ? rows[rows.length - 1].published_at : null });
  }));

  return r;
}
