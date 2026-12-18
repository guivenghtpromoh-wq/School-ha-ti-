/**
 * CampusLink — publications, brouillons, interactions (J'aime, favoris, partages, visionnage).
 * Toutes les règles (visibilité, mineurs, communautés privées, publications officielles)
 * sont appliquées côté serveur. Une publication n'est annoncée comme disponible qu'après
 * enregistrement effectif et validation du média.
 */
import { Router } from 'express';
import { processUploadedVideo } from './media.ts';
import { z } from 'zod';
import { sql, SQL } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, requireMember, assertCanAct, visiblePostSql,
  assertCleanText, extractHashtags, extractMentions, notify, mediaUrl, toIso, clampInt, canSeeUser, loadTargetUser,
  followStatus, isBlockedEitherWay,
} from './core.ts';
import { MAX_VIDEO_DURATION_MS } from './media.ts';

export const CATEGORIES = ['EDUCATION', 'SCIENCES', 'TECHNOLOGY', 'CULTURE', 'SPORT', 'ART', 'MUSIC', 'SCHOOL_LIFE', 'OTHER'] as const;
export const LANGUAGES = ['fr', 'ht', 'en'] as const;
const VISIBILITIES = ['PUBLIC', 'INSTITUTION', 'FOLLOWERS', 'COMMUNITY', 'PRIVATE'] as const;

/** Colonnes communes à toutes les listes de publications (compteurs calculés sur les données réelles). */
export function postSelect(v: Viewer): SQL {
  return sql`
    SELECT p.*, ap.handle, ap.display_name, ap.avatar_media_id, ap.is_verified, ap.show_institution, ap.is_minor AS author_minor,
      o.name AS org_name, isp.is_verified AS org_verified,
      c.name AS community_name, c.slug AS community_slug, c.kind AS community_kind,
      m.mime AS media_mime, m.width AS media_width, m.height AS media_height, m.status AS media_status, m.thumbnail_ref AS media_thumbnail_ref,
      ev.title AS event_title,
      (SELECT COUNT(*) FROM cl_likes l WHERE l.post_id = p.id)::int AS like_count,
      (SELECT COUNT(*) FROM cl_comments cc WHERE cc.post_id = p.id AND cc.status = 'VISIBLE')::int AS comment_count,
      (SELECT COUNT(*) FROM cl_saves s WHERE s.post_id = p.id)::int AS save_count,
      (SELECT COUNT(*) FROM cl_shares sh WHERE sh.post_id = p.id)::int AS share_count,
      (SELECT COALESCE(SUM(w.views), 0) FROM cl_watch w WHERE w.post_id = p.id)::int AS view_count,
      EXISTS (SELECT 1 FROM cl_likes l WHERE l.post_id = p.id AND l.user_id = ${v.id}) AS viewer_liked,
      EXISTS (SELECT 1 FROM cl_saves s WHERE s.post_id = p.id AND s.user_id = ${v.id}) AS viewer_saved,
      (SELECT f.status FROM cl_follows f WHERE f.follower_id = ${v.id} AND f.following_id = p.author_id) AS viewer_follow,
      (SELECT string_agg(h.tag, ',' ORDER BY h.tag) FROM cl_post_hashtags h WHERE h.post_id = p.id) AS tags
    FROM cl_posts p
    JOIN cl_profiles ap ON ap.user_id = p.author_id
    LEFT JOIN organizations o ON o.id = p.organization_id
    LEFT JOIN cl_institution_spaces isp ON isp.organization_id = p.organization_id
    LEFT JOIN cl_communities c ON c.id = p.community_id
    LEFT JOIN cl_media m ON m.id = p.media_id
    LEFT JOIN cl_events ev ON ev.id = p.event_id
  `;
}

export function serializePost(row: any, v: Viewer, extra: Record<string, any> = {}) {
  const isOwner = row.author_id === v.id;
  const showInstitution = row.is_official || row.show_institution;
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    visibility: row.visibility,
    title: row.title,
    description: row.description,
    language: row.language,
    category: row.category,
    hashtags: row.tags ? String(row.tags).split(',') : [],
    isOfficial: Boolean(row.is_official),
    durationMs: row.duration_ms,
    allowComments: row.allow_comments,
    allowShares: row.allow_shares,
    createdAt: toIso(row.created_at),
    publishedAt: toIso(row.published_at),
    failureReason: isOwner ? row.failure_reason || '' : undefined,
    editSpec: isOwner && row.status === 'DRAFT' ? safeJson(row.edit_spec, {}) : undefined,
    author: {
      id: row.author_id,
      handle: row.handle,
      displayName: row.display_name,
      avatarUrl: mediaUrl(row.avatar_media_id),
      isVerified: Boolean(row.is_verified),
    },
    institution: showInstitution && row.organization_id
      ? { id: row.organization_id, name: row.org_name, isVerified: Boolean(row.org_verified) }
      : null,
    community: row.community_id ? { id: row.community_id, name: row.community_name, slug: row.community_slug, kind: row.community_kind } : null,
    event: row.event_id ? { id: row.event_id, title: row.event_title } : null,
    media: row.media_id ? { url: mediaUrl(row.media_id), thumbnailUrl: row.media_thumbnail_ref ? `/api/campuslink/media/${row.media_id}/thumbnail` : null, mime: row.media_mime, width: row.media_width, height: row.media_height } : null,
    cover: row.cover_media_id ? { url: mediaUrl(row.cover_media_id) } : null,
    captions: row.captions_media_id ? { url: mediaUrl(row.captions_media_id) } : null,
    counts: {
      likes: row.like_count ?? 0,
      comments: row.comment_count ?? 0,
      saves: row.save_count ?? 0,
      shares: row.share_count ?? 0,
      views: row.view_count ?? 0,
    },
    viewer: {
      liked: Boolean(row.viewer_liked),
      saved: Boolean(row.viewer_saved),
      followStatus: isOwner ? 'SELF' : row.viewer_follow || 'NONE',
      isOwner,
    },
    ...extra,
  };
}

function safeJson(value: string, fallback: any) {
  try { return JSON.parse(value || ''); } catch { return fallback; }
}

export async function loadVisiblePost(v: Viewer, postId: string) {
  const row = await q1(sql`${postSelect(v)} WHERE p.id = ${postId} AND ${visiblePostSql(v)}`);
  return row;
}

const postInput = z.object({
  kind: z.enum(['VIDEO', 'IMAGE', 'TEXT']),
  mediaId: z.string().max(64).nullish(),
  coverMediaId: z.string().max(64).nullish(),
  captionsMediaId: z.string().max(64).nullish(),
  title: z.string().max(140).default(''),
  description: z.string().max(2200).default(''),
  language: z.enum(LANGUAGES).default('fr'),
  category: z.enum(CATEGORIES).default('OTHER'),
  visibility: z.enum(VISIBILITIES).default('FOLLOWERS'),
  communityId: z.string().max(64).nullish(),
  eventId: z.string().max(64).nullish(),
  isOfficial: z.boolean().default(false),
  allowComments: z.boolean().default(true),
  allowShares: z.boolean().default(true),
  durationMs: z.number().int().min(0).max(MAX_VIDEO_DURATION_MS + 1500).nullish(),
  editSpec: z.record(z.string(), z.any()).default({}),
  publish: z.boolean().default(false),
});

type PostInput = z.infer<typeof postInput>;

async function assertOwnMedia(v: Viewer, mediaId: string | null | undefined, kinds: string[], label: string) {
  if (!mediaId) return null;
  const m = await q1(sql`SELECT id, kind, status, duration_ms FROM cl_media WHERE id = ${mediaId} AND owner_id = ${v.id} AND status <> 'DELETED'`);
  if (!m || !kinds.includes(m.kind)) fail(400, `${label} invalide ou introuvable.`, 'BAD_MEDIA');
  if (m.status === 'REJECTED') fail(422, `${label} a été refusé par les contrôles de sécurité.`, 'MEDIA_REJECTED');
  return m;
}

/** Valide et normalise les règles de publication (visibilité, mineurs, communauté, officiel). */
async function resolvePublicationRules(v: Viewer, input: PostInput, forPublish: boolean) {
  let visibility = input.visibility;
  let communityId = input.communityId || null;
  let community: any = null;

  if (communityId) {
    community = await q1(sql`
      SELECT c.*, cm.role AS my_role, cm.status AS my_status FROM cl_communities c
      LEFT JOIN cl_community_members cm ON cm.community_id = c.id AND cm.user_id = ${v.id}
      WHERE c.id = ${communityId}
    `);
    if (!community || community.status !== 'ACTIVE') fail(404, 'Communauté introuvable ou inactive.', 'COMMUNITY_NOT_FOUND');
    if (community.my_status !== 'ACTIVE') fail(403, 'Seuls les membres de cette communauté peuvent y publier.', 'NOT_MEMBER');
    // Une publication de communauté reste dans la communauté: jamais publique par erreur.
    visibility = 'COMMUNITY';
  } else if (visibility === 'COMMUNITY') {
    fail(400, 'Choisis une communauté pour cette visibilité.', 'COMMUNITY_REQUIRED');
  }

  if (v.isMinor && visibility === 'PUBLIC') {
    fail(403, 'Les comptes élèves mineurs ne peuvent pas publier en mode public. Choisis Établissement, Abonnés, Communauté ou Privé.', 'MINOR_PUBLIC_FORBIDDEN');
  }

  if (input.isOfficial) {
    if (!v.organizationId || !v.publisherOrgIds.includes(v.organizationId)) {
      fail(403, 'Tu n’as pas l’autorisation de publier au nom de ton établissement.', 'NOT_PUBLISHER');
    }
  }

  let eventId = input.eventId || null;
  if (eventId) {
    const ev = await q1(sql`SELECT id, organization_id, visibility, community_id, status FROM cl_events WHERE id = ${eventId}`);
    if (!ev || ev.status === 'REMOVED') fail(404, 'Événement introuvable.', 'EVENT_NOT_FOUND');
    if (ev.visibility === 'INSTITUTION' && ev.organization_id !== v.organizationId) fail(403, 'Événement non accessible.', 'EVENT_FORBIDDEN');
  }

  if (input.kind === 'TEXT') {
    if (!communityId) fail(400, 'Les discussions texte se publient dans une communauté.', 'TEXT_NEEDS_COMMUNITY');
    if (forPublish && !input.title.trim()) fail(400, 'Ajoute un titre à la discussion.', 'TITLE_REQUIRED');
  }
  return { visibility, communityId, eventId };
}

async function syncHashtagsAndMentions(v: Viewer, postId: string, text: string, notifyMentions: boolean) {
  const tags = extractHashtags(text);
  await q(sql`DELETE FROM cl_post_hashtags WHERE post_id = ${postId}`);
  for (const tag of tags) {
    await q(sql`INSERT INTO cl_post_hashtags (post_id, tag) VALUES (${postId}, ${tag}) ON CONFLICT DO NOTHING`);
  }
  await q(sql`DELETE FROM cl_mentions WHERE post_id = ${postId} AND comment_id IS NULL`);
  const handles = extractMentions(text);
  const mentioned: string[] = [];
  for (const h of handles) {
    const target = await q1(sql`
      SELECT p.user_id, s.who_can_mention FROM cl_profiles p JOIN cl_settings s ON s.user_id = p.user_id WHERE LOWER(p.handle) = ${h}
    `);
    if (!target || target.user_id === v.id) continue;
    if (!(await canSeeUser(v, await loadTargetUser(target.user_id)))) continue;
    if (target.who_can_mention === 'NOBODY') continue;
    if (target.who_can_mention === 'FOLLOWERS' && (await followStatus(v.id, target.user_id)) !== 'ACCEPTED') continue;
    await q(sql`INSERT INTO cl_mentions (id, post_id, mentioned_user_id, author_id) VALUES (${newId('clmt')}, ${postId}, ${target.user_id}, ${v.id})`);
    mentioned.push(target.user_id);
  }
  if (notifyMentions) {
    for (const uid of mentioned) await notify({ userId: uid, actorId: v.id, type: 'MENTION', entityType: 'POST', entityId: postId });
  }
}

/**
 * Traitement de publication: contrôle du média principal (signature déjà vérifiée au
 * téléversement), cohérence de la durée, puis mise à disposition. En cas d'échec, l'état
 * FAILED ou REJECTED est enregistré et renvoyé tel quel au client.
 */
async function processAndPublish(v: Viewer, postId: string): Promise<{ status: string; reason?: string }> {
  await q(sql`UPDATE cl_posts SET status = 'PROCESSING', updated_at = NOW() WHERE id = ${postId}`);
  const post = await q1(sql`SELECT * FROM cl_posts WHERE id = ${postId}`);
  try {
    if (post.kind !== 'TEXT') {
      const media = await q1(sql`SELECT * FROM cl_media WHERE id = ${post.media_id}`);
      if (!media || media.status === 'DELETED') {
        await q(sql`UPDATE cl_posts SET status = 'FAILED', failure_reason = 'Média introuvable.' WHERE id = ${postId}`);
        return { status: 'FAILED', reason: 'Média introuvable.' };
      }
      if (media.status === 'REJECTED') {
        await q(sql`UPDATE cl_posts SET status = 'REJECTED', failure_reason = 'Média refusé par les contrôles de sécurité.' WHERE id = ${postId}`);
        return { status: 'REJECTED', reason: 'Média refusé par les contrôles de sécurité.' };
      }
      if (post.kind === 'VIDEO') {
        const measured = await processUploadedVideo(media.id, media.organization_id || v.organizationId || '');
        if (!measured.durationMs || measured.durationMs > MAX_VIDEO_DURATION_MS) {
          await q(sql`UPDATE cl_posts SET status = 'REJECTED', failure_reason = 'Durée supérieure à trois minutes ou non vérifiable.' WHERE id = ${postId}`);
          return { status: 'REJECTED', reason: 'Durée supérieure à trois minutes ou non vérifiable.' };
        }
        await q(sql`UPDATE cl_posts SET duration_ms = ${measured.durationMs} WHERE id = ${postId}`);
      } else {
        await q(sql`UPDATE cl_media SET status = 'READY', purpose = 'POST' WHERE id = ${media.id} AND organization_id = ${v.organizationId}`);
      }
      for (const extra of [post.cover_media_id, post.captions_media_id].filter(Boolean)) {
        await q(sql`UPDATE cl_media SET status = 'READY' WHERE id = ${extra} AND owner_id = ${v.id} AND organization_id = ${v.organizationId}`);
      }
    }
    await q(sql`UPDATE cl_posts SET status = 'AVAILABLE', failure_reason = '', published_at = NOW(), updated_at = NOW() WHERE id = ${postId}`);
    return { status: 'AVAILABLE' };
  } catch (err) {
    console.error('[CAMPUSLINK] processing failed', err);
    await q(sql`UPDATE cl_posts SET status = 'FAILED', failure_reason = 'Erreur de traitement.' WHERE id = ${postId}`);
    return { status: 'FAILED', reason: 'Erreur de traitement.' };
  }
}

export function postsRouter(): Router {
  const r = Router();

  // Créer une publication (brouillon ou publication immédiate)
  r.post('/posts', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'POST');
    const input = postInput.parse(req.body || {});
    const text = `${input.title}\n${input.description}`;
    if (text.trim()) assertCleanText(text, v);

    const mainKinds = input.kind === 'VIDEO' ? ['VIDEO'] : input.kind === 'IMAGE' ? ['IMAGE'] : [];
    const main = input.kind === 'TEXT' ? null : await assertOwnMedia(v, input.mediaId, mainKinds, 'Le média');
    if (input.kind !== 'TEXT' && !main && input.publish) fail(400, 'Ajoute une vidéo ou une image avant de publier.', 'MEDIA_REQUIRED');
    await assertOwnMedia(v, input.coverMediaId, ['IMAGE'], 'La couverture');
    await assertOwnMedia(v, input.captionsMediaId, ['CAPTIONS'], 'Le fichier de sous-titres');
    const rules = await resolvePublicationRules(v, input, input.publish);

    const recent = await q1<{ n: number }>(sql`
      SELECT COUNT(*)::int AS n FROM cl_posts WHERE author_id = ${v.id} AND created_at > NOW() - INTERVAL '1 hour'
    `);
    if ((recent?.n || 0) >= 30) fail(429, 'Limite de publications atteinte pour le moment. Réessaie plus tard.', 'RATE_LIMIT');

    const id = newId('clp');
    await q(sql`
      INSERT INTO cl_posts (id, author_id, organization_id, kind, status, visibility, community_id, event_id, is_official, title, description,
        language, category, media_id, cover_media_id, captions_media_id, duration_ms, allow_comments, allow_shares, edit_spec)
      VALUES (${id}, ${v.id}, ${v.organizationId}, ${input.kind}, 'DRAFT', ${rules.visibility}, ${rules.communityId}, ${rules.eventId},
        ${input.isOfficial}, ${input.title.trim()}, ${input.description.trim()}, ${input.language}, ${input.category},
        ${input.mediaId || null}, ${input.coverMediaId || null}, ${input.captionsMediaId || null}, ${input.durationMs ?? main?.duration_ms ?? null},
        ${input.allowComments}, ${input.allowShares}, ${JSON.stringify(input.editSpec).slice(0, 20000)})
    `);
    await syncHashtagsAndMentions(v, id, text, false);
    let outcome: { status: string; reason?: string } = { status: 'DRAFT' };
    if (input.publish) {
      outcome = await processAndPublish(v, id);
      if (outcome.status === 'AVAILABLE') await syncHashtagsAndMentions(v, id, text, true);
    }
    const row = await q1(sql`${postSelect(v)} WHERE p.id = ${id}`);
    res.status(201).json({ post: serializePost(row, v), outcome });
  }));

  // Modifier une publication (brouillon: tout; publiée: texte et paramètres d'interaction)
  r.patch('/posts/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'POST');
    const post = await q1(sql`SELECT * FROM cl_posts WHERE id = ${req.params.id} AND author_id = ${v.id} AND status <> 'REMOVED'`);
    if (!post) fail(404, 'Publication introuvable.', 'NOT_FOUND');
    const merged = postInput.parse({
      kind: post.kind,
      mediaId: post.media_id, coverMediaId: post.cover_media_id, captionsMediaId: post.captions_media_id,
      title: post.title, description: post.description, language: post.language, category: post.category,
      visibility: post.visibility, communityId: post.community_id, eventId: post.event_id, isOfficial: post.is_official,
      allowComments: post.allow_comments, allowShares: post.allow_shares, durationMs: post.duration_ms,
      editSpec: safeJson(post.edit_spec, {}),
      ...(req.body || {}),
      publish: Boolean(req.body?.publish),
    });
    const isDraft = post.status === 'DRAFT' || post.status === 'FAILED';
    if (!isDraft) {
      // Une publication en ligne ne change pas de média ni de communauté.
      merged.kind = post.kind; merged.mediaId = post.media_id; merged.communityId = post.community_id;
    }
    const text = `${merged.title}\n${merged.description}`;
    if (text.trim()) assertCleanText(text, v);
    if (isDraft) {
      await assertOwnMedia(v, merged.mediaId, merged.kind === 'VIDEO' ? ['VIDEO'] : ['IMAGE'], 'Le média');
      await assertOwnMedia(v, merged.coverMediaId, ['IMAGE'], 'La couverture');
      await assertOwnMedia(v, merged.captionsMediaId, ['CAPTIONS'], 'Le fichier de sous-titres');
    }
    const rules = await resolvePublicationRules(v, merged, merged.publish);
    await q(sql`
      UPDATE cl_posts SET title = ${merged.title.trim()}, description = ${merged.description.trim()}, language = ${merged.language},
        category = ${merged.category}, visibility = ${rules.visibility}, event_id = ${rules.eventId}, is_official = ${merged.isOfficial},
        allow_comments = ${merged.allowComments}, allow_shares = ${merged.allowShares},
        media_id = ${merged.mediaId || null}, cover_media_id = ${merged.coverMediaId || null}, captions_media_id = ${merged.captionsMediaId || null},
        duration_ms = ${merged.durationMs ?? null}, community_id = ${rules.communityId},
        edit_spec = ${JSON.stringify(merged.editSpec).slice(0, 20000)}, updated_at = NOW()
      WHERE id = ${post.id}
    `);
    await syncHashtagsAndMentions(v, post.id, text, !isDraft);
    let outcome: { status: string; reason?: string } = { status: isDraft ? post.status : post.status };
    if (isDraft && merged.publish) {
      if (post.kind !== 'TEXT' && !merged.mediaId) fail(400, 'Ajoute une vidéo ou une image avant de publier.', 'MEDIA_REQUIRED');
      outcome = await processAndPublish(v, post.id);
      if (outcome.status === 'AVAILABLE') await syncHashtagsAndMentions(v, post.id, text, true);
    }
    const row = await q1(sql`${postSelect(v)} WHERE p.id = ${post.id}`);
    res.json({ post: serializePost(row, v), outcome });
  }));

  r.delete('/posts/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const post = await q1(sql`SELECT id, status FROM cl_posts WHERE id = ${req.params.id} AND author_id = ${v.id}`);
    if (!post) fail(404, 'Publication introuvable.', 'NOT_FOUND');
    if (post.status === 'DRAFT' || post.status === 'FAILED') {
      await q(sql`DELETE FROM cl_posts WHERE id = ${post.id}`);
    } else {
      await q(sql`UPDATE cl_posts SET status = 'REMOVED', updated_at = NOW() WHERE id = ${post.id}`);
    }
    res.json({ ok: true });
  }));

  // Lecture d'une publication (lien direct): applique strictement la visibilité
  r.get('/posts/:id', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    if (v.scope !== 'SCHOOL') fail(404, 'Publication introuvable.', 'NOT_FOUND');
    const row = await loadVisiblePost(v, String(req.params.id));
    if (!row) fail(404, 'Cette publication n’existe pas ou tu n’as pas l’autorisation de la voir.', 'NOT_FOUND');
    res.json({ post: serializePost(row, v) });
  }));

  r.get('/drafts', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`${postSelect(v)} WHERE p.author_id = ${v.id} AND p.status IN ('DRAFT', 'FAILED') ORDER BY p.updated_at DESC LIMIT 50`);
    res.json({ items: rows.map((row) => serializePost(row, v)) });
  }));

  // --- Interactions idempotentes (clé primaire composite: aucune double action en base) ---
  async function requireVisible(v: Viewer, id: string) {
    const row = await q1(sql`SELECT p.id, p.author_id, p.allow_shares FROM cl_posts p JOIN cl_profiles ap ON ap.user_id = p.author_id WHERE p.id = ${id} AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}`);
    if (!row) fail(404, 'Publication introuvable ou non autorisée.', 'NOT_FOUND');
    return row;
  }

  async function counts(postId: string) {
    return q1(sql`
      SELECT (SELECT COUNT(*) FROM cl_likes WHERE post_id = ${postId})::int AS likes,
             (SELECT COUNT(*) FROM cl_saves WHERE post_id = ${postId})::int AS saves,
             (SELECT COUNT(*) FROM cl_shares WHERE post_id = ${postId})::int AS shares
    `);
  }

  r.put('/posts/:id/like', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'REACT');
    const post = await requireVisible(v, String(req.params.id));
    const inserted = await q(sql`INSERT INTO cl_likes (post_id, user_id) VALUES (${post.id}, ${v.id}) ON CONFLICT DO NOTHING RETURNING post_id`);
    if (inserted.length) await notify({ userId: post.author_id, actorId: v.id, type: 'LIKE', entityType: 'POST', entityId: post.id });
    res.json({ liked: true, counts: await counts(post.id) });
  }));

  r.delete('/posts/:id/like', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_likes WHERE post_id = ${req.params.id} AND user_id = ${v.id}`);
    res.json({ liked: false, counts: await counts(String(req.params.id)) });
  }));

  r.put('/posts/:id/save', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const post = await requireVisible(v, String(req.params.id));
    await q(sql`INSERT INTO cl_saves (post_id, user_id) VALUES (${post.id}, ${v.id}) ON CONFLICT DO NOTHING`);
    res.json({ saved: true, counts: await counts(post.id) });
  }));

  r.delete('/posts/:id/save', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_saves WHERE post_id = ${req.params.id} AND user_id = ${v.id}`);
    res.json({ saved: false, counts: await counts(String(req.params.id)) });
  }));

  r.post('/posts/:id/share', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const post = await requireVisible(v, String(req.params.id));
    if (!post.allow_shares && post.author_id !== v.id) fail(403, 'Le créateur a désactivé le partage de cette publication.', 'SHARE_DISABLED');
    const channel = ['LINK', 'CONVERSATION', 'SYSTEM'].includes(req.body?.channel) ? req.body.channel : 'LINK';
    // Un partage par canal et par jour au maximum: le compteur reflète des partages réels.
    const dup = await q1(sql`SELECT 1 FROM cl_shares WHERE post_id = ${post.id} AND user_id = ${v.id} AND channel = ${channel} AND created_at > NOW() - INTERVAL '1 day'`);
    if (!dup) {
      await q(sql`INSERT INTO cl_shares (id, post_id, user_id, channel) VALUES (${newId('clsh')}, ${post.id}, ${v.id}, ${channel})`);
    }
    res.json({ ok: true, link: `/campuslink/p/${post.id}`, counts: await counts(post.id) });
  }));

  // Signal de visionnage agrégé (durée, pourcentage, fin, passage rapide)
  r.post('/posts/:id/view', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const post = await requireVisible(v, String(req.params.id));
    const watchMs = clampInt(req.body?.watchMs, 0, 10 * 60 * 1000, 0);
    const percent = clampInt(req.body?.percent, 0, 100, 0);
    const completed = Boolean(req.body?.completed);
    const quickSkip = !completed && watchMs < 1500;
    await q(sql`
      INSERT INTO cl_watch (user_id, post_id, views, watch_ms_total, max_percent, completions, quick_skips)
      VALUES (${v.id}, ${post.id}, 1, ${watchMs}, ${percent}, ${completed ? 1 : 0}, ${quickSkip ? 1 : 0})
      ON CONFLICT (user_id, post_id) DO UPDATE SET
        views = cl_watch.views + 1,
        watch_ms_total = LEAST(cl_watch.watch_ms_total + EXCLUDED.watch_ms_total, 2000000000),
        max_percent = GREATEST(cl_watch.max_percent, EXCLUDED.max_percent),
        completions = cl_watch.completions + EXCLUDED.completions,
        quick_skips = cl_watch.quick_skips + EXCLUDED.quick_skips,
        last_seen_at = NOW()
    `);
    res.json({ ok: true });
  }));

  r.post('/posts/:id/feedback', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const kind = req.body?.kind === 'HIDDEN' ? 'HIDDEN' : 'NOT_INTERESTED';
    const post = await q1(sql`SELECT id FROM cl_posts WHERE id = ${req.params.id}`);
    if (!post) fail(404, 'Publication introuvable.', 'NOT_FOUND');
    await q(sql`INSERT INTO cl_feedback (user_id, post_id, kind) VALUES (${v.id}, ${post.id}, ${kind}) ON CONFLICT DO NOTHING`);
    res.json({ ok: true });
  }));

  r.get('/saved', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`${postSelect(v)} JOIN cl_saves sv ON sv.post_id = p.id AND sv.user_id = ${v.id}
      WHERE ${visiblePostSql(v)} AND p.status = 'AVAILABLE' ORDER BY sv.created_at DESC LIMIT 100`);
    res.json({ items: rows.map((row) => serializePost(row, v)) });
  }));

  return r;
}

export { isBlockedEitherWay };
