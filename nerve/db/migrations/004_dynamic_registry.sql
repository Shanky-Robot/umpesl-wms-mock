-- Dynamic registry — persists tools and agents created via the Nerve API.

CREATE TABLE IF NOT EXISTS nerve_dynamic_tools (
  id            text        PRIMARY KEY,
  description   text        NOT NULL,
  callback_url  text        NOT NULL,
  input_fields  jsonb       NOT NULL DEFAULT '[]',
  output_fields jsonb       NOT NULL DEFAULT '[]',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nerve_dynamic_agents (
  id            text        PRIMARY KEY,
  name          text        NOT NULL,
  instructions  text        NOT NULL,
  model         text        NOT NULL,
  tool_ids      text[]      NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
