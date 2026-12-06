-- migrate:up
ALTER TABLE documents
  ADD COLUMN storage_key text,
  ADD COLUMN file_name text,
  ADD COLUMN mime_type text,
  ADD COLUMN size_bytes int CHECK (size_bytes IS NULL OR (size_bytes > 0 AND size_bytes <= 10485760)),
  ADD COLUMN upload_status text NOT NULL DEFAULT 'ready' CHECK (upload_status IN ('pending', 'ready'));

-- migrate:down
ALTER TABLE documents
  DROP COLUMN IF EXISTS upload_status,
  DROP COLUMN IF EXISTS size_bytes,
  DROP COLUMN IF EXISTS mime_type,
  DROP COLUMN IF EXISTS file_name,
  DROP COLUMN IF EXISTS storage_key;
