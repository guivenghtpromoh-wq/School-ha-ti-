import { describe, it, expect } from 'vitest';
import { uploadFile, getLocalFilePath } from '../../src/server/storage.ts';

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
});
