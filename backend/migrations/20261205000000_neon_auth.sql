-- migrate:up
ALTER TABLE users
  ADD COLUMN external_auth_id text UNIQUE,
  ALTER COLUMN password_hash DROP NOT NULL;

-- migrate:down
ALTER TABLE users
  DROP COLUMN IF EXISTS external_auth_id;
