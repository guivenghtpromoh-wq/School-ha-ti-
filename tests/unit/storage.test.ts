import { describe, it, expect } from 'vitest';
import { uploadFile, getLocalFilePath, getPresignedUploadUrl, getDocumentDownload, isLocalStorageReference } from '../../src/server/storage.ts';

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


  it('classifies local fallback references separately from S3 object keys', () => {
    expect(isLocalStorageReference('/api/documents/local/org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('organizations/org_1/files/report.pdf')).toBe(false);
    expect(isLocalStorageReference('https://storage.example.test/bucket/organizations/org_1/report.pdf')).toBe(false);
  });

  it('rejects a document object key owned by another school before signing', async () => {
    await expect(getDocumentDownload(
      'organizations/org_other_456/files/private/report.pdf',
      'org_test_123',
    )).rejects.toThrow('Le fichier ne correspond pas au périmètre de cet établissement.');
  });

  it('rejects a local document filename owned by another school', async () => {
    await expect(getDocumentDownload(
      '/api/documents/local/org_other_456_report-123.pdf',
      'org_test_123',
    )).rejects.toThrow('Le fichier local ne correspond pas à cet établissement.');
  });

  it('rejects traversal segments in a tenant document object key', async () => {
    await expect(getDocumentDownload(
      'organizations/org_test_123/files/../org_other_456/private.pdf',
      'org_test_123',
    )).rejects.toThrow('Le fichier ne correspond pas au périmètre de cet établissement.');
  });

  it('requires the social video object to belong to the specified school', async () => {
    await expect(getDocumentDownload(
      'organizations/org_other_456/social/videos/video.mp4',
      'org_test_123',
      'social/videos',
    )).rejects.toThrow('Le fichier ne correspond pas au périmètre de cet établissement.');
  });

});
