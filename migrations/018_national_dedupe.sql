-- 018_national_dedupe.sql — prefer any non-TED national source over TED.
-- Additive and replay-safe: replaces refresh_contract_dups() only.
-- Canonical row still prefers an explicit end date, then a national source
-- (PLACSP or a later national portal) over TED, then the older publication.

CREATE OR REPLACE FUNCTION refresh_contract_dups() RETURNS TABLE(groups int, marked int) AS $$
DECLARE g int; m int;
BEGIN
  DROP TABLE IF EXISTS _cx,_g,_r;
  UPDATE contracts SET dup_of = NULL WHERE dup_of IS NOT NULL;

  CREATE TEMP TABLE _cx ON COMMIT DROP AS
  SELECT c.id, c.end_date, c.start_date, t.id AS tender_id, t.source_id AS tsrc,
         s.code AS scode, t.publication_date AS pub,
         b.name_norm AS bn, COALESCE(co.nif, co.name_norm) AS ckey,
         COALESCE(c.cpv,'') AS cpv, lower(left(btrim(c.title),30)) AS tk, c.value
  FROM contracts c
  JOIN awards a  ON a.id = c.award_id
  JOIN tenders t ON t.id = a.tender_id
  JOIN sources s ON s.id = t.source_id
  JOIN buyers b  ON b.id = c.buyer_id
  JOIN companies co ON co.id = c.company_id
  WHERE c.value > 0 AND c.title IS NOT NULL;

  CREATE TEMP TABLE _g ON COMMIT DROP AS
  SELECT bn, ckey, value, cpv, tk FROM _cx
  GROUP BY bn, ckey, value, cpv, tk
  HAVING count(DISTINCT tender_id) > 1
     AND (count(DISTINCT start_date) = 1 OR count(DISTINCT tsrc) > 1);

  CREATE TEMP TABLE _r ON COMMIT DROP AS
  SELECT x.id,
         first_value(x.id) OVER w AS keeper,
         row_number()      OVER w AS rn
  FROM _cx x JOIN _g USING (bn, ckey, value, cpv, tk)
  WINDOW w AS (PARTITION BY x.bn, x.ckey, x.value, x.cpv, x.tk
               ORDER BY (x.end_date IS NOT NULL) DESC, (x.scode <> 'ted') DESC, x.pub ASC, x.id ASC);

  UPDATE contracts c SET dup_of = r.keeper FROM _r r WHERE c.id = r.id AND r.rn > 1;
  GET DIAGNOSTICS m = ROW_COUNT;
  SELECT count(*) INTO g FROM _g;
  RETURN QUERY SELECT g, m;
END $$ LANGUAGE plpgsql;
