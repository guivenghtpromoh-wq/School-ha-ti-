/**
 * Classify sensitive school-document categories independently of accents or case.
 * Category values are free-form text in the database, so normalize before matching.
 */
export function isSensitiveDocumentCategory(category: unknown): boolean {
  const normalized = String(category ?? '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toUpperCase();
  return /(MEDICAL|HEALTH|SANTE|DISCIPLIN)/.test(normalized);
}
