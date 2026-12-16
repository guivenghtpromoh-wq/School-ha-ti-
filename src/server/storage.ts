import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const isProduction = process.env.NODE_ENV === 'production';
const endpoint = process.env.S3_ENDPOINT;
const region = process.env.S3_REGION || (endpoint?.includes('s3.filebase.io') ? 'auto' : 'us-west-2');
const bucket = process.env.S3_BUCKET || (isProduction ? '' : 'school-haiti-bucket');
const accessKeyId = process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

if (isProduction && (!endpoint || !accessKeyId || !secretAccessKey || !bucket)) {
  throw new Error('[STORAGE_ERROR] En production, S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY sont obligatoires. Le serveur ne peut pas démarrer avec un stockage vidéo non configuré.');
}

let s3Client: S3Client | null = null;

if (endpoint && accessKeyId && secretAccessKey) {
  try {
    s3Client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle: true,
    });
  } catch (err) {
    console.error('Failed to initialize S3Client:', err);
  }
}

const LOCAL_STORAGE_DIR = path.resolve(process.cwd(), 'data/uploads');

/** Distinguish local fallback keys from S3 object keys. */
export function isLocalStorageReference(value: string): boolean {
  return value.startsWith('/api/documents/local/') || (!value.startsWith('http') && !value.includes('/'));
}

if (!isProduction && !fs.existsSync(LOCAL_STORAGE_DIR)) {
  fs.mkdirSync(LOCAL_STORAGE_DIR, { recursive: true });
}

export interface UploadOptions {
  fileName: string;
  buffer: Buffer;
  contentType: string;
  organizationId: string;
  category?: string;
}

export interface UploadResult {
  fileUrl: string;
  storageKey: string;
  storageType: 'S3' | 'LOCAL';
}

/**
 * Upload a document or asset to any configured S3-compatible provider with resilient local fallback for dev/test.
 * In production, S3 is mandatory: any missing configuration or S3 error fails explicitly.
 */
export async function uploadFile(options: UploadOptions): Promise<UploadResult> {
  const fileExt = path.extname(options.fileName) || '';
  const sanitizedBaseName = path.basename(options.fileName, fileExt).replace(/[^a-zA-Z0-9_-]/g, '_');
  const uniqueId = crypto.randomUUID();
  const randomSuffix = crypto.randomBytes(4).toString('hex');
  if (!/^[a-zA-Z0-9_-]+$/.test(options.organizationId)) throw new Error('Identifiant d’établissement invalide pour le stockage.');
  const storageKey = `organizations/${options.organizationId}/files/${uniqueId}/${sanitizedBaseName}-${randomSuffix}${fileExt}`;

  // Production must never silently downgrade private document storage to local disk.
  if (isProduction && (!s3Client || !bucket)) {
    throw new Error('Stockage S3 obligatoire en production; configuration S3 indisponible.');
  }

  // Try S3 first if configured
  if (s3Client && bucket) {
    try {
      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          Body: options.buffer,
          ContentType: options.contentType,
        })
      );

      // Return direct URL or presigned URL
      const fileUrl = `${endpoint?.replace(/\/$/, '')}/${bucket}/${storageKey}`;
      return {
        fileUrl,
        storageKey,
        storageType: 'S3',
      };
    } catch (s3Err: any) {
      if (isProduction) {
        // Never write student records or documents to local disk as an implicit production fallback.
        throw new Error('Échec de l’upload S3 en production; aucun repli local autorisé.');
      }
      console.warn('S3 upload unavailable, falling back to local storage in development/test:', s3Err?.message || s3Err);
    }
  }

  // Resilient Local Storage Fallback
  if (!fs.existsSync(LOCAL_STORAGE_DIR)) {
    fs.mkdirSync(LOCAL_STORAGE_DIR, { recursive: true });
  }
  const localFileName = `${options.organizationId}_${sanitizedBaseName}-${uniqueId}${fileExt}`;
  const localFilePath = path.join(LOCAL_STORAGE_DIR, localFileName);
  await fs.promises.writeFile(localFilePath, options.buffer);

  const fileUrl = `/api/documents/local/${encodeURIComponent(localFileName)}`;
  return {
    fileUrl,
    storageKey: localFileName,
    storageType: 'LOCAL',
  };
}

/**
 * Delete a file from S3 or local storage
 */
export async function deleteFile(storageKeyOrUrl: string): Promise<void> {
  if (s3Client && bucket && !isLocalStorageReference(storageKeyOrUrl)) {
    let key = storageKeyOrUrl;
    if (storageKeyOrUrl.startsWith('http')) {
      try {
        const parsed = new URL(storageKeyOrUrl);
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        if (pathParts[0] === bucket) {
          key = pathParts.slice(1).join('/');
        } else {
          key = pathParts.join('/');
        }
      } catch {}
    }

    try {
      await s3Client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
      return;
    } catch (err: any) {
      if (isProduction) {
        throw new Error(`Échec de la suppression S3 : ${err?.message || 'Erreur S3'}`);
      }
      console.warn('Failed to delete from S3, trying local:', err);
    }
  }

  if (isProduction) {
    throw new Error('Stockage S3 obligatoire pour la suppression de fichier en production.');
  }

  const fileName = path.basename(storageKeyOrUrl);
  const localPath = getLocalFilePath(fileName);
  if (localPath && fs.existsSync(localPath)) {
    await fs.promises.unlink(localPath);
  }
}

/**
 * Generate a secure download/view URL or file path for an existing document.
 * In production or with S3, generates a short-lived presigned URL (5 min max).
 */
export async function getDocumentDownload(fileUrlOrKey: string, downloadFileName?: string): Promise<{ type: 'REDIRECT' | 'FILE'; target: string }> {
  // If it's an S3 file or contains bucket/key
  if (s3Client && bucket && !isLocalStorageReference(fileUrlOrKey)) {
    let key = fileUrlOrKey;
    if (fileUrlOrKey.startsWith('http')) {
      try {
        const parsed = new URL(fileUrlOrKey);
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        // bucket/org/... or org/...
        if (pathParts[0] === bucket) {
          key = pathParts.slice(1).join('/');
        } else {
          key = pathParts.join('/');
        }
      } catch {}
    }

    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(downloadFileName ? { ResponseContentDisposition: `attachment; filename=\"${downloadFileName.replace(/[^a-zA-Z0-9._-]/g, '_')}\"` } : {}),
      });
      // Short-lived signed URL (300 seconds = 5 minutes)
      const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });
      return { type: 'REDIRECT', target: signedUrl };
    } catch (err) {
      console.warn('Failed to sign S3 URL:', err);
    }
  }

  if (isProduction) {
    throw new Error('Fichier introuvable sur le stockage S3.');
  }

  // Check local file (dev/test only)
  const fileName = path.basename(fileUrlOrKey);
  const localPath = getLocalFilePath(fileName);
  if (localPath) {
    return { type: 'FILE', target: localPath };
  }

  throw new Error('Fichier introuvable sur le support de stockage.');
}

/**
 * Generate a download/view URL for an existing file
 */
/** Read a private stored object for an authenticated, server-authorized download. */
export async function readStoredFile(storageKey: string, storageType: 'S3' | 'LOCAL'): Promise<Buffer> {
  if (storageType === 'LOCAL') {
    if (isProduction) throw new Error('Le stockage local privé est désactivé en production.');
    const filePath = getLocalFilePath(storageKey);
    if (!filePath) throw new Error('Fichier introuvable.');
    return await fs.promises.readFile(filePath);
  }
  if (!s3Client || !bucket) throw new Error('Stockage S3 non configuré.');
  const result = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
  const body: any = result.Body;
  if (!body) throw new Error('Lecture du fichier impossible.');
  if (typeof body.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function getFileUrl(storageKey: string): Promise<string> {
  if (s3Client && bucket && storageKey.includes('/')) {
    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      });
      return await getSignedUrl(s3Client, command, { expiresIn: 300 });
    } catch (err) {
      console.warn('Failed to sign S3 URL:', err);
    }
  }

  return `/api/documents/local/${encodeURIComponent(storageKey)}`;
}

export function getLocalFilePath(fileName: string): string | null {
  const safeName = path.basename(fileName);
  const fullPath = path.resolve(LOCAL_STORAGE_DIR, safeName);
  // Prevent directory traversal
  if (!fullPath.startsWith(LOCAL_STORAGE_DIR)) {
    return null;
  }
  if (fs.existsSync(fullPath)) {
    return fullPath;
  }
  return null;
}

/**
 * Validates document type, size, extension, MIME, magic bytes, and sanitizes filename.
 * Restricts allowed types to school-appropriate files (PDF, Images, Office docs).
 */
export function validateSchoolDocumentFile(
  fileName: string,
  buffer: Buffer,
  declaredMime?: string
): { safeFileName: string; verifiedMime: string } {
  if (!buffer || buffer.length === 0) {
    throw new Error('Le fichier est vide.');
  }

  // Max size limit: 15 MB
  const MAX_FILE_SIZE = 15 * 1024 * 1024;
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error('La taille du fichier excède la limite maximale autorisée (15 Mo).');
  }

  const rawExt = path.extname(fileName || '').toLowerCase();
  if (!rawExt) {
    throw new Error('Extension de fichier manquante.');
  }

  const sanitizedBase = path.basename(fileName, rawExt).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 80);
  if (!sanitizedBase) {
    throw new Error('Nom de fichier invalide.');
  }
  const safeFileName = `${sanitizedBase}${rawExt}`;

  // Magic bytes checks
  const isPdf = buffer.length >= 4 && buffer.slice(0, 4).toString('ascii') === '%PDF';
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP';
  const isZipBasedOffice =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04; // .docx, .xlsx
  const isOldOffice =
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0; // .doc, .xls

  let verifiedMime = declaredMime || 'application/octet-stream';

  if (rawExt === '.pdf') {
    if (!isPdf) throw new Error('Contenu de fichier PDF invalide ou corrompu (signature magique non conforme).');
    verifiedMime = 'application/pdf';
  } else if (rawExt === '.png') {
    if (!isPng) throw new Error('Contenu de fichier PNG invalide (signature binaire incorrecte).');
    verifiedMime = 'image/png';
  } else if (rawExt === '.jpg' || rawExt === '.jpeg') {
    if (!isJpeg) throw new Error('Contenu de fichier JPEG invalide (signature binaire incorrecte).');
    verifiedMime = 'image/jpeg';
  } else if (rawExt === '.webp') {
    if (!isWebp) throw new Error('Contenu de fichier WEBP invalide.');
    verifiedMime = 'image/webp';
  } else if (rawExt === '.docx') {
    if (!isZipBasedOffice) throw new Error('Document Word (.docx) corrompu ou invalide.');
    verifiedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (rawExt === '.xlsx') {
    if (!isZipBasedOffice) throw new Error('Feuille de calcul Excel (.xlsx) corrompue ou invalide.');
    verifiedMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  } else if (rawExt === '.doc') {
    if (!isOldOffice) throw new Error('Document Word (.doc) invalide.');
    verifiedMime = 'application/msword';
  } else if (rawExt === '.xls') {
    if (!isOldOffice) throw new Error('Feuille Excel (.xls) invalide.');
    verifiedMime = 'application/vnd.ms-excel';
  } else if (rawExt === '.txt' || rawExt === '.csv') {
    // Text check: verify no null bytes
    if (buffer.includes(0x00)) {
      throw new Error('Fichier texte invalide contenant des octets binaires suspects.');
    }
    verifiedMime = rawExt === '.csv' ? 'text/csv' : 'text/plain';
  } else {
    throw new Error(`Extension de fichier non autorisée (${rawExt}). Sont acceptés : PDF, PNG, JPG/JPEG, WEBP, DOCX, XLSX.`);
  }

  return { safeFileName, verifiedMime };
}


/**
 * Create a short-lived direct-upload ticket for a CampusLink video.
 * The object remains private; a post is created only after server-side HEAD verification.
 */
export async function createCampusLinkVideoUpload(options: {
  organizationId: string;
  ownerId: string;
  fileName: string;
  contentType: string;
  contentLength: number;
}): Promise<{ uploadUrl: string; storageKey: string; contentType: string; method: 'PUT' }> {
  const allowed: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
  };
  const extension = path.extname(options.fileName || '').toLowerCase();
  if (!allowed[extension] || allowed[extension] !== options.contentType) {
    throw new Error('Format vidéo non autorisé. Utilisez MP4 ou WebM.');
  }
  if (!Number.isInteger(options.contentLength) || options.contentLength < 1 || options.contentLength > 100 * 1024 * 1024) {
    throw new Error('La vidéo doit peser au maximum 100 Mo.');
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(options.organizationId) || !/^[a-zA-Z0-9_-]+$/.test(options.ownerId)) {
    throw new Error('Identifiant d’établissement ou de propriétaire invalide.');
  }
  if (!s3Client || !bucket) {
    throw new Error('Le stockage vidéo S3 n’est pas configuré sur le serveur.');
  }
  const storageKey = `organizations/${options.organizationId}/users/${options.ownerId}/social/videos/${crypto.randomUUID()}${extension}`;
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: storageKey,
    ContentType: options.contentType,
    ContentLength: options.contentLength,
  });
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 600 });
  return { uploadUrl, storageKey, contentType: options.contentType, method: 'PUT' };
}

/** Store a CampusLink video through the authenticated backend, avoiding browser-to-bucket CORS. */
export async function uploadCampusLinkVideo(options: {
  organizationId: string;
  ownerId: string;
  fileName: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; contentType: string; contentLength: number }> {
  const allowed: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm' };
  const extension = path.extname(options.fileName || '').toLowerCase();
  if (!allowed[extension] || allowed[extension] !== options.contentType) throw new Error('Format vidéo non autorisé. Utilisez MP4 ou WebM.');
  if (!/^[a-zA-Z0-9_-]+$/.test(options.organizationId) || !/^[a-zA-Z0-9_-]+$/.test(options.ownerId)) throw new Error('Identifiant d’établissement ou de propriétaire invalide.');
  if (!options.buffer?.length || options.buffer.length > 100 * 1024 * 1024) throw new Error('La vidéo doit peser entre 1 octet et 100 Mo.');
  const isMp4 = options.contentType === 'video/mp4' && options.buffer.length >= 12 && options.buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  const isWebm = options.contentType === 'video/webm' && options.buffer.length >= 4 && options.buffer[0] === 0x1a && options.buffer[1] === 0x45 && options.buffer[2] === 0xdf && options.buffer[3] === 0xa3;
  if (!isMp4 && !isWebm) throw new Error('Le contenu du fichier ne correspond pas à une vidéo MP4 ou WebM valide.');
  if (!s3Client || !bucket) throw new Error('Le stockage S3/Filebase n’est pas configuré sur le serveur.');
  const storageKey = `organizations/${options.organizationId}/users/${options.ownerId}/social/videos/${crypto.randomUUID()}${extension}`;
  await s3Client.send(new PutObjectCommand({ Bucket: bucket, Key: storageKey, Body: options.buffer, ContentType: options.contentType, ContentLength: options.buffer.length }));
  return { storageKey, contentType: options.contentType, contentLength: options.buffer.length };
}

/** Validate actual container signatures; MIME metadata supplied by the uploader is not proof. */
export function isCampusLinkVideoHeaderValid(contentType: string, header: Uint8Array): boolean {
  const bytes = Buffer.from(header);
  if (contentType === 'video/mp4') return bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp';
  if (contentType === 'video/webm') return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  return false;
}

/** Return true only when a pending video object belongs to this exact school member. */
export function isCampusLinkVideoOwnedBy(storageKey: string, organizationId: string, ownerId: string): boolean {
  const prefix = `organizations/${organizationId}/users/${ownerId}/social/videos/`;
  return /^[a-zA-Z0-9_-]+$/.test(organizationId) &&
    /^[a-zA-Z0-9_-]+$/.test(ownerId) &&
    storageKey.startsWith(prefix) && !storageKey.includes('..') && storageKey.length <= 300;
}

/** Verify the uploaded object before allowing it to become a CampusLink post.
 * ownerId is required when publishing a pending upload, but omitted for playback of already-published videos.
 */
export async function verifyCampusLinkVideo(storageKey: string, organizationId: string, ownerId?: string): Promise<{ contentType: string; contentLength: number }> {
  if (!s3Client || !bucket) throw new Error('Le stockage vidéo S3 n’est pas configuré sur le serveur.');
  const organizationPrefix = `organizations/${organizationId}/`;
  const belongsToOrganization = storageKey.startsWith(organizationPrefix) && storageKey.includes('/social/videos/');
  if (!belongsToOrganization || storageKey.includes('..') || storageKey.length > 300 ||
      (ownerId && !isCampusLinkVideoOwnedBy(storageKey, organizationId, ownerId))) {
    throw new Error('Référence de vidéo invalide ou téléversement appartenant à un autre compte.');
  }
  const result = await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: storageKey }));
  const contentType = result.ContentType || '';
  const contentLength = Number(result.ContentLength || 0);
  if (!['video/mp4', 'video/webm'].includes(contentType) || contentLength < 12 || contentLength > 100 * 1024 * 1024) {
    try { await deleteFile(storageKey); } catch (cleanupError) { console.error('CampusLink invalid video cleanup failed:', cleanupError); }
    throw new Error('La vidéo téléversée ne respecte pas les formats ou la taille autorisés.');
  }
  const prefix = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey, Range: 'bytes=0-15' }));
  const header = prefix.Body ? await prefix.Body.transformToByteArray() : new Uint8Array();
  if (!isCampusLinkVideoHeaderValid(contentType, header)) {
    try { await deleteFile(storageKey); } catch (cleanupError) { console.error('CampusLink invalid video signature cleanup failed:', cleanupError); }
    throw new Error('La signature réelle du fichier ne correspond pas au format vidéo annoncé.');
  }

  // Do not trust the browser-provided MIME type or file extension alone.
  const sample = await s3Client.send(new GetObjectCommand({
    Bucket: bucket,
    Key: storageKey,
    Range: 'bytes=0-63',
  }));
  const bytes = sample.Body ? await sample.Body.transformToByteArray() : new Uint8Array();
  const isMp4 = contentType === 'video/mp4'
    && bytes.length >= 12
    && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp';
  const isWebm = contentType === 'video/webm'
    && bytes.length >= 4
    && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (!isMp4 && !isWebm) {
    try { await deleteFile(storageKey); } catch (cleanupError) { console.error('CampusLink invalid video cleanup failed:', cleanupError); }
    throw new Error('Le contenu réel du fichier ne correspond pas au format vidéo annoncé.');
  }
  return { contentType, contentLength };
}

/**
 * Generate a presigned S3 upload URL for large files (direct-to-bucket upload without server memory bloat)
 */
export async function getPresignedUploadUrl(options: {
  fileName: string;
  contentType: string;
  organizationId: string;
  category?: string;
  contentLength: number;
}): Promise<{ uploadUrl: string; storageKey: string; fileUrl: string; method: 'PUT'; storageType: 'S3' | 'LOCAL' }> {
  const fileExt = path.extname(options.fileName || '').toLowerCase();
  const allowedMimeByExtension: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.csv': 'text/csv',
    '.txt': 'text/plain',
  };
  if (!allowedMimeByExtension[fileExt] || options.contentType !== allowedMimeByExtension[fileExt]) {
    throw new Error('Type de fichier ou MIME non autorisé pour le téléversement direct.');
  }
  if (!Number.isInteger(options.contentLength) || options.contentLength < 1 || options.contentLength > 15 * 1024 * 1024) {
    throw new Error('La taille du fichier doit être comprise entre 1 octet et 15 Mo.');
  }
  const sanitizedBase = path.basename(options.fileName, fileExt).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 60);
  const uniqueId = crypto.randomUUID();
  const randomSuffix = crypto.randomBytes(4).toString('hex');
  if (!/^[a-zA-Z0-9_-]+$/.test(options.organizationId)) throw new Error('Identifiant d’établissement invalide pour le stockage.');
  const storageKey = `organizations/${options.organizationId}/files/${uniqueId}/${sanitizedBase}-${randomSuffix}${fileExt}`;

  if (s3Client && bucket) {
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      ContentType: options.contentType,
      ContentLength: options.contentLength,
    });
    // 15-minute presigned upload ticket
    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });
    const fileUrl = `${endpoint?.replace(/\/$/, '')}/${bucket}/${storageKey}`;
    return { uploadUrl, storageKey, fileUrl, method: 'PUT', storageType: 'S3' };
  }

  if (isProduction) {
    throw new Error('Stockage S3 non configuré en production (S3_ACCESS_KEY_ID, S3_BUCKET, S3_ENDPOINT, S3_SECRET_ACCESS_KEY requis).');
  }

  // No local presigned-upload handler exists. Use the regular validated /documents upload in dev/test.
  throw new Error('Le téléversement direct pré-signé nécessite S3 configuré. Utilisez le téléversement sécurisé standard en développement/test.');
}

