-- API key authentication tables.
-- Keys are stored as SHA-256 hashes — raw keys are never persisted.

CREATE TABLE IF NOT EXISTS nerve_api_keys (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash       text        NOT NULL UNIQUE,
  name           text        NOT NULL,
  permissions    jsonb       NOT NULL DEFAULT '{}',
  rate_limit_rpm integer     NOT NULL DEFAULT 60,
  is_active      boolean     NOT NULL DEFAULT true,
  expires_at     timestamptz NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_api_keys_key_hash_idx ON nerve_api_keys (key_hash);

-- Per-resource access grants (fine-grained ReBAC).
CREATE TABLE IF NOT EXISTS nerve_api_key_resources (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  api_key_id    uuid        NOT NULL REFERENCES nerve_api_keys(id) ON DELETE CASCADE,
  resource_type text        NOT NULL,   -- 'db_connection' | 'document' | 'thread'
  resource_id   text        NOT NULL,
  access_level  text        NOT NULL,   -- 'read' | 'write' | 'admin'
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_key_id, resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS nerve_api_key_resources_key_id_idx ON nerve_api_key_resources (api_key_id);
