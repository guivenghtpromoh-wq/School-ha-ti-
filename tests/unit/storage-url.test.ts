import { describe, expect, it } from 'vitest';
import { buildS3ObjectBaseUrl } from '../../src/server/storage-url.ts';

describe('buildS3ObjectBaseUrl', () => {
  it('builds path-style URLs and removes trailing slashes', () => {
    expect(buildS3ObjectBaseUrl('https://s3.example.test///', 'school-files', true))
      .toBe('https://s3.example.test/school-files');
  });

  it('builds virtual-host-style URLs', () => {
    expect(buildS3ObjectBaseUrl('https://s3.example.test/', 'school-files', false))
      .toBe('https://school-files.s3.example.test');
  });

  it('returns an empty base when no endpoint is configured', () => {
    expect(buildS3ObjectBaseUrl(undefined, 'school-files', true)).toBe('');
  });
});
