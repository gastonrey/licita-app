// migration 014_request_price.sql — request_logs gains the charge facts the
// operator ledger needs to tell a free $0.00 call from a charged one.
//
// Same pattern as migrations-010.test.ts: execute the REAL migration file
// against pg-mem on top of the current schema, then assert columns, nullability
// and replay-safety.

import { describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import { runMigrations } from '../../src/db/migrate.js';
import { TEST_SCHEMA_SQL } from './testdb.js';

const BASE_SCHEMA_SQL = `
${TEST_SCHEMA_SQL}
`;

/**
 * pg-mem cannot run 001 (unaccent), 005 (plpgsql DO), 013 (plpgsql function),
 * 007 and 008 (demo_requests shape lives in TEST_SCHEMA_SQL only partially),
 * so those are pre-seeded as already applied. 010/011/012 run for real here.
 */
async function makeMigratedDb() {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const db = new Pool();
  await db.query(BASE_SCHEMA_SQL);
  await db.query(`
    CREATE TABLE demo_requests (
      id bigserial PRIMARY KEY,
      email text NOT NULL CHECK (email = lower(email)),
      channel text NOT NULL DEFAULT 'direct' CHECK (channel <> ''),
      source_url text,
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'used', 'paid', 'lost')),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX demo_requests_email_lower_ux ON demo_requests (lower(email));
  `);
  await db.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())',
  );
  await db.query(
    `INSERT INTO schema_migrations(name) VALUES
      ('001_core.sql'),
      ('002_payments_x402.sql'),
      ('003_identity.sql'),
      ('004_observability.sql'),
      ('005_sequence_grants.sql'),
      ('006_credits.sql'),
      ('007_demo_requests.sql'),
      ('008_demo_funnel.sql'),
      ('009_trial_api_keys.sql'),
      ('013_contract_dedupe.sql'),
      ('017_multilingual_fts.sql'),
      ('018_national_dedupe.sql'),
      ('021_unify_cpv_and_buyer_seat.sql')`,
  );
  return db as unknown as Parameters<typeof runMigrations>[0];
}

async function requestLogColumns(db: Awaited<ReturnType<typeof makeMigratedDb>>) {
  const res = await db.query(
    `SELECT column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_name = 'request_logs'`,
  );
  return Object.fromEntries(
    (res.rows as Array<{ column_name: string; data_type: string; is_nullable: string }>).map((r) => [
      r.column_name,
      { type: r.data_type, nullable: r.is_nullable },
    ]),
  );
}

describe('migration 014_request_price.sql (pg-mem verbatim)', () => {
  it('applies 014 on top of the current schema and re-runs as a clean no-op', async () => {
    const db = await makeMigratedDb();

    const first = await runMigrations(db);
    expect(first).toContain('014_request_price.sql');

    const second = await runMigrations(db);
    expect(second).toEqual([]);
  });

  it('adds price_usd and payment_provider columns to request_logs', async () => {
    const db = await makeMigratedDb();
    await runMigrations(db);

    // pg-mem reports ALTER-added columns as NOT NULL in information_schema, so
    // nullability is proven behaviorally by the legacy-row test below.
    const cols = await requestLogColumns(db);
    // pg-mem reports NUMERIC as 'float'; real Postgres reports 'numeric'.
    expect(cols.price_usd).toBeDefined();
    expect(['numeric', 'float']).toContain(cols.price_usd.type);
    expect(cols.payment_provider).toBeDefined();
    expect(cols.payment_provider.type).toBe('text');
  });

  it('keeps legacy rows valid (both columns default to NULL)', async () => {
    const db = await makeMigratedDb();
    await runMigrations(db);

    await db.query(`INSERT INTO request_logs (endpoint, method, status, paid) VALUES ('GET /v1/search', 'GET', 200, true)`);
    const legacy = await db.query(`SELECT price_usd, payment_provider FROM request_logs`);
    expect(legacy.rows).toEqual([{ price_usd: null, payment_provider: null }]);
  });

  it('stores a free charge ($0.00, no provider) and a charged one (amount + rail)', async () => {
    const db = await makeMigratedDb();
    await runMigrations(db);

    await db.query(
      `INSERT INTO request_logs (endpoint, method, status, paid, price_usd, payment_provider)
       VALUES ('GET /v1/radar/preview', 'GET', 200, true, $1, $2)`,
      ['0.00', null],
    );
    await db.query(
      `INSERT INTO request_logs (endpoint, method, status, paid, price_usd, payment_provider)
       VALUES ('GET /v1/renewals', 'GET', 200, true, $1, $2)`,
      ['0.25', 'creem'],
    );

    const rows = await db.query(
      `SELECT endpoint, price_usd, payment_provider FROM request_logs ORDER BY id`,
    );
    // pg-mem returns numeric as a JS number (prod PostgreSQL: '0.00' / '0.25').
    expect(
      (rows.rows as Array<{ endpoint: string; price_usd: unknown; payment_provider: string | null }>).map((r) => ({
        endpoint: r.endpoint,
        price_usd: Number(r.price_usd),
        payment_provider: r.payment_provider,
      })),
    ).toEqual([
      { endpoint: 'GET /v1/radar/preview', price_usd: 0, payment_provider: null },
      { endpoint: 'GET /v1/renewals', price_usd: 0.25, payment_provider: 'creem' },
    ]);
  });
});
