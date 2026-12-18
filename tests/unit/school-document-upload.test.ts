import { describe, expect, it } from 'vitest';
import {
  SCHOOL_DOCUMENT_MAX_BYTES,
  validateSchoolDocumentSelection,
} from '../../src/utils/schoolDocumentUpload';

describe('school document selection validation', () => {
  it('accepts supported PDF and office files within the safe request budget', () => {
    expect(validateSchoolDocumentSelection({ name: 'bulletin.PDF', size: 1024 })).toBeNull();
    expect(validateSchoolDocumentSelection({ name: 'liste.xlsx', size: SCHOOL_DOCUMENT_MAX_BYTES })).toBeNull();
  });

  it('rejects empty files', () => {
    expect(validateSchoolDocumentSelection({ name: 'vide.pdf', size: 0 })).toBe('empty');
  });

  it('rejects files larger than the current request budget before base64 conversion', () => {
    expect(validateSchoolDocumentSelection({ name: 'archive.pdf', size: SCHOOL_DOCUMENT_MAX_BYTES + 1 })).toBe('too_large');
  });

  it('rejects extensions not supported by the server validator', () => {
    expect(validateSchoolDocumentSelection({ name: 'script.exe', size: 100 })).toBe('unsupported_type');
    expect(validateSchoolDocumentSelection({ name: 'sans-extension', size: 100 })).toBe('unsupported_type');
  });
});
