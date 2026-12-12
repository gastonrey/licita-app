-- 014_request_price.sql — record what a request actually cost and which rail
-- satisfied the payment gate.
--
-- Why: request_logs.paid only means "the payment gate passed". Free endpoints
-- (price '0.00', e.g. GET /v1/radar/preview) set paid=true without charging
-- anything, so the operator ledger rendered every free public call as "paid"
-- and could not tell it apart from a settled payment.
--
-- request_logs gains:
-- - price_usd: the route's list price for this call, recorded by the payment
--   middleware BEFORE the gate runs. '0.00' = free endpoint; > 0 = paid
--   endpoint, whether or not the caller actually paid, which is what makes
--   "calls to paid endpoints" countable. NULL on legacy rows.
-- - payment_provider: the rail that actually collected money ('credit' =
--   prepaid balance, 'trial' = quota key, 'creem' = one-time credits on a
--   Creem key, 'x402' = on-chain USDC, 'dev' = local dev faucet). Non-null
--   means charged; NULL means no money was taken (free route or a 402).
--   No CHECK constraint on purpose: a new rail must never make the
--   fire-and-forget log writer fail and lose a row.
--
-- Additive and replay-safe: ADD COLUMN IF NOT EXISTS, no backfill. Legacy rows
-- keep NULL and the dashboard falls back to the paid flag for them.

ALTER TABLE request_logs ADD COLUMN IF NOT EXISTS price_usd numeric;
ALTER TABLE request_logs ADD COLUMN IF NOT EXISTS payment_provider text;
