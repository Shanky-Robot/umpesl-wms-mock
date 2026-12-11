-- Document relationships — directed edges between ingested documents.

CREATE TABLE IF NOT EXISTS nerve_document_relationships (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  source_file_id    text        NOT NULL,
  target_file_id    text        NOT NULL,
  relationship_type text        NOT NULL DEFAULT 'references',
  context           text        NULL,
  confidence        float       NOT NULL DEFAULT 1.0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_file_id, target_file_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS nerve_doc_rel_source_idx ON nerve_document_relationships (source_file_id);
CREATE INDEX IF NOT EXISTS nerve_doc_rel_target_idx ON nerve_document_relationships (target_file_id);
