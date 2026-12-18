import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';

const mocks = vi.hoisted(() => ({
  appwriteCreate: vi.fn(),
  appwriteDelete: vi.fn(),
  appwriteDownload: vi.fn(),
  supabaseUpload: vi.fn(),
  supabaseRemove: vi.fn(),
  supabaseDownload: vi.fn(),
  supabaseSigned: vi.fn(),
  upstashPut: vi.fn(),
  upstashDel: vi.fn(),
  upstashGet: vi.fn(),
  upstashSigned: vi.fn(),
  query: vi.fn(),
  inputFile: vi.fn((buffer: Buffer, name: string) => ({ buffer, name })),
}));

vi.mock('node-appwrite', () => ({
  Client: class {
    setEndpoint() { return this; }
    setProject() { return this; }
    setKey() { return this; }
  },
  Storage: class {
    createFile = mocks.appwriteCreate;
    deleteFile = mocks.appwriteDelete;
    getFileDownload = mocks.appwriteDownload;
  },
}));

vi.mock('node-appwrite/file', () => ({
  InputFile: { fromBuffer: mocks.inputFile },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    storage: {
      from: vi.fn(() => ({
        upload: mocks.supabaseUpload,
        remove: mocks.supabaseRemove,
        download: mocks.supabaseDownload,
        createSignedUrl: mocks.supabaseSigned,
      })),
    },
  })),
}));

vi.mock('@upstash/blob', () => ({
  Bucket: class {
    put = mocks.upstashPut;
    del = mocks.upstashDel;
    get = mocks.upstashGet;
    signedReadUrl = mocks.upstashSigned;
  },
}));

vi.mock('../../src/db/index.ts', () => ({
  client: { query: mocks.query },
}));

const envKeys = [
  'STORAGE_PROVIDER',
  'APPWRITE_ENDPOINT',
  'APPWRITE_PROJECT_ID',
  'APPWRITE_API_KEY',
  'APPWRITE_BUCKET_ID',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_BUCKET',
  'UPSTASH_BLOB_TOKEN',
  'UPSTASH_BLOB_BUCKET',
];

async function loadProvider(provider: 'APPWRITE' | 'SUPABASE' | 'UPSTASH') {
  vi.resetModules();
  for (const key of envKeys) delete process.env[key];
  process.env.STORAGE_PROVIDER = provider.toLowerCase();
  if (provider === 'APPWRITE') {
    process.env.APPWRITE_PROJECT_ID = 'test-project';
    process.env.APPWRITE_API_KEY = 'test-api-key';
  }
  if (provider === 'SUPABASE') {
    process.env.SUPABASE_URL = 'https://supabase.example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  }
  if (provider === 'UPSTASH') process.env.UPSTASH_BLOB_TOKEN = 'test-upstash-token';
  return import('../../src/server/storage-providers.ts');
}

describe('Remote storage provider adapters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('SELECT organization_id')) return { rows: [{ organization_id: 'org_school_a' }] };
      return { rows: [] };
    });
    mocks.appwriteCreate.mockResolvedValue({});
    mocks.appwriteDelete.mockResolvedValue({});
    mocks.appwriteDownload.mockResolvedValue(Buffer.from('appwrite-file'));
    mocks.supabaseUpload.mockResolvedValue({ error: null });
    mocks.supabaseRemove.mockResolvedValue({ error: null });
    mocks.supabaseSigned.mockResolvedValue({ data: { signedUrl: 'https://signed.example.test/file' }, error: null });
    mocks.upstashPut.mockResolvedValue({});
    mocks.upstashDel.mockResolvedValue({});
    mocks.upstashSigned.mockResolvedValue({ url: 'https://signed.example.test/upstash-file' });
  });

  afterEach(() => {
    for (const key of envKeys) delete process.env[key];
  });

  it('uploads to Appwrite and returns a private provider reference', async () => {
    const storage = await loadProvider('APPWRITE');
    const result = await storage.putRemoteObject('orgs/org_school_a/report.pdf', Buffer.from('pdf'), 'application/pdf', 'org_school_a');
    expect(mocks.appwriteCreate).toHaveBeenCalledOnce();
    expect(result.provider).toBe('APPWRITE');
    expect(result.fileUrl).toMatch(/^storage:\/\/appwrite\//);
  });

  it('uploads to Supabase without enabling public access', async () => {
    const storage = await loadProvider('SUPABASE');
    const result = await storage.putRemoteObject('organizations/org_school_a/report.pdf', Buffer.from('pdf'), 'application/pdf', 'org_school_a');
    expect(mocks.supabaseUpload).toHaveBeenCalledWith('organizations/org_school_a/report.pdf', expect.any(Buffer), { contentType: 'application/pdf', upsert: false });
    expect(result.provider).toBe('SUPABASE');
  });

  it('uploads to Upstash Blob', async () => {
    const storage = await loadProvider('UPSTASH');
    const result = await storage.putRemoteObject('organizations/org_school_a/report.pdf', Buffer.from('pdf'), 'application/pdf', 'org_school_a');
    expect(mocks.upstashPut).toHaveBeenCalledOnce();
    expect(result.provider).toBe('UPSTASH');
  });

  it('deletes Appwrite objects and their tenant metadata', async () => {
    const storage = await loadProvider('APPWRITE');
    await storage.deleteRemoteObject('APPWRITE', 'file-a', 'org_school_a');
    expect(mocks.appwriteDelete).toHaveBeenCalledOnce();
    expect(mocks.query).toHaveBeenLastCalledWith(
      'DELETE FROM storage_objects WHERE provider = $1 AND object_key = $2 AND organization_id = $3',
      ['APPWRITE', 'file-a', 'org_school_a'],
    );
  });

  it('cleans stale Appwrite metadata when the remote object is already missing', async () => {
    mocks.appwriteDelete.mockRejectedValueOnce({ code: 404 });
    const storage = await loadProvider('APPWRITE');
    await expect(storage.deleteRemoteObject('APPWRITE', 'missing-file', 'org_school_a')).resolves.toBeUndefined();
    expect(mocks.query).toHaveBeenLastCalledWith(
      'DELETE FROM storage_objects WHERE provider = $1 AND object_key = $2 AND organization_id = $3',
      ['APPWRITE', 'missing-file', 'org_school_a'],
    );
  });

  it('deletes Supabase objects and treats an already missing object as idempotent', async () => {
    mocks.supabaseRemove.mockResolvedValueOnce({ error: { statusCode: '404', message: 'not found' } });
    const storage = await loadProvider('SUPABASE');
    await expect(storage.deleteRemoteObject('SUPABASE', 'organizations/org_school_a/file.pdf', 'org_school_a')).resolves.toBeUndefined();
    expect(mocks.supabaseRemove).toHaveBeenCalledWith(['organizations/org_school_a/file.pdf']);
    expect(mocks.query).toHaveBeenLastCalledWith(
      'DELETE FROM storage_objects WHERE provider = $1 AND object_key = $2 AND organization_id = $3',
      ['SUPABASE', 'organizations/org_school_a/file.pdf', 'org_school_a'],
    );
  });

  it('deletes Upstash objects and their tenant metadata', async () => {
    const storage = await loadProvider('UPSTASH');
    await storage.deleteRemoteObject('UPSTASH', 'organizations/org_school_a/file.pdf', 'org_school_a');
    expect(mocks.upstashDel).toHaveBeenCalledWith('organizations/org_school_a/file.pdf');
    expect(mocks.query).toHaveBeenLastCalledWith(
      'DELETE FROM storage_objects WHERE provider = $1 AND object_key = $2 AND organization_id = $3',
      ['UPSTASH', 'organizations/org_school_a/file.pdf', 'org_school_a'],
    );
  });

  it('creates short-lived Supabase download URLs only after tenant ownership checks', async () => {
    const storage = await loadProvider('SUPABASE');
    const result = await storage.getRemoteDownload('SUPABASE', 'organizations/org_school_a/file.pdf', 'report.pdf', 'org_school_a');
    expect(result).toEqual({ type: 'REDIRECT', target: 'https://signed.example.test/file' });
    expect(mocks.supabaseSigned).toHaveBeenCalledWith('organizations/org_school_a/file.pdf', 300, { download: 'report.pdf' });
    expect(mocks.query).toHaveBeenCalledWith(
      'SELECT organization_id FROM storage_objects WHERE provider = $1 AND object_key = $2 LIMIT 1',
      ['SUPABASE', 'organizations/org_school_a/file.pdf'],
    );
  });

  it('creates short-lived Upstash download URLs only after tenant ownership checks', async () => {
    const storage = await loadProvider('UPSTASH');
    const result = await storage.getRemoteDownload('UPSTASH', 'organizations/org_school_a/file.pdf', undefined, 'org_school_a');
    expect(result).toEqual({ type: 'REDIRECT', target: 'https://signed.example.test/upstash-file' });
    expect(mocks.upstashSigned).toHaveBeenCalledWith('organizations/org_school_a/file.pdf', undefined);
  });

  it('streams Appwrite downloads through a private temporary file', async () => {
    const storage = await loadProvider('APPWRITE');
    const result = await storage.getRemoteDownload('APPWRITE', 'file-a', undefined, 'org_school_a');
    expect(result.type).toBe('FILE');
    if (result.type !== 'FILE') throw new Error('Expected a temporary file result');
    expect(result.temporary).toBe(true);
    await expect(fs.readFile(result.target, 'utf8')).resolves.toBe('appwrite-file');
    await fs.unlink(result.target);
  });

  it('blocks cross-school Appwrite downloads before fetching remote bytes', async () => {
    mocks.query.mockResolvedValue({ rows: [{ organization_id: 'org_school_b' }] });
    const storage = await loadProvider('APPWRITE');
    await expect(storage.getRemoteDownload('APPWRITE', 'file-owned-by-b', undefined, 'org_school_a'))
      .rejects.toThrow('Fichier introuvable.');
    expect(mocks.appwriteDownload).not.toHaveBeenCalled();
  });

  it('blocks cross-school Supabase signed URLs before calling the provider', async () => {
    mocks.query.mockResolvedValue({ rows: [{ organization_id: 'org_school_b' }] });
    const storage = await loadProvider('SUPABASE');
    await expect(storage.getRemoteDownload('SUPABASE', 'organizations/org_school_b/file.pdf', undefined, 'org_school_a'))
      .rejects.toThrow('Fichier introuvable.');
    expect(mocks.supabaseSigned).not.toHaveBeenCalled();
  });

  it('blocks cross-school Upstash signed URLs before calling the provider', async () => {
    mocks.query.mockResolvedValue({ rows: [{ organization_id: 'org_school_b' }] });
    const storage = await loadProvider('UPSTASH');
    await expect(storage.getRemoteDownload('UPSTASH', 'organizations/org_school_b/file.pdf', undefined, 'org_school_a'))
      .rejects.toThrow('Fichier introuvable.');
    expect(mocks.upstashSigned).not.toHaveBeenCalled();
  });

  it('does not remove metadata when a provider reports a non-missing deletion error', async () => {
    mocks.upstashDel.mockRejectedValueOnce(new Error('provider unavailable'));
    const storage = await loadProvider('UPSTASH');
    await expect(storage.deleteRemoteObject('UPSTASH', 'file-a', 'org_school_a')).rejects.toThrow('provider unavailable');
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
});
