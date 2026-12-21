ALTER TABLE messaging_statuses DROP CONSTRAINT IF EXISTS messaging_statuses_status_type_check;
ALTER TABLE messaging_statuses ADD CONSTRAINT messaging_statuses_status_type_check CHECK (status_type IN ('TEXT', 'PHOTO', 'VIDEO'));
ALTER TABLE messaging_statuses ADD COLUMN IF NOT EXISTS media_storage_url TEXT;
ALTER TABLE messaging_statuses ADD COLUMN IF NOT EXISTS media_storage_type TEXT;
ALTER TABLE messaging_statuses ADD COLUMN IF NOT EXISTS media_mime_type TEXT;
ALTER TABLE messaging_statuses ADD COLUMN IF NOT EXISTS media_size INTEGER;
