import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, Storage } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Bucket } from '@upstash/blob';

export type RemoteStorageProvider = 'APPWRITE' | 'SUPABASE' | 'UPSTASH';
export type StorageProvider = RemoteStorageProvider | 'S3' | 'LOCAL';
export interface StoredObject { provider: StorageProvider; bucket: string; key: string; contentType: string; isPrivate: boolean; organizationId: string; }

const providerName = (process.env.STORAGE_PROVIDER || (process.env.S3_ENDPOINT && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY ? 's3' : 'local')).toUpperCase();
if (!['S3', 'LOCAL', 'APPWRITE', 'SUPABASE', 'UPSTASH'].includes(providerName)) {
  throw new Error(`STORAGE_PROVIDER invalide: ${providerName}. Valeurs autorisées: s3, local, appwrite, supabase, upstash.`);
}
const selectedProvider = providerName as StorageProvider;
const appwriteEndpoint = process.env.APPWRITE_ENDPOINT || 'https://cloud.appwrite.io/v1';
const appwriteProject = process.env.APPWRITE_PROJECT_ID || '';
const appwriteBucket = process.env.APPWRITE_BUCKET_ID || 'school-haiti-media';
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseBucket = process.env.SUPABASE_BUCKET || 'school-haiti-private';
const upstashBucketName = process.env.UPSTASH_BLOB_BUCKET || 'school-haiti-media';

let appwriteStorage: Storage | undefined;
if (process.env.APPWRITE_API_KEY && appwriteProject) {
  const client = new Client().setEndpoint(appwriteEndpoint).setProject(appwriteProject).setKey(process.env.APPWRITE_API_KEY);
  appwriteStorage = new Storage(client);
}
let supabase: SupabaseClient | undefined;
if (supabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  supabase = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
let upstash: Bucket | undefined;
if (process.env.UPSTASH_BLOB_TOKEN) upstash = new Bucket({ token: process.env.UPSTASH_BLOB_TOKEN });

export function getSelectedStorageProvider(): StorageProvider { return selectedProvider; }
export function getStorageProviderStatus() {
  return {
    selected: selectedProvider,
    providers: {
      APPWRITE: { enabled: Boolean(appwriteStorage), bucket: appwriteBucket, private: true, missing: [!appwriteProject && 'APPWRITE_PROJECT_ID', !process.env.APPWRITE_API_KEY && 'APPWRITE_API_KEY'].filter(Boolean) },
      SUPABASE: { enabled: Boolean(supabase), bucket: supabaseBucket, private: true, missing: [!supabaseUrl && 'SUPABASE_URL', !process.env.SUPABASE_SERVICE_ROLE_KEY && 'SUPABASE_SERVICE_ROLE_KEY'].filter(Boolean) },
      UPSTASH: { enabled: Boolean(upstash), bucket: upstashBucketName, private: true, missing: [!process.env.UPSTASH_BLOB_TOKEN && 'UPSTASH_BLOB_TOKEN'].filter(Boolean) },
    },
  };
}
function isStorageObjectMissing(error: any): boolean {
  const status = error?.code ?? error?.status ?? error?.statusCode ?? error?.response?.status;
  return status === 404 || status === '404' || error?.type === 'storage_file_not_found' || error?.code === 'storage_file_not_found';
}

function unavailable(provider: string): never { throw new Error(`Le fournisseur de stockage ${provider} est sélectionné mais non configuré. Vérifiez ses secrets serveur; aucun repli automatique n'est autorisé.`); }

async function removeStorageMetadata(provider: StorageProvider, key: string, organizationId: string): Promise<void> {
  const { client } = await import('../db/index.ts');
  await client.query(
    'DELETE FROM storage_objects WHERE provider = $1 AND object_key = $2 AND organization_id = $3',
    [provider, key, organizationId]
  );
}

export async function assertStorageObjectOwner(provider: StorageProvider, key: string, organizationId: string): Promise<void> {
  if (!organizationId) throw new Error('Fichier introuvable.');
  const { client } = await import('../db/index.ts');
  const result = await client.query(
    'SELECT organization_id FROM storage_objects WHERE provider = $1 AND object_key = $2 LIMIT 1',
    [provider, key]
  );
  if (result.rows?.[0]?.organization_id !== organizationId) {
    throw new Error('Fichier introuvable.');
  }
}

export function encodeStorageReference(provider: StorageProvider, key: string): string { return `storage://${provider.toLowerCase()}/${key}`; }
export function parseStorageReference(reference: string): { provider: StorageProvider; key: string } | null {
  const match = /^storage:\/\/(appwrite|supabase|upstash|s3|local)\/(.+)$/i.exec(reference);
  return match ? { provider: match[1].toUpperCase() as StorageProvider, key: match[2] } : null;
}

export async function putRemoteObject(key: string, buffer: Buffer, contentType: string, organizationId: string): Promise<{ provider: RemoteStorageProvider; bucket: string; key: string; fileUrl: string }> {
  if (selectedProvider === 'APPWRITE') {
    if (!appwriteStorage) unavailable('APPWRITE');
    const fileId = crypto.randomUUID();
    await appwriteStorage.createFile({ bucketId: appwriteBucket, fileId, file: InputFile.fromBuffer(buffer, path.basename(key)), permissions: [] });
    return { provider: 'APPWRITE', bucket: appwriteBucket, key: fileId, fileUrl: encodeStorageReference('APPWRITE', fileId) };
  }
  if (selectedProvider === 'SUPABASE') {
    if (!supabase) unavailable('SUPABASE');
    const { error } = await supabase.storage.from(supabaseBucket).upload(key, buffer, { contentType, upsert: false });
    if (error) throw new Error(`Échec Supabase Storage: ${error.message}`);
    return { provider: 'SUPABASE', bucket: supabaseBucket, key, fileUrl: encodeStorageReference('SUPABASE', key) };
  }
  if (selectedProvider === 'UPSTASH') {
    if (!upstash) unavailable('UPSTASH');
    await upstash.put(key, buffer, { contentType });
    return { provider: 'UPSTASH', bucket: upstashBucketName, key, fileUrl: encodeStorageReference('UPSTASH', key) };
  }
  throw new Error(`Le fournisseur ${selectedProvider} ne relève pas de cette interface distante.`);
}

export async function readRemoteObject(provider: StorageProvider, key: string, organizationId: string): Promise<Buffer> {
  await assertStorageObjectOwner(provider, key, organizationId);
  if (provider === 'APPWRITE') {
    if (!appwriteStorage) unavailable('APPWRITE');
    return Buffer.from(await appwriteStorage.getFileDownload({ bucketId: appwriteBucket, fileId: key }));
  }
  if (provider === 'SUPABASE') {
    if (!supabase) unavailable('SUPABASE');
    const { data, error } = await supabase.storage.from(supabaseBucket).download(key);
    if (error || !data) throw new Error(`Lecture Supabase impossible: ${error?.message || 'fichier absent'}`);
    return Buffer.from(await data.arrayBuffer());
  }
  if (provider === 'UPSTASH') {
    if (!upstash) unavailable('UPSTASH');
    const result = await upstash.get(key);
    if (!result) throw new Error('Fichier Upstash introuvable.');
    return Buffer.from(await new Response(result.body).arrayBuffer());
  }
  throw new Error(`Lecture distante non prise en charge pour ${provider}.`);
}

export async function deleteRemoteObject(provider: StorageProvider, key: string, organizationId: string, allowUntracked = false): Promise<void> {
  if (!allowUntracked) await assertStorageObjectOwner(provider, key, organizationId);
  if (provider === 'APPWRITE') {
    if (!appwriteStorage) unavailable('APPWRITE');
    try { await appwriteStorage.deleteFile({ bucketId: appwriteBucket, fileId: key }); } catch (error) { if (!isStorageObjectMissing(error)) throw error; }
    await removeStorageMetadata('APPWRITE', key, organizationId); return;
  }
  if (provider === 'SUPABASE') {
    if (!supabase) unavailable('SUPABASE');
    const { error } = await supabase.storage.from(supabaseBucket).remove([key]);
    if (error && !isStorageObjectMissing(error)) throw new Error(`Suppression Supabase impossible: ${error.message}`);
    await removeStorageMetadata('SUPABASE', key, organizationId); return;
  }
  if (provider === 'UPSTASH') {
    if (!upstash) unavailable('UPSTASH');
    await upstash.del(key); await removeStorageMetadata('UPSTASH', key, organizationId); return;
  }
  throw new Error(`Suppression distante non prise en charge pour ${provider}.`);
}

export async function getRemoteDownload(provider: StorageProvider, key: string, downloadAs: string | undefined, organizationId: string): Promise<{ type: 'REDIRECT'; target: string } | { type: 'FILE'; target: string; temporary?: boolean }> {
  await assertStorageObjectOwner(provider, key, organizationId);
  if (provider === 'SUPABASE') {
    if (!supabase) unavailable('SUPABASE');
    const { data, error } = await supabase.storage.from(supabaseBucket).createSignedUrl(key, 300, downloadAs ? { download: downloadAs } : undefined);
    if (error || !data?.signedUrl) throw new Error(`URL Supabase indisponible: ${error?.message || 'erreur inconnue'}`);
    return { type: 'REDIRECT', target: data.signedUrl };
  }
  if (provider === 'UPSTASH') {
    if (!upstash) unavailable('UPSTASH');
    const signed = await upstash.signedReadUrl(key, downloadAs ? { downloadAs } : undefined);
    return { type: 'REDIRECT', target: signed.url };
  }
  if (provider === 'APPWRITE') {
    // Appwrite's Node SDK returns file bytes, not a signed URL. Stream through a short-lived
    // server temp file; the authenticated School Haïti route remains the authorization boundary.
    const bytes = await readRemoteObject(provider, key, organizationId);
    const filePath = path.join(os.tmpdir(), `school-haiti-${crypto.randomUUID()}`);
    await fs.writeFile(filePath, bytes, { mode: 0o600 });
    return { type: 'FILE', target: filePath, temporary: true };
  }
  throw new Error(`Téléchargement non pris en charge pour ${provider}.`);
}

export async function persistStorageMetadata(record: StoredObject): Promise<void> {
  const { client } = await import('../db/index.ts');
  // The versioned migration owns the schema; uploads must never execute DDL.
  await client.query(`INSERT INTO storage_objects (id, provider, bucket, object_key, content_type, is_private, organization_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (provider,bucket,object_key) DO NOTHING`,
    [crypto.randomUUID(), record.provider, record.bucket, record.key, record.contentType, record.isPrivate, record.organizationId]);
}
