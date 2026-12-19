import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { deleteRemoteObject, getRemoteDownload, getSelectedStorageProvider, parseStorageReference, persistStorageMetadata, putRemoteObject, readRemoteObject, type StorageProvider } from './storage-providers.ts';

const isProduction = process.env.NODE_ENV === 'production';
const endpoint = process.env.S3_ENDPOINT;
const region = process.env.S3_REGION || (endpoint?.includes('s3.filebase.io') ? 'auto' : 'us-west-2');
const bucket = process.env.S3_BUCKET || (isProduction ? '' : 'school-haiti-bucket');
const accessKeyId = process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
const forcePathStyle = process.env.S3_FORCE_PATH_STYLE !== 'false';
const getObjectBaseUrl = () => {
  if (!endpoint) return '';
  const base = endpoint.replace(/\/$/, '');
  if (forcePathStyle) return `${base}/${bucket}`;
  const parsed = new URL(base);
  return `${parsed.protocol}//${bucket}.${parsed.host}`;
};

if (isProduction && getSelectedStorageProvider() === 'S3' && (!endpoint || !accessKeyId || !secretAccessKey || !bucket)) {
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
      forcePathStyle,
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
  storageType: StorageProvider;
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

  // Explicit provider selection: a missing credential is a hard error, never a fallback.
  const selectedProvider = getSelectedStorageProvider();
  if (['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(selectedProvider)) {
    const stored = await putRemoteObject(storageKey, options.buffer, options.contentType, options.organizationId);
    try {
      await persistStorageMetadata({ provider: stored.provider, bucket: stored.bucket, key: stored.key, contentType: options.contentType, isPrivate: true, organizationId: options.organizationId });
    } catch (metadataError) {
      try {
        await deleteRemoteObject(stored.provider, stored.key, options.organizationId, true);
      } catch (cleanupError: any) {
        console.error('[STORAGE_UPLOAD_ROLLBACK_FAILED]', {
          provider: stored.provider,
          organizationId: options.organizationId,
          errorName: cleanupError?.name || 'UnknownError',
        });
      }
      throw metadataError;
    }
    return { fileUrl: stored.fileUrl, storageKey: stored.key, storageType: stored.provider };
  }
  if (isProduction && selectedProvider === 'LOCAL') {
    throw new Error('Le stockage local est interdit en production. Configurez un fournisseur distant explicitement.');
  }
  if (selectedProvider === 'S3' && isProduction && (!s3Client || !bucket)) {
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
      const fileUrl = `${getObjectBaseUrl()}/${storageKey}`;
      return {
        fileUrl,
        storageKey,
        storageType: 'S3',
      };
    } catch (s3Err: any) {
      // Keep credentials and signed headers out of logs; record only actionable S3 diagnostics.
      const s3Details = {
        operation: 'PutObject',
        errorName: s3Err?.name || 'UnknownError',
        errorMessage: typeof s3Err?.message === 'string' ? s3Err.message.slice(0, 500) : 'No message',
        errorCode: s3Err?.Code || s3Err?.code || s3Err?.name || null,
        httpStatusCode: s3Err?.$metadata?.httpStatusCode || null,
        requestId: s3Err?.$metadata?.requestId || null,
        extendedRequestId: s3Err?.$metadata?.extendedRequestId || null,
        endpointHost: (() => { try { return endpoint ? new URL(endpoint).host : null; } catch { return 'invalid-endpoint'; } })(),
        bucketConfigured: Boolean(bucket),
        region,
      };
      console.error('[STORAGE] S3 PutObject failed', s3Details);
      if (isProduction) {
        // Never write student records or documents to local disk as an implicit production fallback.
        throw new Error('Échec de l’upload S3 en production; aucun repli local autorisé.', { cause: s3Err });
      }
      console.warn('S3 upload unavailable, falling back to local storage in development/test:', s3Details);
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
export async function deleteFile(storageKeyOrUrl: string, organizationId: string): Promise<void> {
  if (!organizationId) throw new Error('Identifiant d’établissement requis pour supprimer un fichier.');
  const remoteRef = parseStorageReference(storageKeyOrUrl);
  if (remoteRef && ['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(remoteRef.provider)) {
    await deleteRemoteObject(remoteRef.provider, remoteRef.key, organizationId);
    return;
  }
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

    if (!key.startsWith(`organizations/${organizationId}/files/`)) throw new Error('Fichier introuvable.');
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

  const fileName = getLocalStorageFileName(storageKeyOrUrl);
  if (!fileName || !fileName.startsWith(`${organizationId}_`)) throw new Error('Fichier introuvable.');
  const localPath = getLocalFilePath(fileName);
  if (localPath && fs.existsSync(localPath)) {
    await fs.promises.unlink(localPath);
  }
}

/**
 * Generate a secure download/view URL or file path for an existing document.
 * In production or with S3, generates a short-lived presigned URL (5 min max).
 */
export async function getDocumentDownload(fileUrlOrKey: string, downloadFileName: string | undefined, organizationId: string): Promise<{ type: 'REDIRECT'; target: string } | { type: 'FILE'; target: string; temporary?: boolean }> {
  if (!organizationId) throw new Error('Identifiant d’établissement requis pour télécharger un fichier.');
  const remoteRef = parseStorageReference(fileUrlOrKey);
  if (remoteRef && ['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(remoteRef.provider)) {
    return getRemoteDownload(remoteRef.provider, remoteRef.key, downloadFileName, organizationId);
  }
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

    if (!key.startsWith(`organizations/${organizationId}/files/`)) throw new Error('Fichier introuvable.');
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

  // Check local file (dev/test only). Local URLs encode the filename;
  // decode only this application-owned route and reject path-like values.
  const fileName = getLocalStorageFileName(fileUrlOrKey);
  if (!fileName || !fileName.startsWith(`${organizationId}_`)) throw new Error('Fichier introuvable.');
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
export async function readStoredFile(storageKey: string, storageType: StorageProvider, organizationId: string): Promise<Buffer> {
  if (!organizationId) throw new Error('Identifiant d’établissement requis pour lire un fichier.');
  const remoteRef = parseStorageReference(storageKey);
  if (remoteRef && ['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(remoteRef.provider)) return readRemoteObject(remoteRef.provider, remoteRef.key, organizationId);
  if (storageType === 'APPWRITE' || storageType === 'SUPABASE' || storageType === 'UPSTASH') return readRemoteObject(storageType, storageKey, organizationId);
  if (storageType === 'LOCAL') {
    if (isProduction) throw new Error('Le stockage local privé est désactivé en production.');
    if (!storageKey.startsWith(`${organizationId}_`)) throw new Error('Fichier introuvable.');
    const filePath = getLocalFilePath(storageKey);
    if (!filePath) throw new Error('Fichier introuvable.');
    return await fs.promises.readFile(filePath);
  }
  if (!s3Client || !bucket) throw new Error('Stockage S3 non configuré.');
  if (!storageKey.startsWith(`organizations/${organizationId}/files/`)) throw new Error('Fichier introuvable.');
  const result = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
  const body: any = result.Body;
  if (!body) throw new Error('Lecture du fichier impossible.');
  if (typeof body.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function getFileUrl(storageKey: string, organizationId: string): Promise<string> {
  if (!organizationId) throw new Error('Identifiant d’établissement requis pour accéder à un fichier.');
  const remoteRef = parseStorageReference(storageKey);
  if (remoteRef && ['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(remoteRef.provider)) {
    const result = await getRemoteDownload(remoteRef.provider, remoteRef.key, undefined, organizationId);
    return result.target;
  }
  if (s3Client && bucket && storageKey.startsWith(`organizations/${organizationId}/files/`)) {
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

  if (!storageKey.startsWith(`${organizationId}_`)) throw new Error('Fichier introuvable.');
  return `/api/documents/local/${encodeURIComponent(storageKey)}`;
}

function getLocalStorageFileName(fileUrlOrKey: string): string | null {
  const localPrefix = '/api/documents/local/';
  let candidate = fileUrlOrKey;
  if (candidate.startsWith(localPrefix)) {
    try {
      candidate = decodeURIComponent(candidate.slice(localPrefix.length));
    } catch {
      return null;
    }
  }
  // A local object is always stored as a single generated filename. Reject
  // encoded separators and traversal rather than silently reducing a path.
  if (!candidate || candidate.includes('/') || candidate.includes('\\') ||
      candidate === '.' || candidate === '..' || path.basename(candidate) !== candidate) {
    return null;
  }
  return candidate;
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
 * Generate a presigned S3 upload URL for large files (direct-to-bucket upload without server memory bloat)
 */
export async function getPresignedUploadUrl(options: {
  fileName: string;
  contentType: string;
  organizationId: string;
  category?: string;
  contentLength: number;
}): Promise<{ uploadUrl: string; storageKey: string; fileUrl: string; method: 'PUT'; storageType: StorageProvider }> {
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

  if (['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(getSelectedStorageProvider())) {
    throw new Error('Le téléversement direct est disponible uniquement via un flux serveur validé; utilisez uploadFile.');
  }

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

