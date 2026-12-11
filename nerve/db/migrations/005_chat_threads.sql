-- Chat threads — conversation threads scoped to API keys.

CREATE TABLE IF NOT EXISTS nerve_chat_threads (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL,
  title           text        NULL,
  status          text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  scoped_file_ids text[]      NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_chat_threads_user_id_idx    ON nerve_chat_threads (user_id);
CREATE INDEX IF NOT EXISTS nerve_chat_threads_status_idx     ON nerve_chat_threads (status);
CREATE INDEX IF NOT EXISTS nerve_chat_threads_created_at_idx ON nerve_chat_threads (created_at DESC);

CREATE OR REPLACE FUNCTION nerve_touch_chat_threads_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nerve_chat_threads_set_updated_at ON nerve_chat_threads;
CREATE TRIGGER nerve_chat_threads_set_updated_at
  BEFORE UPDATE ON nerve_chat_threads
  FOR EACH ROW EXECUTE FUNCTION nerve_touch_chat_threads_updated_at();
