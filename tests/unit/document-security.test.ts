import { describe, expect, it } from 'vitest';
import { isSensitiveDocumentCategory } from '../../src/server/document-security.ts';

describe('isSensitiveDocumentCategory', () => {
  it.each([
    'MEDICAL',
    'HEALTH',
    'SANTE',
    'SANTÉ',
    'DOSSIER_SANTÉ',
    'DISCIPLINE',
    'DISCIPLINARY',
    'DOSSIER_DISCIPLINAIRE',
  ])('blocks sensitive category %s', (category) => {
    expect(isSensitiveDocumentCategory(category)).toBe(true);
  });

  it.each(['CERTIFICAT', 'BULLETIN', 'REGLEMENT', 'CONTRAT', 'ADMINISTRATIF', '', null])(
    'allows ordinary category %s',
    (category) => {
      expect(isSensitiveDocumentCategory(category)).toBe(false);
    },
  );
});
