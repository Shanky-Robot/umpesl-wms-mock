-- DB connections — user-managed external database connection strings.
-- connection_string is stored in plaintext; encrypt at rest if required.

CREATE TABLE IF NOT EXISTS nerve_db_connections (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text        NOT NULL,
  type              text        NOT NULL CHECK (type IN ('postgresql', 'mysql', 'mongodb', 'sqlite')),
  connection_string text        NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_db_connections_created_at_idx ON nerve_db_connections (created_at DESC);
