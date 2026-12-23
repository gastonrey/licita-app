// Real PostgreSQL check for recomputeSignals atomicity: a failed rebuild must
// keep the previous forecast_signals rows instead of leaving the table empty.
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';
import { recomputeSignals } from '../../src/forecast/signals.js';
import { makeTestConfig } from './testconfig.js';

const PG_PORT = 55452;

describe('recomputeSignals atomicity on PostgreSQL', () => {
  let pg: EmbeddedPostgres;
  let db: Db;
  let dir = '';

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'licita-signals-pg-'));
    pg = new EmbeddedPostgres({
      databaseDir: join(dir, 'pg'), user: 'licita', password: 'licita', port: PG_PORT,
      persistent: false, onLog: () => {}, onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('licita');
    db = createDb(makeTestConfig({ databaseUrl: `postgres://licita:licita@127.0.0.1:${PG_PORT}/licita` }));
    await runMigrations(db);
    await db.query(`INSERT INTO sources(id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers(id, source_id, source_ref, name, name_norm, country)
       VALUES (1, 1, 'b1|ESP', 'Buyer One', 'b1', 'ESP')`,
    );
    await db.query(
      `INSERT INTO companies(id, source_id, source_ref, name, name_norm, country)
       VALUES (1, 1, 'c1|ESP', 'Winner SA', 'c1', 'ESP')`,
    );
    await db.query(`INSERT INTO cpvs(code) VALUES ('72200000') ON CONFLICT DO NOTHING`);
    await db.query(
      `INSERT INTO tenders(id, source_id, source_ref, buyer_id, cpv_main, cpv_all)
       VALUES (1, 1, 't1', 1, '72200000', ARRAY['72200000'])`,
    );
    await db.query(
      `INSERT INTO awards(id, tender_id, source_ref, award_date, winner_company_id)
       VALUES (1, 1, 't1', '2026-01-15', 1)`,
    );
    await db.query(
      `INSERT INTO contracts(id, award_id, buyer_id, company_id, cpv, framework, start_date, end_date)
       VALUES (1, 1, 1, 1, '72200000', false, '2026-01-15', '2027-01-15')`,
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    if (pg) await pg.stop();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('keeps the previous signals when a rebuild insert fails', async () => {
    const first = await recomputeSignals(db);
    expect(first.total).toBe(1);

    const wrapped = {
      query: db.query.bind(db),
      connect: async () => {
        const client = await db.connect();
        return {
          query: (text: string, values?: unknown[]) => {
            if (String(text).includes('INSERT INTO forecast_signals')) {
              return Promise.reject(new Error('injected insert failure'));
            }
            return client.query(text, values as never);
          },
          release: () => client.release(),
        };
      },
    } as unknown as Db;

    await expect(recomputeSignals(wrapped)).rejects.toThrow(/injected insert failure/);
    const count = (await db.query('SELECT count(*)::int AS n FROM forecast_signals')).rows[0] as { n: number };
    expect(count.n).toBe(1);
  });
});
