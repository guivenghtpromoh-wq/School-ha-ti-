import { describe, it, expect } from 'vitest';
import {
  uploadFile, getLocalFilePath, getPresignedUploadUrl, isLocalStorageReference,
  createCampusLinkVideoUpload, uploadCampusLinkVideo, isCampusLinkVideoOwnedBy, isCampusLinkVideoHeaderValid,
} from '../../src/server/storage.ts';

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


  it('enforces CampusLink video extension, declared size and real container signature', async () => {
    await expect(createCampusLinkVideoUpload({
      ownerId: 'usr_test_owner',
      fileName: 'payload.exe',
      contentType: 'video/mp4',
      organizationId: 'org_test_123',
      contentLength: 1024,
    })).rejects.toThrow('Format vidéo non autorisé');

    await expect(createCampusLinkVideoUpload({
      ownerId: 'usr_test_owner',
      fileName: 'large.mp4',
      contentType: 'video/mp4',
      organizationId: 'org_test_123',
      contentLength: 100 * 1024 * 1024 + 1,
    })).rejects.toThrow('100 Mo');

    await expect(uploadCampusLinkVideo({
      ownerId: 'usr_test_owner',
      fileName: 'fake.mp4',
      contentType: 'video/mp4',
      organizationId: 'org_test_123',
      buffer: Buffer.from('not a valid MP4 container'),
    })).rejects.toThrow('ne correspond pas à une vidéo MP4 ou WebM valide');
  });

  it('validates actual MP4 and WebM container signatures, not just MIME labels', () => {
    const mp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42]);
    expect(isCampusLinkVideoHeaderValid('video/mp4', mp4)).toBe(true);
    expect(isCampusLinkVideoHeaderValid('video/webm', webm)).toBe(true);
    expect(isCampusLinkVideoHeaderValid('video/mp4', Buffer.from('not mp4 file'))).toBe(false);
    expect(isCampusLinkVideoHeaderValid('video/webm', mp4)).toBe(false);
    expect(isCampusLinkVideoHeaderValid('application/pdf', mp4)).toBe(false);
  });

  it('binds pending video objects to the exact school member who uploaded them', () => {
    const ownKey = 'organizations/org_1/users/user_1/social/videos/video-1.mp4';
    expect(isCampusLinkVideoOwnedBy(ownKey, 'org_1', 'user_1')).toBe(true);
    expect(isCampusLinkVideoOwnedBy(ownKey, 'org_1', 'user_2')).toBe(false);
    expect(isCampusLinkVideoOwnedBy(ownKey, 'org_2', 'user_1')).toBe(false);
    expect(isCampusLinkVideoOwnedBy('organizations/org_1/social/videos/legacy.mp4', 'org_1', 'user_1')).toBe(false);
    expect(isCampusLinkVideoOwnedBy('organizations/org_1/users/user_1/social/videos/../other/video.mp4', 'org_1', 'user_1')).toBe(false);
    expect(isCampusLinkVideoOwnedBy('organizations/org_1/users/user_1/social/videos/video-1.mp4/../../other', 'org_1', 'user_1')).toBe(false);
  });

  it('classifies local fallback references separately from S3 object keys', () => {
    expect(isLocalStorageReference('/api/documents/local/org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('org_1_report-123.pdf')).toBe(true);
    expect(isLocalStorageReference('organizations/org_1/files/report.pdf')).toBe(false);
    expect(isLocalStorageReference('https://storage.example.test/bucket/organizations/org_1/report.pdf')).toBe(false);
  });

});
