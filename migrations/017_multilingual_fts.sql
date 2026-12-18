-- Full-text search for an EU-wide index: simple + unaccent, not Spanish-only.
-- Replay-safe: drop the generated column if present, then recreate it.
-- unaccent() is STABLE, so the generated column uses an IMMUTABLE wrapper.

CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION immutable_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
STRICT
AS $$
  SELECT public.unaccent('public.unaccent'::regdictionary, $1)
$$;

DROP INDEX IF EXISTS idx_tenders_fts;
ALTER TABLE tenders DROP COLUMN IF EXISTS fts;
ALTER TABLE tenders ADD COLUMN fts tsvector
  GENERATED ALWAYS AS (
    to_tsvector('simple', immutable_unaccent(coalesce(title, '') || ' ' || coalesce(description, '')))
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_tenders_fts ON tenders USING gin(fts);
