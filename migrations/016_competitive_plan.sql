-- Competitive plan: persisted radar signup filters, ingest freshness,
-- plan entitlements, team seats, follows and notice alerts.
-- Additive and replay-safe.

ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS cpv text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS region text;
ALTER TABLE demo_requests ADD COLUMN IF NOT EXISTS locale text;

ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS plan text;

CREATE TABLE IF NOT EXISTS ingest_runs (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  records integer,
  ok boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS idx_ingest_runs_source_finished
  ON ingest_runs (source, finished_at DESC);

CREATE TABLE IF NOT EXISTS team_seats (
  id bigserial PRIMARY KEY,
  owner_client_id bigint NOT NULL REFERENCES api_clients(id),
  email text NOT NULL CHECK (email = lower(email)),
  invited_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_client_id, email)
);

CREATE TABLE IF NOT EXISTS contract_follows (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES api_clients(id),
  buyer_id bigint,
  cpv text,
  contract_id bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notice_alerts (
  id bigserial PRIMARY KEY,
  follow_id bigint NOT NULL REFERENCES contract_follows(id),
  tender_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (follow_id, tender_id)
);
