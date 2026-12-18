import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));
vi.mock('../../src/db/index.ts', () => ({ client: { query: queryMock } }));

import { assertStorageObjectOwner } from '../../src/server/storage-providers.ts';

describe('Storage object tenant ownership', () => {
  beforeEach(() => queryMock.mockReset());

  it('allows access only when metadata belongs to the requesting school', async () => {
    queryMock.mockResolvedValue({ rows: [{ organization_id: 'org_school_a' }] });
    await expect(assertStorageObjectOwner('APPWRITE', 'file-a', 'org_school_a')).resolves.toBeUndefined();
    expect(queryMock).toHaveBeenCalledWith(
      'SELECT organization_id FROM storage_objects WHERE provider = $1 AND object_key = $2 LIMIT 1',
      ['APPWRITE', 'file-a'],
    );
  });

  it('rejects a remote object owned by another school', async () => {
    queryMock.mockResolvedValue({ rows: [{ organization_id: 'org_school_b' }] });
    await expect(assertStorageObjectOwner('APPWRITE', 'file-b', 'org_school_a')).rejects.toThrow('Fichier introuvable.');
  });

  it('rejects remote objects without ownership metadata', async () => {
    queryMock.mockResolvedValue({ rows: [] });
    await expect(assertStorageObjectOwner('SUPABASE', 'missing-key', 'org_school_a')).rejects.toThrow('Fichier introuvable.');
  });
});
