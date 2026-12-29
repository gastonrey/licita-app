-- Read-only. Lists high expiry signals whose extension text still looks negated.
-- Run in prod after recompute:signals. Does not modify data.

SELECT
  fs.id,
  b.name AS buyer,
  fs.signal_type,
  fs.confidence,
  fs.basis->>'confidence_rule' AS confidence_rule,
  t.extension_options->>'allowed' AS allowed,
  t.extension_options->>'text' AS extension_text
FROM forecast_signals fs
JOIN contracts c ON c.id = fs.contract_id
JOIN awards a ON a.id = c.award_id
JOIN tenders t ON t.id = a.tender_id
LEFT JOIN buyers b ON b.id = fs.buyer_id
WHERE fs.signal_type IN ('duration_expiry', 'framework_expiry')
  AND fs.confidence = 'high'
  AND coalesce(t.extension_options->>'text', '') <> ''
  AND (
    t.extension_options->>'text' ~* '(^|[^[:alnum:]])(no|ni|sin|not|without|none|nicht|ohne|kein[[:alpha:]]*|non|pas|nie|brak|geen|não|nao|nee|nein)([^[:alnum:]]+[[:alpha:]]+){0,6}[^[:alnum:]]*(prórrog|prorrog|renewal|extension|verlänger|verlanger|prolongation|proroga|rinnovo|verlenging|przedłuż|przedluz|prorrogação|prorrogacao)'
    OR t.extension_options->>'text' ~* '(prórrog|prorrog|renewal|extension|verlänger|verlanger|prolongation|proroga|rinnovo|verlenging|przedłuż|przedluz|prorrogação|prorrogacao)([^[:alnum:]]+[[:alpha:]]+){0,6}[^[:alnum:]]*(no|not|nicht|non|pas|nie|brak|geen|não|nao|nee|nein)\M'
    OR t.extension_options->>'text' ~* '(prórrog|prorrog|renewal|extension|verlänger|verlanger|prolongation|variants?)[[:space:]]*[:\-][[:space:]]*(no|nein|non|nie|não|nao|nee)\M'
  )
ORDER BY fs.id;
