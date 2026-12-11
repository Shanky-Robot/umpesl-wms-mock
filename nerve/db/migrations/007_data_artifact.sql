-- Data artifact — metadata extracted from ingested documents.

CREATE TABLE IF NOT EXISTS nerve_data_artifact (
  file_id               text        PRIMARY KEY,
  title                 text        NOT NULL,
  summary               text        NOT NULL DEFAULT '',
  faqs                  jsonb       NOT NULL DEFAULT '[]',
  keywords              text[]      NOT NULL DEFAULT '{}',
  pages_with_tables     integer[]   NOT NULL DEFAULT '{}',
  version_id            text        NULL,
  effective_date        date        NULL,
  issuing_authority     text        NULL,
  file_name             text        NOT NULL,
  mime_type             text        NOT NULL,
  total_pages           integer     NULL,
  referenced_documents  text[]      NOT NULL DEFAULT '{}',
  referenced_by         text[]      NOT NULL DEFAULT '{}',
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS nerve_data_artifact_created_at_idx ON nerve_data_artifact (created_at DESC);
CREATE INDEX IF NOT EXISTS nerve_data_artifact_title_idx      ON nerve_data_artifact USING GIN (to_tsvector('english', title));
CREATE INDEX IF NOT EXISTS nerve_data_artifact_keywords_idx   ON nerve_data_artifact USING GIN (keywords);
