-- 1. CPV codes: national portals were stored with the check digit
--    ("72500000-0") and TED without it ("72500000"), so they never matched.
--    Keep the 8 digits everywhere.
-- 2. TED buyers: buyers.nuts held the place of performance of their latest
--    notice, not the buyer's seat. Clear it; the next ingest fills it from
--    buyer-country-sub. tenders.nuts (place of performance) is untouched.
-- Replay-safe, and compatible with the previous application version.

INSERT INTO cpvs (code, label_en, label_es)
SELECT DISTINCT ON (left(code, 8)) left(code, 8), label_en, label_es
FROM cpvs WHERE code ~ '^\d{8}-\d$'
ORDER BY left(code, 8), code
ON CONFLICT (code) DO NOTHING;

UPDATE tenders SET cpv_main = left(cpv_main, 8) WHERE cpv_main ~ '^\d{8}-\d$';

UPDATE tenders t SET cpv_all = (
  SELECT array_agg(d.code ORDER BY d.first_at)
  FROM (
    SELECT regexp_replace(u.code, '^(\d{8})-\d$', '\1') AS code, min(u.ord) AS first_at
    FROM unnest(t.cpv_all) WITH ORDINALITY AS u(code, ord)
    GROUP BY 1
  ) d
)
WHERE EXISTS (SELECT 1 FROM unnest(t.cpv_all) AS c(code) WHERE c.code ~ '^\d{8}-\d$');

UPDATE contracts SET cpv = left(cpv, 8) WHERE cpv ~ '^\d{8}-\d$';
UPDATE forecast_signals SET cpv = left(cpv, 8) WHERE cpv ~ '^\d{8}-\d$';
-- Follows also accept a prefix, with or without a check digit.
UPDATE contract_follows SET cpv = regexp_replace(cpv, '-\d$', '') WHERE cpv ~ '^\d+-\d$';

DELETE FROM cpvs WHERE code ~ '^\d{8}-\d$';

-- A notice stored with buyer-country-sub proves the seat was already refilled.
UPDATE buyers b SET nuts = NULL
WHERE b.nuts IS NOT NULL
  AND b.source_id = (SELECT id FROM sources WHERE code = 'ted')
  AND NOT EXISTS (
    SELECT 1 FROM tenders t WHERE t.buyer_id = b.id AND t.raw ? 'buyer-country-sub'
  );
