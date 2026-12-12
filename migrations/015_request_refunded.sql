-- 015_request_refunded.sql — record that a charge was given back.
--
-- A reversible debit (credit / trial / creem one-time credits) is committed by
-- the payment gate before the handler runs. When the handler answers 5xx the
-- app refunds it exactly once (payments.proof = 'refund:<original>', status
-- 'refunded') and marks the request row here, so the operator ledger can never
-- read a refunded charge as collected money.
--
-- Separate file on purpose: 014 may already be applied in an environment, and
-- editing an applied migration is a silent no-op (runMigrations keys on name).
-- Additive and replay-safe: ADD COLUMN IF NOT EXISTS with a stable default.

ALTER TABLE request_logs ADD COLUMN IF NOT EXISTS refunded boolean NOT NULL DEFAULT false;
