-- Persist first-touch campaign attribution on demo signups.
-- Additive and replay-safe: ADD COLUMN IF NOT EXISTS, no backfill.

ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS utm_source text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS utm_medium text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS utm_campaign text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS utm_content text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS utm_term text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS referrer text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS landing_path text;
