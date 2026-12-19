-- 019_national_identity_schemes.sql — allow national source codes as
-- company_identifiers schemes alongside nif/ted/placsp.
-- Additive widening of the 003 CHECK constraint; replay-safe.

ALTER TABLE company_identifiers
  DROP CONSTRAINT IF EXISTS company_identifiers_scheme_check;

ALTER TABLE company_identifiers
  ADD CONSTRAINT company_identifiers_scheme_check
  CHECK (scheme IN ('nif', 'ted', 'placsp', 'de', 'fr', 'nl', 'pl', 'lv', 'gr', 'pt'));
