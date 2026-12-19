/** Build the public object URL for an S3-compatible endpoint. */
export function buildS3ObjectBaseUrl(
  endpoint: string | undefined,
  bucket: string,
  forcePathStyle: boolean,
): string {
  if (!endpoint) return '';
  const base = endpoint.replace(/\\/+$/, '');
  if (forcePathStyle) return `${base}/${bucket}`;
  const parsed = new URL(base);
  return `${parsed.protocol}//${bucket}.${parsed.host}`;
}
