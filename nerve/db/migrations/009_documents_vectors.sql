-- Vector store for document chunk embeddings.
-- Requires the pgvector extension: https://github.com/pgvector/pgvector
-- On self-hosted Postgres run: CREATE EXTENSION IF NOT EXISTS vector;
-- Managed providers (Supabase, Neon, Railway, RDS) enable it via dashboard.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS nerve_documents (
  vector_id   text              PRIMARY KEY,
  embedding   vector(1536)      NOT NULL,
  metadata    jsonb             NOT NULL DEFAULT '{}'
);

-- Generated full-text search column for BM25 hybrid search.
ALTER TABLE nerve_documents
  ADD COLUMN IF NOT EXISTS fts tsvector
  GENERATED ALWAYS AS (to_tsvector('english', COALESCE(metadata->>'content', ''))) STORED;

-- IVFFlat index for approximate nearest-neighbour vector search.
-- Re-run with a higher lists value once the table exceeds ~100k rows.
CREATE INDEX IF NOT EXISTS nerve_documents_embedding_idx
  ON nerve_documents USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS nerve_documents_fts_idx ON nerve_documents USING GIN (fts);
