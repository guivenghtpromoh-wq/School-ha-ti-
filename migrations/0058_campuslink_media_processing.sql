-- CampusLink server-side video processing metadata.
ALTER TABLE cl_media
  ADD COLUMN IF NOT EXISTS thumbnail_ref TEXT,
  ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

COMMENT ON COLUMN cl_media.thumbnail_ref IS 'Private storage reference for the server-generated JPEG video thumbnail.';
COMMENT ON COLUMN cl_media.processing_started_at IS 'Timestamp used to reclaim interrupted processing after a safe timeout.';
COMMENT ON COLUMN cl_media.processed_at IS 'Timestamp of successful server-side media normalization.';
