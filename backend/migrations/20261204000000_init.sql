-- migrate:up
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

-- ───────── identity ─────────
CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                 citext NOT NULL UNIQUE,
  password_hash         text   NOT NULL,
  display_name          text   NOT NULL DEFAULT '',
  timezone              text   NOT NULL DEFAULT 'Asia/Dhaka',
  followup_after_days   int    NOT NULL DEFAULT 7   CHECK (followup_after_days BETWEEN 1 AND 60),
  stale_after_days      int    NOT NULL DEFAULT 21  CHECK (stale_after_days BETWEEN 7 AND 180),
  digest_hour           smallint NOT NULL DEFAULT 8 CHECK (digest_hour BETWEEN 0 AND 23),
  digest_enabled        boolean NOT NULL DEFAULT true,
  last_digest_on        date,
  failed_logins         smallint NOT NULL DEFAULT 0,   -- login lockout state lives in the DB so it works on any host
  locked_until          timestamptz,
  calendar_token_hash   bytea UNIQUE,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id    uuid NOT NULL,
  token_hash   bytea NOT NULL UNIQUE,          -- sha256 of opaque token
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid,
  user_agent   text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens(user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens(family_id);

CREATE TABLE api_tokens (                       -- personal access tokens (extension)
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  token_hash   bytea NOT NULL UNIQUE,          -- sha256 of "jt_" + 32 random bytes
  scopes       text[] NOT NULL DEFAULT '{capture}',
  last_used_at timestamptz,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ───────── core domain ─────────
CREATE TABLE companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  website     text NOT NULL DEFAULT '',
  careers_url text NOT NULL DEFAULT '',
  location    text NOT NULL DEFAULT '',
  notes       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX companies_user_name_uq ON companies (user_id, lower(name));
CREATE INDEX companies_name_trgm ON companies USING gin (name gin_trgm_ops);
CREATE TRIGGER companies_updated BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE documents (                        -- resume versions etc. (links only)
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('resume','cover_letter','portfolio','certificate','other')),
  label         text NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  url           text NOT NULL DEFAULT '',
  version_note  text NOT NULL DEFAULT '',
  is_default    boolean NOT NULL DEFAULT false,
  archived_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX documents_default_uq ON documents (user_id, kind) WHERE is_default AND archived_at IS NULL;

CREATE TABLE import_batches (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename    text NOT NULL DEFAULT '',
  row_count   int  NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE applications (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id          uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  company_name_snapshot text NOT NULL CHECK (length(company_name_snapshot) BETWEEN 1 AND 200),  -- survives company renames
  title               text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  status              text NOT NULL DEFAULT 'applied' CHECK (status IN
                        ('wishlist','applied','screening','assessment','interviewing',
                         'offer','accepted','rejected','withdrawn','ghosted')),
  source              text NOT NULL DEFAULT 'other' CHECK (length(source) BETWEEN 1 AND 40),
  job_url             text NOT NULL DEFAULT '',
  job_url_hash        bytea,                                  -- sha256(normalized url)
  location            text NOT NULL DEFAULT '',
  work_mode           text CHECK (work_mode IN ('onsite','hybrid','remote')),
  employment_type     text CHECK (employment_type IN ('full_time','part_time','contract','internship','other')),
  salary_min          numeric(12,2),
  salary_max          numeric(12,2),
  salary_currency     char(3),
  salary_period       text CHECK (salary_period IN ('hour','month','year')),
  priority            smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  applied_on          date,
  deadline_on         date,
  job_description     text NOT NULL DEFAULT '' CHECK (length(job_description) <= 60000),
  resume_document_id  uuid REFERENCES documents(id) ON DELETE SET NULL,
  cover_letter_document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  outcome_reason      text NOT NULL DEFAULT '',
  closed_at           timestamptz,
  last_activity_at    timestamptz NOT NULL DEFAULT now(),
  archived_at         timestamptz,
  import_batch_id     uuid REFERENCES import_batches(id) ON DELETE SET NULL,
  search              tsvector GENERATED ALWAYS AS (
                        setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
                        setweight(to_tsvector('english', coalesce(location,'')), 'C') ||
                        setweight(to_tsvector('english', coalesce(job_description,'')), 'D')
                      ) STORED,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max)
);
CREATE INDEX applications_url_idx ON applications (user_id, job_url_hash) WHERE job_url_hash IS NOT NULL;  -- deliberately NOT unique: re-applying to the same posting is legitimate
CREATE INDEX applications_status_idx   ON applications (user_id, status) WHERE archived_at IS NULL;
CREATE INDEX applications_updated_idx  ON applications (user_id, updated_at DESC);
CREATE INDEX applications_applied_idx  ON applications (user_id, applied_on DESC);
CREATE INDEX applications_deadline_idx ON applications (user_id, deadline_on) WHERE deadline_on IS NOT NULL;
CREATE INDEX applications_activity_idx ON applications (user_id, last_activity_at) WHERE status IN ('applied','screening','assessment','interviewing');
CREATE INDEX applications_search_idx   ON applications USING gin (search);
CREATE INDEX applications_batch_idx    ON applications (import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE TRIGGER applications_updated BEFORE UPDATE ON applications FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE status_events (                    -- append-only timeline
  id              bigserial PRIMARY KEY,
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_status     text,
  to_status       text NOT NULL,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  note            text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX status_events_app_idx  ON status_events (application_id, occurred_at);
CREATE INDEX status_events_user_idx ON status_events (user_id, to_status, occurred_at);

CREATE TABLE notes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body            text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notes_app_idx ON notes (application_id, created_at DESC);

CREATE TABLE contacts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id         uuid REFERENCES companies(id) ON DELETE SET NULL,
  name               text NOT NULL CHECK (length(name) BETWEEN 1 AND 150),
  role_title         text NOT NULL DEFAULT '',
  email              citext,
  phone              text NOT NULL DEFAULT '',
  linkedin_url       text NOT NULL DEFAULT '',
  notes              text NOT NULL DEFAULT '',
  last_contacted_on  date,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contacts_user_idx ON contacts (user_id, name);
CREATE TRIGGER contacts_updated BEFORE UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE application_contacts (
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  contact_id      uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relationship    text NOT NULL DEFAULT 'other' CHECK (relationship IN
                    ('recruiter','hiring_manager','referrer','interviewer','other')),
  PRIMARY KEY (application_id, contact_id)
);

CREATE TABLE tags (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name     citext NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  color    text NOT NULL DEFAULT 'slate',
  UNIQUE (user_id, name)
);
CREATE TABLE application_tags (
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  tag_id          uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (application_id, tag_id)
);

CREATE TABLE interviews (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id   uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  round_no         smallint NOT NULL DEFAULT 1 CHECK (round_no BETWEEN 1 AND 20),
  kind             text NOT NULL DEFAULT 'other' CHECK (kind IN
                     ('recruiter_screen','online_assessment','technical','take_home',
                      'behavioral','hr','onsite','final','assignment_deadline','other')),
  scheduled_at     timestamptz NOT NULL,
  timezone         text NOT NULL DEFAULT 'UTC',          -- IANA zone the interview was scheduled in
  duration_min     int NOT NULL DEFAULT 60 CHECK (duration_min BETWEEN 5 AND 600),
  mode             text CHECK (mode IN ('phone','video','onsite')),
  location_or_link text NOT NULL DEFAULT '',
  contact_id       uuid REFERENCES contacts(id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'scheduled' CHECK (status IN
                     ('scheduled','completed','cancelled','no_show','rescheduled')),
  outcome          text NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending','passed','failed','unknown')),
  prep_notes       text NOT NULL DEFAULT '',
  feedback_notes   text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interviews_user_time_idx ON interviews (user_id, scheduled_at);
CREATE INDEX interviews_app_idx ON interviews (application_id);
CREATE TRIGGER interviews_updated BEFORE UPDATE ON interviews FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE activities (                       -- append-only, system-written timeline of non-status events
  id              bigserial PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN
                    ('created','note_added','interview_added','interview_updated','interview_done',
                     'reminder_created','reminder_done','reminder_dismissed','contact_linked',
                     'document_linked','touched')),
  summary         text NOT NULL,
  metadata        jsonb NOT NULL DEFAULT '{}',
  occurred_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_app_idx ON activities (application_id, occurred_at DESC);

-- ───────── reminders and notifications ─────────
CREATE TABLE reminders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id     uuid REFERENCES applications(id) ON DELETE CASCADE,
  interview_id       uuid REFERENCES interviews(id) ON DELETE CASCADE,
  kind               text NOT NULL CHECK (kind IN
                       ('follow_up','interview_prep','interview_upcoming','deadline','custom')),
  title              text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  due_at             timestamptz NOT NULL,
  done_at            timestamptz,                -- set when completed OR dismissed (keeps every open-reminder query simple)
  resolution         text CHECK (resolution IN ('completed','dismissed')),
  dispatched_at      timestamptz,
  telegram_sent_at   timestamptz,                -- Telegram delivery is tracked separately from in-app
  dispatch_attempts  smallint NOT NULL DEFAULT 0,
  last_error         text NOT NULL DEFAULT '',
  auto_key           text,                       -- idempotency key for system-made reminders
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reminders_auto_uq ON reminders (user_id, auto_key) WHERE auto_key IS NOT NULL AND done_at IS NULL;
CREATE INDEX reminders_due_idx ON reminders (due_at) WHERE dispatched_at IS NULL AND done_at IS NULL;
CREATE INDEX reminders_user_open_idx ON reminders (user_id, due_at) WHERE done_at IS NULL;
CREATE TRIGGER reminders_updated BEFORE UPDATE ON reminders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('reminder','digest','stale','system')),
  title           text NOT NULL,
  body            text NOT NULL DEFAULT '',
  application_id  uuid REFERENCES applications(id) ON DELETE SET NULL,
  reminder_id     uuid REFERENCES reminders(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  read_at         timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE telegram_links (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  chat_id    bigint NOT NULL UNIQUE,
  linked_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE telegram_link_codes (
  code_hash   bytea PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);

-- migrate:down
DROP TABLE IF EXISTS telegram_link_codes, telegram_links, notifications, reminders, interviews, activities,
  application_tags, tags, application_contacts, contacts, notes, status_events, applications,
  import_batches, documents, companies, api_tokens, refresh_tokens, users CASCADE;
DROP FUNCTION IF EXISTS set_updated_at();
