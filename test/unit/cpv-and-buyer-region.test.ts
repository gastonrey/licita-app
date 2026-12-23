// CPV codes must be comparable across sources, carry their official names, and
// a buyer's region must be the buyer's seat, not where the contract is performed.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/db/client.js';
import type { TedNotice } from '../../src/domain/types.js';
import { buildRenewalsQuery } from '../../src/api/routes/renewals.js';
import { followSchema } from '../../src/api/routes/plans.js';
import { cpvSchema, renewalsQuerySchema } from '../../src/api/validate.js';
import { resolveBuyer } from '../../src/ingest/identity.js';
import { normalizeCpv, uniqueCpvs } from '../../src/ingest/national/scope.js';
import { buildCpvInsert, parseTedNotice, persistNotice } from '../../src/ingest/normalize.js';
import { TED_FIELDS } from '../../src/ingest/ted.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';

const migration = (name: string): string => readFileSync(join(process.cwd(), 'migrations', name), 'utf8');

function notice(ref: string, over: Partial<TedNotice> = {}): TedNotice {
  return {
    'publication-number': ref,
    'notice-type': 'can-standard',
    'publication-date': '2026-07-01+02:00',
    'buyer-name': { spa: ['Ministerio de Prueba'] },
    'buyer-country': ['ESP'],
    'buyer-country-sub': ['ES300'],
    'place-of-performance': ['ES618'],
    'classification-cpv': ['72000000'],
    'title-proc': { spa: ['Servicios IT'] },
    'winner-name': { spa: ['ACME SL'] },
    'winner-country': ['ESP'],
    ...over,
  } as TedNotice;
}

describe('CPV codes', () => {
  it('drops the check digit so national codes equal TED codes', () => {
    expect(normalizeCpv('72500000-0')).toBe('72500000');
    expect(normalizeCpv('72500000')).toBe('72500000');
    expect(normalizeCpv(null)).toBeNull();
    expect(uniqueCpvs(['72500000-0', '72500000', '48000000-8'])).toEqual(['72500000', '48000000']);
  });

  it('still accepts a check digit in filters and follows, and ignores it', () => {
    expect(cpvSchema.parse('72500000-0')).toBe('72500000');
    expect(cpvSchema.parse('72')).toBe('72');
    expect(followSchema.parse({ cpv: '72500000-0' }).cpv).toBe('72500000');
    expect(followSchema.parse({ cpv: ' 72 ' }).cpv).toBe('72');
    expect(followSchema.parse({}).cpv).toBeUndefined();
  });
});

describe('TED buyer seat', () => {
  it('requests the buyer seat and keeps it apart from the place of performance', () => {
    expect(TED_FIELDS).toContain('buyer-country-sub');
    const [row] = parseTedNotice(notice('1-2026'));
    expect(row.buyer.nuts).toBe('ES300');
    expect(row.nuts).toBe('ES618');
  });

  it('leaves the buyer seat null when TED does not publish it', () => {
    const [row] = parseTedNotice(notice('1-2026', { 'buyer-country-sub': undefined }));
    expect(row.buyer.nuts).toBeNull();
    expect(row.nuts).toBe('ES618');
  });
});

describe('PostgreSQL', () => {
  let pg: EmbeddedTestDb;
  let db: Db;

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55479, 'licita-cpv-');
    db = pg.db;
  }, 120_000);

  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  beforeEach(async () => {
    await db.query(`TRUNCATE sources, buyers, companies, tenders, awards, contracts, forecast_signals, contract_follows, api_clients CASCADE`);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'nat-pl', 'PL')`);
  });

  it('stores seat and place separately, and a later notice without a seat keeps the known one', async () => {
    await persistNotice(db, 1, notice('1-2026'));
    await persistNotice(db, 1, notice('2-2026', { 'buyer-country-sub': undefined }));
    expect((await db.query('SELECT nuts FROM buyers')).rows).toEqual([{ nuts: 'ES300' }]);
    expect((await db.query('SELECT DISTINCT nuts FROM tenders')).rows).toEqual([{ nuts: 'ES618' }]);
  });

  it('keeps the previous rule for other sources: the latest notice decides, even when null', async () => {
    const save = (nuts: string | null): Promise<number> =>
      resolveBuyer(db, { sourceId: 2, sourceCode: 'nat-pl', sourceRef: 'name:b|PL', name: 'B', country: 'PL', nuts, nif: null, raw: null });
    await save('PL911');
    await save(null);
    expect((await db.query('SELECT nuts FROM buyers')).rows).toEqual([{ nuts: null }]);
  });

  it('refills a cleared seat on a buyer matched by tax id, and never overwrites a known one', async () => {
    const withNif = { 'buyer-identifier': ['A28963767'] };
    await persistNotice(db, 1, notice('1-2026', withNif));
    await db.query('UPDATE buyers SET nuts = NULL');
    await persistNotice(db, 1, notice('1-2026', withNif));
    expect((await db.query('SELECT nuts FROM buyers')).rows).toEqual([{ nuts: 'ES300' }]);
    await persistNotice(db, 1, notice('2-2026', { ...withNif, 'buyer-country-sub': ['ES511'] }));
    expect((await db.query('SELECT nuts FROM buyers')).rows).toEqual([{ nuts: 'ES300' }]);
  });

  it('names every software and IT services code in English and Spanish', async () => {
    const counts = await db.query(
      `SELECT count(*)::int AS n, count(label_en)::int AS en, count(label_es)::int AS es
       FROM cpvs WHERE code ~ '^(48|72)'`,
    );
    expect(counts.rows[0]).toEqual({ n: 450, en: 450, es: 450 });
    await db.query(buildCpvInsert('72000000').text, buildCpvInsert('72000000').values);
    const it72 = await db.query(`SELECT label_en, label_es FROM cpvs WHERE code = '72000000'`);
    expect(it72.rows[0].label_en).toBe('IT services: consulting, software development, Internet and support');
    expect(it72.rows[0].label_es).toMatch(/^Servicios TI/);
  });

  it('migration 021 unifies stored codes, keeps order and can be replayed', async () => {
    await db.query(`INSERT INTO cpvs (code) VALUES ('72500000-0'), ('48000000-8'), ('30200000-1')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES (1, 2, 'b', 'B', 'b', 'PL911')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, buyer_id, cpv_main, cpv_all) VALUES
         (1, 2, 'a', 1, '72500000-0', ARRAY['72500000-0','30200000-1','72500000']),
         (2, 1, 'b', 1, '72000000', ARRAY['72000000','48000000']),
         (3, 2, 'c', 1, NULL, NULL)`,
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref) VALUES (1, 1, 'a')`);
    await db.query(`INSERT INTO contracts (id, award_id, buyer_id, cpv) VALUES (1, 1, 1, '72500000-0')`);
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type) VALUES
         (1, 1, '72500000-0', 1, 'duration_expiry'), (2, 1, '72', NULL, 'recurrence')`,
    );
    await db.query(`INSERT INTO api_clients (id, key_hash) VALUES (1, 'k')`);
    await db.query(`INSERT INTO contract_follows (client_id, cpv) VALUES (1, '72500000-0')`);

    for (let run = 0; run < 2; run += 1) {
      await db.query(migration('021_unify_cpv_and_buyer_seat.sql'));
      expect((await db.query('SELECT cpv_main, cpv_all FROM tenders ORDER BY id')).rows).toEqual([
        { cpv_main: '72500000', cpv_all: ['72500000', '30200000'] },
        { cpv_main: '72000000', cpv_all: ['72000000', '48000000'] },
        { cpv_main: null, cpv_all: null },
      ]);
      expect((await db.query('SELECT cpv FROM contracts')).rows).toEqual([{ cpv: '72500000' }]);
      expect((await db.query('SELECT cpv FROM forecast_signals ORDER BY id')).rows).toEqual([{ cpv: '72500000' }, { cpv: '72' }]);
      expect((await db.query('SELECT cpv FROM contract_follows')).rows).toEqual([{ cpv: '72500000' }]);
      expect((await db.query(`SELECT code FROM cpvs WHERE code LIKE '%-%'`)).rows).toEqual([]);
      // Buyers of other sources keep their region.
      expect((await db.query('SELECT nuts FROM buyers')).rows).toEqual([{ nuts: 'PL911' }]);
    }
  });

  it('migration 021 clears old TED buyer regions but never a real seat on replay', async () => {
    await persistNotice(db, 1, notice('1-2026'));
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES (900, 1, 'old', 'Old', 'old', 'ES618')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, buyer_id, nuts, raw) VALUES (900, 1, 'old', 900, 'ES618', '{"place-of-performance":["ES618"]}')`,
    );
    await db.query(migration('021_unify_cpv_and_buyer_seat.sql'));
    const rows = await db.query('SELECT source_ref, nuts FROM buyers ORDER BY source_ref');
    expect(rows.rows).toEqual([
      { source_ref: 'ministerio de prueba|ESP', nuts: 'ES300' },
      { source_ref: 'old', nuts: null },
    ]);
    expect((await db.query('SELECT nuts FROM tenders WHERE id = 900')).rows).toEqual([{ nuts: 'ES618' }]);
  });

  it('a sub-region returns only contracts performed there or buyers seated there', async () => {
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts) VALUES
         (1, 1, 'mad', 'Madrid', 'madrid', 'ESP', 'ES300'),
         (2, 1, 'sev', 'Sevilla', 'sevilla', 'ESP', 'ES618'),
         (3, 1, 'unk', 'Unknown', 'unknown', 'ESP', NULL)`,
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, signal_type, window_start, window_end, confidence)
       SELECT id, id, '72000000', 'duration_expiry', CURRENT_DATE - 1, CURRENT_DATE + 30, 'medium' FROM buyers`,
    );
    const ids = async (region: string): Promise<number[]> => {
      const q = buildRenewalsQuery(renewalsQuerySchema.parse({ region }));
      return (await db.query(q.text, q.values)).rows.map((r) => Number(r.id)).sort();
    };
    expect(await ids('ES61')).toEqual([2]);
    expect(await ids('ES30')).toEqual([1]);
    expect(await ids('ES')).toEqual([1, 2, 3]);
  });
});
