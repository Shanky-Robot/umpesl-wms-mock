-- RPC functions for hybrid search (vector + BM25) over nerve_documents.
-- Depends on: 009_documents_vectors.sql (pgvector extension + nerve_documents table)

-- ── Vector search — unfiltered ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION nerve_match_documents(
  query_embedding vector(1536),
  match_count     int DEFAULT 10
)
RETURNS TABLE (
  vector_id  text,
  content    text,
  metadata   jsonb,
  similarity float
)
LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.vector_id,
    d.metadata->>'content' AS content,
    d.metadata,
    1 - (d.embedding <=> query_embedding) AS similarity
  FROM nerve_documents d
  ORDER BY d.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- ── Vector search — filtered by file_ids ─────────────────────────────────────

CREATE OR REPLACE FUNCTION nerve_match_documents_filtered(
  query_embedding  vector(1536),
  match_count      int     DEFAULT 10,
  filter_file_ids  text[]  DEFAULT '{}'
)
RETURNS TABLE (
  vector_id  text,
  content    text,
  metadata   jsonb,
  similarity float
)
LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.vector_id,
    d.metadata->>'content' AS content,
    d.metadata,
    1 - (d.embedding <=> query_embedding) AS similarity
  FROM nerve_documents d
  WHERE d.metadata->>'file_id' = ANY(filter_file_ids)
  ORDER BY d.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- ── BM25 full-text search — unfiltered ───────────────────────────────────────

CREATE OR REPLACE FUNCTION nerve_bm25_search(
  query_text  text,
  match_count int DEFAULT 10
)
RETURNS TABLE (
  vector_id text,
  content   text,
  metadata  jsonb,
  rank      float
)
LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.vector_id,
    d.metadata->>'content' AS content,
    d.metadata,
    ts_rank_cd(d.fts, websearch_to_tsquery('english', query_text))::float AS rank
  FROM nerve_documents d
  WHERE d.fts @@ websearch_to_tsquery('english', query_text)
  ORDER BY rank DESC
  LIMIT match_count;
END;
$$;

-- ── BM25 full-text search — filtered by file_ids ─────────────────────────────

CREATE OR REPLACE FUNCTION nerve_bm25_search_filtered(
  query_text       text,
  match_count      int    DEFAULT 10,
  filter_file_ids  text[] DEFAULT '{}'
)
RETURNS TABLE (
  vector_id text,
  content   text,
  metadata  jsonb,
  rank      float
)
LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.vector_id,
    d.metadata->>'content' AS content,
    d.metadata,
    ts_rank_cd(d.fts, websearch_to_tsquery('english', query_text))::float AS rank
  FROM nerve_documents d
  WHERE d.fts @@ websearch_to_tsquery('english', query_text)
    AND d.metadata->>'file_id' = ANY(filter_file_ids)
  ORDER BY rank DESC
  LIMIT match_count;
END;
$$;
