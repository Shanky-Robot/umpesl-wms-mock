-- Polymorphic store for user-saved queries and dashboards.

CREATE TABLE IF NOT EXISTS nerve_saved_items (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind              text        NOT NULL CHECK (kind IN ('query', 'dashboard')),
  title             text        NOT NULL,
  description       text        NULL,
  pinned            boolean     NOT NULL DEFAULT false,
  connection_id     uuid        NULL,
  connection_name   text        NULL,
  connection_type   text        NULL,
  prompt            text        NULL,
  selected_question text        NULL,
  payload           jsonb       NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_saved_items_kind_created_at_idx ON nerve_saved_items (kind, created_at DESC);
CREATE INDEX IF NOT EXISTS nerve_saved_items_pinned_idx          ON nerve_saved_items (pinned) WHERE pinned = true;

CREATE OR REPLACE FUNCTION nerve_touch_saved_items_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nerve_saved_items_set_updated_at ON nerve_saved_items;
CREATE TRIGGER nerve_saved_items_set_updated_at
  BEFORE UPDATE ON nerve_saved_items
  FOR EACH ROW EXECUTE FUNCTION nerve_touch_saved_items_updated_at();
