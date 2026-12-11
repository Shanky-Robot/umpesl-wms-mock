-- Dashboard history — saved results of dashboard workflow executions.

CREATE TABLE IF NOT EXISTS nerve_dashboard_history (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid        NULL,
  query         text        NOT NULL,
  mode          text        NULL,
  result        jsonb       NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_dashboard_history_connection_id_idx ON nerve_dashboard_history (connection_id);
CREATE INDEX IF NOT EXISTS nerve_dashboard_history_created_at_idx    ON nerve_dashboard_history (created_at DESC);
