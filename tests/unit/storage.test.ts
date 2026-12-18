import { describe, it, expect } from 'vitest';
import {
  uploadFile, deleteFile, getLocalFilePath, getPresignedUploadUrl, isLocalStorageReference,
} from '../../src/server/storage.ts';
import { encodeStorageReference, parseStorageReference, getStorageProviderStatus } from '../../src/server/storage-providers.ts';

describe('Resilient Storage Subsystem', () => {
  it('should upload a buffer file and return a valid access URL', async () => {
    const testContent = Buffer.from('Official Academic Report Content for Testing');
    const result = await uploadFile({
      fileName: 'bulletin-trimestre1.pdf',
      buffer: testContent,
      contentType: 'application/pdf',
      organizationId: 'org_test_123',
      category: 'BULLETIN',
    });

    expect(result).toHaveProperty('fileUrl');
    expect(result).toHaveProperty('storageKey');
    expect(['S3', 'LOCAL']).toContain(result.storageType);

    if (result.storageType === 'LOCAL') {
      const filePath = getLocalFilePath(result.storageKey);
      expect(filePath).not.toBeNull();
      await deleteFile(result.fileUrl, 'org_test_123');
      expect(getLocalFilePath(result.storageKey)).toBeNull();
    }
  });
  it('rejects unsupported MIME types for direct uploads', async () => {
    await expect(getPresignedUploadUrl({
      fileName: 'payload.exe',
      contentType: 'application/octet-stream',
      organizationId: 'org_test_123',
      contentLength: 1024,
    })).rejects.toThrow('Type de fichier ou MIME non autorisé');
  });

  it('rejects oversized direct uploads before signing', async () => {
    await expect(getPresignedUploadUrl({
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      organizationId: 'org_test_123',
      contentLength: 15 * 1024 * 1024 + 1,
    })).rejects.toThrow('La taille du fichier');
  });


  it('encodes and parses provider references without losing nested object keys', () => {
    const ref = encodeStorageReference('SUPABASE', 'organizations/org_1/files/report.pdf');
    expect(ref).toBe('storage://supabase/organizations/org_1/files/report.pdf');
    expect(parseStorageReference(ref)).toEqual({ provider: 'SUPABASE', key: 'organizations/org_1/files/report.pdf' });
    expect(parseStorageReference('storage://supabase/organizations/org_1/files/report%20final.pdf')).toEqual({
      provider: 'SUPABASE',
      key: 'organizations/org_1/files/report%20final.pdf',
    });
    expect(parseStorageReference('storage://supabase/%')).toEqual({ provider: 'SUPABASE', key: '%' });
    expect(parseStorageReference('https://example.test/file.pdf')).toBeNull();
  });

  it('reports configured provider state without exposing credentials', () => {
    const status = getStorageProviderStatus();
    expect(status).toHaveProperty('selected');
    expect(status.providers).toHaveProperty('APPWRITE');
    expect(status.providers).toHaveProperty('SUPABASE');
    expect(status.providers).toHaveProperty('UPSTASH');
    expect(status.providers.APPWRITE).not.toHaveProperty('apiKey');
    expect(status.providers.SUPABASE).not.toHaveProperty('serviceRoleKey');
    expect(status.providers.UPSTASH).not.toHaveProperty('token');
  });

  it('classifies local fallback references separately from S3 object keys', () => {
    expect(isLocalStorageReference('/api/documents/local/org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('organizations/org_1/files/report.pdf')).toBe(false);
    expect(isLocalStorageReference('https://storage.example.test/bucket/organizations/org_1/report.pdf')).toBe(false);
  });

});
