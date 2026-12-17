-- Métadonnées de stockage indépendantes du fournisseur. Les fichiers restent privés.
CREATE TABLE IF NOT EXISTS storage_objects (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('APPWRITE','SUPABASE','UPSTASH','S3','LOCAL')),
  bucket TEXT NOT NULL,
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider, bucket, object_key)
);
CREATE INDEX IF NOT EXISTS idx_storage_objects_org ON storage_objects (organization_id, created_at DESC);
