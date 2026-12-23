-- Extensions a TED notice allows, and the procedure it belongs to, so an award
-- can use what the contract notice of the same procedure published.
-- Both stay null until the next ingest reads the notice again.
-- Additive, replay-safe, and ignored by the previous application version.

ALTER TABLE tenders ADD COLUMN IF NOT EXISTS procedure_ref text;
ALTER TABLE tenders ADD COLUMN IF NOT EXISTS extension_options jsonb;
CREATE INDEX IF NOT EXISTS idx_tenders_procedure_ref ON tenders(procedure_ref);
