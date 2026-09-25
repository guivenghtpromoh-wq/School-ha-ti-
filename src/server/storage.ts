import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const endpoint = process.env.S3_ENDPOINT;
const region = process.env.S3_REGION || 'us-west-2';
const bucket = process.env.S3_BUCKET || 'school-haiti-bucket';
const accessKeyId = process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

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
    console.warn('Failed to initialize S3Client:', err);
  }
}

const LOCAL_STORAGE_DIR = path.resolve(process.cwd(), 'data/uploads');
if (!fs.existsSync(LOCAL_STORAGE_DIR)) {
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
 * Upload a document or asset to S3 (Supabase Storage) with resilient local fallback.
 */
export async function uploadFile(options: UploadOptions): Promise<UploadResult> {
  const fileExt = path.extname(options.fileName) || '';
  const sanitizedBaseName = path.basename(options.fileName, fileExt).replace(/[^a-zA-Z0-9_-]/g, '_');
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storageKey = `${options.organizationId}/${options.category || 'documents'}/${sanitizedBaseName}-${uniqueSuffix}${fileExt}`;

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
      console.warn('S3 upload unavailable, falling back to secure local storage:', s3Err?.message || s3Err);
    }
  }

  // Resilient Local Storage Fallback
  const localFileName = `${options.organizationId}_${sanitizedBaseName}-${uniqueSuffix}${fileExt}`;
  const localFilePath = path.join(LOCAL_STORAGE_DIR, localFileName);
  await fs.promises.writeFile(localFilePath, options.buffer);

  const fileUrl = `/api/files/${encodeURIComponent(localFileName)}`;
  return {
    fileUrl,
    storageKey: localFileName,
    storageType: 'LOCAL',
  };
}

/**
 * Generate a download/view URL for an existing file
 */
export async function getFileUrl(storageKey: string): Promise<string> {
  if (s3Client && bucket && !storageKey.includes('/') === false) {
    try {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      });
      return await getSignedUrl(s3Client, command, { expiresIn: 3600 });
    } catch (err) {
      console.warn('Failed to sign S3 URL:', err);
    }
  }

  return `/api/files/${encodeURIComponent(storageKey)}`;
}

export function getLocalFilePath(fileName: string): string | null {
  const safeName = path.basename(fileName);
  const fullPath = path.join(LOCAL_STORAGE_DIR, safeName);
  if (fs.existsSync(fullPath)) {
    return fullPath;
  }
  return null;
}
