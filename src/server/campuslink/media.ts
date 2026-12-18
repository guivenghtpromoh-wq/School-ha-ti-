/**
 * CampusLink — médias.
 * - Téléversement binaire vérifié (taille, type déclaré, signature binaire réelle).
 * - Stockage via le service existant de School Haïti (S3 en production, local en dev/test).
 * - Lecture uniquement via /api/campuslink/media/:id après contrôle d'accès côté serveur:
 *   un lien direct ne contourne jamais la visibilité de la publication.
 */
import express, { Router } from 'express';
import { sql } from 'drizzle-orm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uploadFile, getDocumentDownload, deleteFile } from '../storage.ts';
import {
  ClRequest, handler, q, q1, fail, newId, requireMember, assertCanAct, visiblePostSql,
  canSeeUser, loadTargetUser, canModerateOrg, clAudit, Viewer,
} from './core.ts';

export const MEDIA_LIMITS = {
  VIDEO: 80 * 1024 * 1024,
  IMAGE: 8 * 1024 * 1024,
  CAPTIONS: 200 * 1024,
};
export const MAX_VIDEO_DURATION_MS = 3 * 60 * 1000;

/** Lit une réponse distante sans jamais accumuler plus que la taille maximale autorisée. */
export async function readResponseBodyLimited(response: Response, maxBytes: number): Promise<Buffer> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new Error('Limite de lecture invalide.');
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength) || !Number.isSafeInteger(Number(declaredLength))) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Taille déclarée du média invalide.');
    }
    if (Number(declaredLength) > maxBytes) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Le média source dépasse la limite autorisée.');
    }
  }
  if (!response.body) throw new Error('Réponse distante sans contenu.');
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Media size limit exceeded').catch(() => {});
        throw new Error('Le média source dépasse la limite autorisée.');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) throw new Error('Réponse distante vide.');
  return Buffer.concat(chunks, total);
}
const execFileAsync = promisify(execFile);

const PURPOSES = ['POST', 'COVER', 'CAPTIONS', 'AVATAR', 'COMMUNITY', 'EVENT', 'INSTITUTION', 'DRAFT_SOURCE'] as const;

export interface DetectedMedia { kind: 'VIDEO' | 'IMAGE' | 'CAPTIONS'; mime: string; ext: string }

/** Identifie le média à partir de sa signature binaire, indépendamment du nom ou du type déclaré. */
export function detectMedia(buf: Buffer): DetectedMedia | null {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'VIDEO', mime: 'video/webm', ext: '.webm' };
  }
  if (buf.slice(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.slice(8, 12).toString('ascii');
    if (brand.startsWith('qt')) return { kind: 'VIDEO', mime: 'video/quicktime', ext: '.mov' };
    if (/^(M4A |M4B |F4A )/.test(brand)) return null; // audio seul: non pris en charge
    return { kind: 'VIDEO', mime: 'video/mp4', ext: '.mp4' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'IMAGE', mime: 'image/jpeg', ext: '.jpg' };
  if (buf[0] === 0x89 && buf.slice(1, 4).toString('ascii') === 'PNG') return { kind: 'IMAGE', mime: 'image/png', ext: '.png' };
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { kind: 'IMAGE', mime: 'image/webp', ext: '.webp' };
  }
  const head = buf.slice(0, 16).toString('utf8').replace(/^\uFEFF/, '');
  if (head.startsWith('WEBVTT') && !buf.includes(0x00)) return { kind: 'CAPTIONS', mime: 'text/vtt', ext: '.vtt' };
  return null;
}

/** Validation structurelle minimale d'un fichier de sous-titres WebVTT (pas de balises actives). */
export function validateVtt(text: string): boolean {
  if (/<\s*(script|iframe|img|a)\b/i.test(text)) return false;
  return /-->/.test(text);
}


interface Mp4Box { type: string; dataStart: number; end: number }

function readMp4Box(buffer: Buffer, offset: number, limit: number): Mp4Box | null {
  if (offset + 8 > limit) return null;
  const size32 = buffer.readUInt32BE(offset);
  const type = buffer.toString('ascii', offset + 4, offset + 8);
  let headerSize = 8;
  let size: number;
  if (size32 === 1) {
    if (offset + 16 > limit) return null;
    const extended = buffer.readBigUInt64BE(offset + 8);
    if (extended > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    size = Number(extended);
    headerSize = 16;
  } else {
    size = size32 === 0 ? limit - offset : size32;
  }
  if (size < headerSize || offset + size > limit) return null;
  return { type, dataStart: offset + headerSize, end: offset + size };
}

function findMp4Box(buffer: Buffer, start: number, end: number, type: string): Mp4Box | null {
  let offset = start;
  while (offset + 8 <= end) {
    const box = readMp4Box(buffer, offset, end);
    if (!box) return null;
    if (box.type === type) return box;
    offset = box.end;
  }
  return null;
}

function parseMp4DurationMs(buffer: Buffer): number | null {
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    const box = readMp4Box(buffer, offset, buffer.length);
    if (!box) return null;
    if (box.type === 'moov') {
      const mvhd = findMp4Box(buffer, box.dataStart, box.end, 'mvhd');
      if (!mvhd) return null;
      const p = mvhd.dataStart;
      if (p + 20 > mvhd.end) return null;
      const version = buffer[p];
      let timescale: number;
      let duration: bigint;
      if (version === 0) {
        timescale = buffer.readUInt32BE(p + 12);
        duration = BigInt(buffer.readUInt32BE(p + 16));
        if (duration === 0xffffffffn) return null;
      } else if (version === 1) {
        if (p + 32 > mvhd.end) return null;
        timescale = buffer.readUInt32BE(p + 20);
        duration = buffer.readBigUInt64BE(p + 24);
        if (duration === 0xffffffffffffffffn) return null;
      } else return null;
      if (!timescale || duration <= 0n || duration > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      const milliseconds = Number(duration) * 1000 / timescale;
      return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
    }
    offset = box.end;
  }
  return null;
}

interface EbmlVint { value: bigint; length: number; unknown: boolean }

function readEbmlVint(buffer: Buffer, offset: number, isSize: boolean): EbmlVint | null {
  if (offset >= buffer.length) return null;
  const first = buffer[offset];
  let marker = 0x80;
  let length = 1;
  while (length <= 8 && (first & marker) === 0) { marker >>= 1; length += 1; }
  if (length > 8 || offset + length > buffer.length) return null;
  let value = BigInt(isSize ? first & (marker - 1) : first);
  for (let i = 1; i < length; i += 1) value = (value << 8n) | BigInt(buffer[offset + i]);
  return { value, length, unknown: isSize && value === (1n << BigInt(7 * length)) - 1n };
}

interface EbmlElement { id: number; dataStart: number; end: number }

function readEbmlElement(buffer: Buffer, offset: number, limit: number): EbmlElement | null {
  const id = readEbmlVint(buffer, offset, false);
  if (!id) return null;
  const size = readEbmlVint(buffer, offset + id.length, true);
  if (!size) return null;
  const dataStart = offset + id.length + size.length;
  const end = size.unknown ? limit : dataStart + Number(size.value);
  if (!Number.isSafeInteger(end) || end < dataStart || end > limit) return null;
  return { id: Number(id.value), dataStart, end };
}

function findEbmlElement(buffer: Buffer, start: number, end: number, id: number): EbmlElement | null {
  let offset = start;
  while (offset < end) {
    const element = readEbmlElement(buffer, offset, end);
    if (!element) return null;
    if (element.id === id) return element;
    if (element.end <= offset) return null;
    offset = element.end;
  }
  return null;
}

function parseWebmDurationMs(buffer: Buffer): number | null {
  const segment = findEbmlElement(buffer, 0, buffer.length, 0x18538067);
  if (!segment) return null;
  const info = findEbmlElement(buffer, segment.dataStart, segment.end, 0x1549a966);
  if (!info) return null;
  let timecodeScale = 1_000_000;
  let duration: number | null = null;
  let offset = info.dataStart;
  while (offset < info.end) {
    const element = readEbmlElement(buffer, offset, info.end);
    if (!element) return null;
    const length = element.end - element.dataStart;
    if (element.id === 0x2ad7b1 && length >= 1 && length <= 8) {
      let scale = 0n;
      for (let i = element.dataStart; i < element.end; i += 1) scale = (scale << 8n) | BigInt(buffer[i]);
      if (scale > 0n && scale <= BigInt(Number.MAX_SAFE_INTEGER)) timecodeScale = Number(scale);
    } else if (element.id === 0x4489) {
      if (length === 4) duration = buffer.readFloatBE(element.dataStart);
      else if (length === 8) duration = buffer.readDoubleBE(element.dataStart);
    }
    offset = element.end;
  }
  if (!Number.isFinite(duration) || !duration || duration <= 0) return null;
  const milliseconds = duration * timecodeScale / 1_000_000;
  return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
}

/** Mesure la durée depuis les métadonnées du conteneur; aucun en-tête client n'est utilisé. */
export function extractVideoDurationMs(buffer: Buffer, detected: DetectedMedia): number | null {
  if (detected.kind !== 'VIDEO') return null;
  return detected.mime === 'video/webm' ? parseWebmDurationMs(buffer) : parseMp4DurationMs(buffer);
}

/**
 * Transcode une vidéo avec FFmpeg côté serveur. La durée finale provient de ffprobe,
 * jamais d'un en-tête ou d'une valeur envoyée par le navigateur.
 */
export async function processUploadedVideo(mediaId: string, organizationId: string): Promise<{ durationMs: number; width: number; height: number }> {
  const media = await q1(sql`SELECT * FROM cl_media WHERE id = ${mediaId} AND organization_id = ${organizationId} AND status <> 'DELETED'`);
  if (!media) throw new Error('Média introuvable.');
  if (media.status === 'READY') {
    return { durationMs: media.duration_ms, width: media.width, height: media.height };
  }
  const claimed = await q(sql`UPDATE cl_media SET status = 'PROCESSING', processing_started_at = NOW()
    WHERE id = ${mediaId} AND organization_id = ${organizationId}
      AND (status = 'UPLOADED' OR (status = 'PROCESSING' AND processing_started_at < NOW() - INTERVAL '10 minutes'))
    RETURNING id`);
  if (!claimed.length) throw new Error('Le média est déjà en cours de traitement ou son état est invalide.');

  let processedRef: string | null = null;
  let thumbnailRef: string | null = null;
  let directory: string | null = null;
  try {
    directory = await mkdtemp(join(tmpdir(), 'campuslink-media-'));
    const inputPath = join(directory, 'source.bin');
    const outputPath = join(directory, 'normalized.mp4');
    const thumbnailPath = join(directory, 'thumbnail.jpg');
    const download = await getDocumentDownload(media.storage_ref, undefined, organizationId);
    const source = download.type === 'FILE'
      ? await readFile(download.target)
      : await (async () => {
          const response = await fetch(download.target);
          if (!response.ok) throw new Error('Lecture du média source impossible.');
          return readResponseBodyLimited(response, MEDIA_LIMITS.VIDEO);
        })();
    if (!source.length || source.length > MEDIA_LIMITS.VIDEO) throw new Error('Taille du média source invalide.');
    const detected = detectMedia(source);
    if (!detected || detected.kind !== 'VIDEO') throw new Error('Le fichier vidéo ne correspond plus à son type déclaré.');
    const measuredByParser = extractVideoDurationMs(source, detected);
    if (!measuredByParser || measuredByParser > MAX_VIDEO_DURATION_MS) throw new Error('La durée vidéo est invalide ou dépasse trois minutes.');
    await writeFile(inputPath, source);

    const probe = await execFileAsync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height:format=duration',
      '-of', 'json', inputPath,
    ], { timeout: 20000, maxBuffer: 1024 * 1024, encoding: 'utf8' });
    const probeData = JSON.parse(String(probe.stdout || '{}'));
    const videoStream = Array.isArray(probeData.streams) ? probeData.streams[0] : null;
    const durationSeconds = Number(probeData.format?.duration);
    const durationMs = Math.round(durationSeconds * 1000);
    const width = Number(videoStream?.width);
    const height = Number(videoStream?.height);
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_VIDEO_DURATION_MS ||
        Math.abs(durationMs - measuredByParser) > 2500 ||
        !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new Error('Les métadonnées vidéo mesurées par ffprobe sont invalides.');
    }

    await execFileAsync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
      '-map_metadata', '-1', '-movflags', '+faststart', '-t', '180', outputPath,
    ], { timeout: 120000, maxBuffer: 2 * 1024 * 1024 });
    const finalProbe = await execFileAsync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height:format=duration',
      '-of', 'json', outputPath,
    ], { timeout: 20000, maxBuffer: 1024 * 1024, encoding: 'utf8' });
    const finalData = JSON.parse(String(finalProbe.stdout || '{}'));
    const finalStream = Array.isArray(finalData.streams) ? finalData.streams[0] : null;
    const finalDurationMs = Math.round(Number(finalData.format?.duration) * 1000);
    const finalWidth = Number(finalStream?.width);
    const finalHeight = Number(finalStream?.height);
    if (!Number.isFinite(finalDurationMs) || finalDurationMs <= 0 || finalDurationMs > MAX_VIDEO_DURATION_MS ||
        !Number.isInteger(finalWidth) || !Number.isInteger(finalHeight) || finalWidth < 1 || finalHeight < 1) {
      throw new Error('Les métadonnées du média transcodé sont invalides.');
    }
    await execFileAsync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(0.5, durationSeconds / 3)),
      '-i', inputPath, '-frames:v', '1', '-vf', "scale=w='min(720,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-q:v', '4', thumbnailPath,
    ], { timeout: 30000, maxBuffer: 1024 * 1024 });
    const output = await readFile(outputPath);
    const thumbnail = await readFile(thumbnailPath);
    if (!output.length || !thumbnail.length || output.length > 120 * 1024 * 1024) throw new Error('Le résultat du traitement vidéo est invalide.');

    const normalized = await uploadFile({ fileName: 'campuslink-normalized.mp4', buffer: output, contentType: 'video/mp4', organizationId, category: 'campuslink' });
    processedRef = normalized.fileUrl;
    const poster = await uploadFile({ fileName: 'campuslink-thumbnail.jpg', buffer: thumbnail, contentType: 'image/jpeg', organizationId, category: 'campuslink' });
    thumbnailRef = poster.fileUrl;
    const updated = await q(sql`
      UPDATE cl_media SET storage_ref = ${normalized.fileUrl}, thumbnail_ref = ${poster.fileUrl},
        purpose = 'POST', mime = 'video/mp4', size_bytes = ${output.length}, width = ${finalWidth}, height = ${finalHeight},
        duration_ms = ${finalDurationMs}, status = 'READY', processing_started_at = NULL, processed_at = NOW()
      WHERE id = ${mediaId} AND organization_id = ${organizationId} AND status = 'PROCESSING'
      RETURNING id
    `);
    if (!updated.length) throw new Error('Le média a changé pendant son traitement.');
    await deleteFile(media.storage_ref, organizationId).catch((err) => console.warn('[CAMPUSLINK] source cleanup failed', { mediaId, errorName: err?.name || 'UnknownError' }));
    return { durationMs: finalDurationMs, width: finalWidth, height: finalHeight };
  } catch (err) {
    if (processedRef) await deleteFile(processedRef, organizationId).catch(() => {});
    if (thumbnailRef) await deleteFile(thumbnailRef, organizationId).catch(() => {});
    await q(sql`UPDATE cl_media SET status = 'UPLOADED', processing_started_at = NULL WHERE id = ${mediaId} AND organization_id = ${organizationId} AND status = 'PROCESSING'`).catch(() => {});
    throw err;
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

async function canViewMedia(v: Viewer, mediaId: string): Promise<{ allowed: boolean; media?: any; viaModeration?: boolean }> {
  const media = await q1(sql`SELECT * FROM cl_media WHERE id = ${mediaId} AND status <> 'DELETED'`);
  if (!media) return { allowed: false };
  if (media.owner_id === v.id) return { allowed: true, media };

  if (v.scope === 'SCHOOL') {
    if (media.purpose === 'AVATAR') {
      const owner = await loadTargetUser(media.owner_id);
      return { allowed: await canSeeUser(v, owner), media };
    }
    if (media.purpose === 'INSTITUTION') return { allowed: true, media };
    if (media.purpose === 'COMMUNITY') {
      const c = await q1(sql`
        SELECT 1 FROM cl_communities c WHERE c.cover_media_id = ${mediaId} AND c.status <> 'ARCHIVED' AND (
          c.visibility = 'PUBLIC' OR (c.visibility = 'INSTITUTION' AND c.organization_id = ${v.organizationId})
          OR EXISTS (SELECT 1 FROM cl_community_members cm WHERE cm.community_id = c.id AND cm.user_id = ${v.id} AND cm.status = 'ACTIVE')
        ) LIMIT 1
      `);
      if (c) return { allowed: true, media };
    }
    if (media.purpose === 'EVENT') {
      const e = await q1(sql`
        SELECT 1 FROM cl_events e WHERE e.cover_media_id = ${mediaId} AND e.status <> 'REMOVED' AND (
          e.visibility = 'PUBLIC' OR (e.visibility = 'INSTITUTION' AND e.organization_id = ${v.organizationId})
          OR (e.visibility = 'COMMUNITY' AND EXISTS (SELECT 1 FROM cl_community_members cm WHERE cm.community_id = e.community_id AND cm.user_id = ${v.id} AND cm.status = 'ACTIVE'))
        ) LIMIT 1
      `);
      if (e) return { allowed: true, media };
    }
    const post = await q1(sql`
      SELECT 1 FROM cl_posts p JOIN cl_profiles ap ON ap.user_id = p.author_id
      WHERE (p.media_id = ${mediaId} OR p.cover_media_id = ${mediaId} OR p.captions_media_id = ${mediaId})
        AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
      LIMIT 1
    `);
    if (post) return { allowed: true, media };
  }
  // Modération: accès limité aux modérateurs explicitement habilités, et journalisé.
  if (canModerateOrg(v, media.organization_id)) {
    const reported = await q1(sql`
      SELECT 1 FROM cl_reports r
      LEFT JOIN cl_posts p ON r.target_type = 'POST' AND p.id = r.target_id
      WHERE (p.media_id = ${mediaId} OR p.cover_media_id = ${mediaId} OR p.captions_media_id = ${mediaId}
             OR (r.target_type = 'PROFILE' AND r.target_id = ${media.owner_id} AND ${media.purpose} = 'AVATAR'))
      LIMIT 1
    `);
    if (reported) return { allowed: true, media, viaModeration: true };
  }
  return { allowed: false, media };
}

export function mediaRouter(): Router {
  const r = Router();

  r.post(
    '/media',
    requireMember,
    express.raw({ type: () => true, limit: MEDIA_LIMITS.VIDEO }),
    handler(async (req: ClRequest, res) => {
      const v = req.viewer!;
      assertCanAct(v, 'POST');
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) fail(400, 'Fichier vide ou manquant.', 'EMPTY_FILE');

      const purpose = String(req.headers['x-cl-purpose'] || 'POST').toUpperCase();
      if (!PURPOSES.includes(purpose as any)) fail(400, 'Usage du média invalide.', 'BAD_PURPOSE');

      const detected = detectMedia(buf);
      if (!detected) fail(415, 'Format non pris en charge. Formats acceptés: MP4, WebM, MOV, JPEG, PNG, WebP et sous-titres WebVTT.', 'UNSUPPORTED_FORMAT');
      const declared = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (declared && declared !== 'application/octet-stream' && !declared.startsWith(detected.kind === 'CAPTIONS' ? 'text/' : detected.kind === 'VIDEO' ? 'video/' : 'image/')) {
        fail(415, 'Le type déclaré ne correspond pas au contenu réel du fichier.', 'MIME_MISMATCH');
      }
      if (buf.length > MEDIA_LIMITS[detected.kind]) {
        fail(413, `Fichier trop volumineux (maximum ${Math.round(MEDIA_LIMITS[detected.kind] / (1024 * 1024)) || 1} Mo).`, 'TOO_LARGE');
      }
      const purposeKind: Record<string, string[]> = {
        POST: ['VIDEO', 'IMAGE'], DRAFT_SOURCE: ['VIDEO', 'IMAGE'], COVER: ['IMAGE'], CAPTIONS: ['CAPTIONS'],
        AVATAR: ['IMAGE'], COMMUNITY: ['IMAGE'], EVENT: ['IMAGE'], INSTITUTION: ['IMAGE'],
      };
      if (!purposeKind[purpose].includes(detected.kind)) fail(415, 'Ce type de fichier ne convient pas à cet usage.', 'WRONG_KIND');
      if (detected.kind === 'CAPTIONS' && !validateVtt(buf.toString('utf8'))) fail(422, 'Fichier de sous-titres invalide.', 'BAD_VTT');

      const durationMs = detected.kind === 'VIDEO' ? extractVideoDurationMs(buf, detected) : null;
      if (detected.kind === 'VIDEO' && (!Number.isFinite(durationMs) || !durationMs || durationMs <= 0)) {
        fail(422, 'La durée de cette vidéo ne peut pas être vérifiée côté serveur. Réexporte-la dans un format MP4, MOV ou WebM standard.', 'DURATION_UNVERIFIED');
      }
      if (detected.kind === 'VIDEO' && durationMs! > MAX_VIDEO_DURATION_MS) {
        fail(422, 'La vidéo dépasse la durée maximale de 3 minutes.', 'TOO_LONG');
      }
      const width = Number.parseInt(String(req.headers['x-cl-width'] || ''), 10);
      const height = Number.parseInt(String(req.headers['x-cl-height'] || ''), 10);

      const recent = await q1<{ n: number }>(sql`
        SELECT COUNT(*)::int AS n FROM cl_media WHERE owner_id = ${v.id} AND created_at > NOW() - INTERVAL '1 hour'
      `);
      if ((recent?.n || 0) >= 80) fail(429, 'Trop de fichiers envoyés en peu de temps. Réessaie plus tard.', 'RATE_LIMIT');

      if (!v.organizationId) fail(403, 'Ton compte doit être rattaché à un établissement pour envoyer des médias.', 'MEMBER_ONLY');
      let stored: Awaited<ReturnType<typeof uploadFile>>;
      try {
        stored = await uploadFile({
          fileName: `campuslink${detected.ext}`,
          buffer: buf,
          contentType: detected.mime,
          organizationId: v.organizationId,
          category: 'campuslink',
        });
      } catch (err) {
        console.error('[CAMPUSLINK] media storage upload failed', { userId: v.id, organizationId: v.organizationId, purpose, kind: detected.kind, size: buf.length, error: err });
        fail(503, 'Le stockage des médias est temporairement indisponible. Réessaie dans quelques instants.', 'MEDIA_STORAGE_UNAVAILABLE');
      }
      const id = newId('clm');
      try {
        await q(sql`
          INSERT INTO cl_media (id, owner_id, organization_id, kind, purpose, storage_ref, mime, size_bytes, width, height, duration_ms, status)
          VALUES (${id}, ${v.id}, ${v.organizationId}, ${detected.kind}, ${purpose}, ${stored.fileUrl}, ${detected.mime}, ${buf.length},
                  ${Number.isFinite(width) ? width : null}, ${Number.isFinite(height) ? height : null},
                  ${Number.isFinite(durationMs) ? durationMs : null}, 'UPLOADED')
        `);
      } catch (err) {
        await deleteFile(stored.fileUrl, v.organizationId).catch((cleanupError) => console.error('[CAMPUSLINK] orphan media cleanup failed', { organizationId: v.organizationId, errorName: cleanupError?.name || 'UnknownError' }));
        throw err;
      }
      res.status(201).json({ id, kind: detected.kind, mime: detected.mime, sizeBytes: buf.length, url: `/api/campuslink/media/${id}` });
    })
  );

  r.get('/media/:id/thumbnail', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const id = String(req.params.id || '');
    if (!/^clm_[a-f0-9]{32}$/.test(id)) fail(404, 'Miniature introuvable.', 'NOT_FOUND');
    const access = await canViewMedia(v, id);
    if (!access.allowed || !access.media?.thumbnail_ref) fail(404, 'Miniature introuvable ou non autorisée.', 'NOT_FOUND');
    if (access.viaModeration) {
      await clAudit(req, { action: 'MEDIA_THUMBNAIL_VIEWED_FOR_MODERATION', entityType: 'MEDIA', entityId: id });
    }
    const download = await getDocumentDownload(access.media.thumbnail_ref, undefined, access.media.organization_id);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (download.type === 'REDIRECT') return res.redirect(302, download.target);
    res.type('image/jpeg');
    return res.sendFile(download.target, { acceptRanges: false, headers: { 'Content-Type': 'image/jpeg' } });
  }));

  r.get('/media/:id', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const id = String(req.params.id || '');
    if (!/^clm_[a-f0-9]{32}$/.test(id)) fail(404, 'Média introuvable.', 'NOT_FOUND');
    const access = await canViewMedia(v, id);
    if (!access.allowed || !access.media) fail(404, 'Média introuvable ou non autorisé.', 'NOT_FOUND');
    if (access.viaModeration) {
      await clAudit(req, { action: 'MEDIA_VIEWED_FOR_MODERATION', entityType: 'MEDIA', entityId: id });
    }
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    let download;
    try {
      download = await getDocumentDownload(access.media.storage_ref, undefined, access.media.organization_id);
    } catch (error: any) {
      if (error?.message === 'Fichier introuvable.') fail(404, 'Média introuvable.', 'NOT_FOUND');
      throw error;
    }
    if (download.type === 'REDIRECT') return res.redirect(302, download.target);
    res.type(access.media.mime);
    return res.sendFile(download.target, { acceptRanges: true, headers: { 'Content-Type': access.media.mime } });
  }));

  r.delete('/media/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const media = await q1(sql`SELECT id, owner_id, storage_ref, organization_id FROM cl_media WHERE id = ${req.params.id} AND organization_id = ${v.organizationId}`);
    if (!media || media.owner_id !== v.id) fail(404, 'Média introuvable.', 'NOT_FOUND');
    const inUse = await q1(sql`
      SELECT 1 FROM cl_posts WHERE (media_id = ${media.id} OR cover_media_id = ${media.id} OR captions_media_id = ${media.id}) AND status <> 'REMOVED' LIMIT 1
    `);
    if (inUse) fail(409, 'Ce média est utilisé par une publication.', 'IN_USE');
    await deleteFile(media.storage_ref, v.organizationId);
    await q(sql`UPDATE cl_media SET status = 'DELETED' WHERE id = ${media.id} AND organization_id = ${v.organizationId}`);
    res.json({ ok: true });
  }));

  // Convert body-parser failures (notably the raw upload size limit) into stable JSON errors.
  r.use((err: any, _req: ClRequest, res: any, next: (error?: any) => void) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({ error: 'Fichier trop volumineux. La limite actuelle est de 80 Mo.', code: 'TOO_LARGE' });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Le fichier transmis est illisible.', code: 'BAD_UPLOAD' });
    }
    return next(err);
  });

  return r;
}
