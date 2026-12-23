// A country filter must mean that country. TED publishes some places of
// performance as an ISO alpha-3 country code (SWE, DNK, AUT) instead of a NUTS
// code, so a two-letter prefix match lost those notices and let Estonia (EST)
// into Spain (ES). Runs on real PostgreSQL because the SQL is the behavior.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSearchQuery } from '../../src/api/routes/search.js';
import { buildRenewalsQuery } from '../../src/api/routes/renewals.js';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { researchData } from '../../src/api/routes/research.js';
import { renewalsQuerySchema, searchQuerySchema } from '../../src/api/validate.js';
import { nutsInRegion, regionCountryCodes } from '../../src/domain/regions.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';

// id, buyer country, place of performance, title
const NOTICES: ReadonlyArray<readonly [number, string, string | null, string]> = [
  [1, 'ESP', 'ES300', 'Madrid platform'],
  [2, 'ESP', 'ESP', 'Spain-wide platform'],
  [3, 'EST', 'EST', 'Estonia-wide platform'],
  [4, 'EST', 'EE001', 'Tallinn platform'],
  [5, 'SWE', 'SWE', 'Sweden-wide platform'],
  [6, 'SWE', 'SE110', 'Stockholm platform'],
  [7, 'FR', null, 'French national platform'],
];

describe('country filter helpers', () => {
  it('matches NUTS codes and the country-level alpha-3 code of the same country only', () => {
    expect(nutsInRegion('ES300', 'ES')).toBe(true);
    expect(nutsInRegion('ESP', 'ES')).toBe(true);
    expect(nutsInRegion('EST', 'ES')).toBe(false);
    expect(nutsInRegion('EST', 'EE')).toBe(true);
    expect(nutsInRegion('SWE', 'se')).toBe(true);
    expect(nutsInRegion('DEA22', 'DEA')).toBe(true);
    expect(nutsInRegion('DEU', 'DEA')).toBe(false);
    expect(nutsInRegion(null, 'ES')).toBe(false);
  });

  it('knows every country code form the sources store', () => {
    expect(regionCountryCodes('FR')).toEqual(['FR', 'FRA']);
    expect(regionCountryCodes('EL')).toEqual(['EL', 'GRC', 'GR']);
    expect(regionCountryCodes('ZZ')).toEqual([]);
  });
});

describe('country filter (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55476, 'licita-country-');
    const { db } = pg;
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO cpvs (code) VALUES ('72000000') ON CONFLICT DO NOTHING`);
    await db.query(
      `INSERT INTO companies (id, source_id, source_ref, name, name_norm, country) VALUES
        (1, 1, 'c1', 'Maintenance Oy', 'maintenance oy', 'SWE'),
        (2, 1, 'c2', 'Nordic AI, AB', 'nordic ai, ab', 'SWE'),
        (3, 1, 'c3', 'Iberia AI SL', 'iberia ai sl', 'ESP')`,
    );
    for (const [id, country, nuts, title] of NOTICES) {
      await db.query(
        `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
         VALUES ($1, 1, $2, $3, $4, $5, $6)`,
        [id, `b${id}`, `Buyer AI ${id}`, `buyer ai ${id}`, country, nuts],
      );
      await db.query(
        `INSERT INTO tenders (id, source_id, source_ref, publication_date, deadline, buyer_id, title, cpv_main, nuts)
         VALUES ($1, 1, $2, CURRENT_DATE - 10, now() + interval '20 days', $1, $3, '72000000', $4)`,
        [id, `${id}-2026`, title, nuts],
      );
      await db.query(
        `INSERT INTO awards (id, tender_id, source_ref, award_date, winner_company_id)
         VALUES ($1, $1, $2, CURRENT_DATE - 10, $3)`,
        [id, `${id}-2026`, id === 6 ? 1 : id === 1 ? 3 : 2],
      );
      await db.query(
        `INSERT INTO contracts (id, award_id, buyer_id, company_id, title, cpv, start_date, end_date)
         VALUES ($1, $1, $1, 1, $2, '72000000', '2024-01-01', CURRENT_DATE + 220)`,
        [id, title],
      );
      await db.query(
        `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence)
         VALUES ($1, $1, '72000000', 1, $1, 'duration_expiry', CURRENT_DATE - 1, CURRENT_DATE + 30, 'medium')`,
        [id],
      );
    }
    // An old AI notice and a fresh one that only mentions AI in its description.
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, publication_date, buyer_id, title, description, cpv_main, nuts) VALUES
        (20, 1, '20-2024', CURRENT_DATE - 700, 6, 'AI assistant', 'old', '72000000', 'SE110'),
        (21, 1, '21-2026', CURRENT_DATE - 1, 6, 'IT consultancy', 'may use artificial intelligence', '72000000', 'SE110'),
        (22, 1, '22-2026', CURRENT_DATE - 30, 6, 'KI-assistant for case files', 'chatbot', '72000000', 'SE110')`,
    );
  }, 120_000);

  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  const searchIds = async (region: string): Promise<number[]> => {
    const q = buildSearchQuery(searchQuerySchema.parse({ type: 'tender', region, to: undefined }));
    const res = await pg.db.query(q.text, q.values);
    return res.rows.map((r) => Number(r.row_id)).filter((id) => id < 20).sort((a, b) => a - b);
  };
  const renewalIds = async (region: string): Promise<number[]> => {
    const q = buildRenewalsQuery(renewalsQuerySchema.parse({ region }));
    const res = await pg.db.query(q.text, q.values);
    return res.rows.map((r) => Number(r.id)).sort((a, b) => a - b);
  };
  const radar = async (region?: string) => {
    const data = await radarPreviewData(pg.db, { window_months: 12, ...(region ? { region } : {}) });
    const leg = (key: string) => {
      const block = data[key] as { rows: Array<{ id: number }>; total: number };
      return { ids: block.rows.map((r) => r.id).sort((a, b) => a - b), total: block.total };
    };
    return { renewals: leg('renewals'), opportunities: leg('opportunities') };
  };

  it('search: includes country-level codes and keeps Estonia out of Spain', async () => {
    expect(await searchIds('ES')).toEqual([1, 2]);
    expect(await searchIds('EE')).toEqual([3, 4]);
    expect(await searchIds('SE')).toEqual([5, 6]);
    expect(await searchIds('SE1')).toEqual([6]);
  });

  it('renewals: same rule, plus the buyer country', async () => {
    expect(await renewalIds('ES')).toEqual([1, 2]);
    expect(await renewalIds('SE')).toEqual([5, 6]);
    expect(await renewalIds('FR')).toEqual([7]);
    // A sub-region must not pull in a whole country of national-portal buyers.
    expect(await renewalIds('FR1')).toEqual([]);
  });

  it('radar: same rule for rows and totals, and a notice with no place uses the buyer country', async () => {
    for (const [region, ids] of [['ES', [1, 2]], ['EE', [3, 4]], ['SE', [5, 6]], ['se', [5, 6]], ['FR', [7]]] as const) {
      const got = await radar(region);
      expect(got.renewals).toEqual({ ids, total: ids.length });
      expect(got.opportunities).toEqual({ ids, total: ids.length });
    }
    expect((await radar('FR1')).renewals.total).toBe(0);
    expect((await radar()).renewals.total).toBe(NOTICES.length);
  });

  it('research: recent notices only, title matches first, names as whole words inside the country', async () => {
    const data = await researchData(pg.db, 'AI Sweden', 10);
    const of = (type: string) => data.findings.filter((f) => f.type === type);
    expect(of('tender').map((f) => f.title)).toEqual(['KI-assistant for case files', 'IT consultancy']);
    expect(of('tender')[0].evidence).toContain('matched "KI" in title');
    expect(of('tender')[1].evidence).toContain('matched "artificial intelligence", not fully in title');
    // "Maintenance Oy" contains the letters "ai"; "Iberia AI SL" is Spanish.
    expect(of('opportunity').length).toBeGreaterThan(0);
    for (const f of of('opportunity')) {
      expect(f.evidence).toContain('company: Nordic AI, AB');
      expect(['Sweden-wide platform', 'Stockholm platform']).toContain(f.title);
    }
    expect(of('buyer').map((f) => f.title).sort()).toEqual(['Active buyer: Buyer AI 5', 'Active buyer: Buyer AI 6']);
  });
});
