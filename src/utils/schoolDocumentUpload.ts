// The current JSON upload route has a 3 MiB body-parser limit; 2 MiB leaves room for base64 and metadata.
export const SCHOOL_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

export const SCHOOL_DOCUMENT_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv';

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp',
  '.doc', '.docx', '.xls', '.xlsx', '.txt', '.csv',
]);

export type SchoolDocumentSelectionError = 'empty' | 'too_large' | 'unsupported_type';

/**
 * Client-side feedback only. The server remains responsible for MIME and magic-byte validation.
 */
export function validateSchoolDocumentSelection(
  file: Pick<File, 'name' | 'size'>
): SchoolDocumentSelectionError | null {
  if (!Number.isFinite(file.size) || file.size <= 0) return 'empty';
  if (file.size > SCHOOL_DOCUMENT_MAX_BYTES) return 'too_large';

  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!extension || !ALLOWED_EXTENSIONS.has(extension)) return 'unsupported_type';

  return null;
}
