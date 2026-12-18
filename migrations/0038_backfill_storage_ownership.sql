-- Backfill ownership metadata for remote files created before storage_objects existed.
-- The 'legacy' bucket label is only an inventory marker; provider SDKs use their configured bucket.
WITH source_objects AS (
  SELECT organization_id, file_url AS storage_reference, 'application/octet-stream'::text AS content_type
  FROM documents
  UNION ALL
  SELECT organization_id, file_url AS storage_reference, 'application/octet-stream'::text AS content_type
  FROM personnel_documents
  UNION ALL
  SELECT organization_id, storage_ref AS storage_reference, COALESCE(mime, 'application/octet-stream')::text AS content_type
  FROM cl_media
),
parsed AS (
  SELECT
    organization_id,
    UPPER(match_result.captures[1]) AS provider,
    match_result.captures[2] AS object_key,
    COALESCE(content_type, 'application/octet-stream') AS content_type
  FROM source_objects
  CROSS JOIN LATERAL (SELECT regexp_match(storage_reference, '^storage://(appwrite|supabase|upstash)/(.*)
)
INSERT INTO storage_objects (
  id, provider, bucket, object_key, content_type, is_private, organization_id
)
SELECT
  'legacy_' || md5(provider || ':' || object_key || ':' || organization_id),
  provider,
  'legacy',
  object_key,
  content_type,
  TRUE,
  organization_id
FROM parsed
WHERE NOT EXISTS (
  SELECT 1
  FROM storage_objects existing
  WHERE existing.provider = parsed.provider
    AND existing.object_key = parsed.object_key
)
ON CONFLICT (provider, bucket, object_key) DO NOTHING;
) AS captures) AS match_result
  WHERE organization_id IS NOT NULL
    AND match_result.captures[2] <> ''
)
INSERT INTO storage_objects (
  id, provider, bucket, object_key, content_type, is_private, organization_id
)
SELECT
  'legacy_' || md5(provider || ':' || object_key || ':' || organization_id),
  provider,
  'legacy',
  object_key,
  content_type,
  TRUE,
  organization_id
FROM parsed
WHERE NOT EXISTS (
  SELECT 1
  FROM storage_objects existing
  WHERE existing.provider = parsed.provider
    AND existing.object_key = parsed.object_key
)
ON CONFLICT (provider, bucket, object_key) DO NOTHING;
