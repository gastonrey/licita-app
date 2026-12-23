// What the weekly email, the public preview and the paid list show: contracts
// ending in 6 to 12 months, nearest first, one row per procedure, without tiny
// or very short contracts. GET /v1/renewals keeps returning every signal.

import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { dateStr } from '../../src/api/routes/common.js';
import { radarPreviewData, type RadarPreviewQuery } from '../../src/api/routes/radar.js';
import { buildRenewalsQuery } from '../../src/api/routes/renewals.js';
import { renewalsQuerySchema } from '../../src/api/validate.js';
import { renderCustomerRadarEmail } from '../../src/obs/customer-radar.js';
import { radarScript } from '../../src/web/preview-script.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';

interface Seed {
  id: number;
  tender?: number;
  end: number | null;
  start?: number | null;
  months?: number | null;
  value?: number | null;
  currency?: string | null;
  company?: number | null;
  type?: string;
  rule?: string;
}

interface Row {
  id: number;
  signal_type: string;
  incumbent: { name: string } | null;
  contract: { end_date: string; end_date_kind: string; value: number | null };
  procedure: { awards: number; suppliers: number };
}

const day = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

let pg: EmbeddedTestDb;

async function seed(rows: Seed[]): Promise<void> {
  const { db } = pg;
  await db.query('TRUNCATE forecast_signals, contract_events, contracts, awards, tenders CASCADE');
  for (const r of rows) {
    const tender = r.tender ?? r.id;
    const company = r.company === undefined ? 1 : r.company;
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts)
       VALUES ($1, 1, $2, $3, '72000000', CURRENT_DATE - 30, 1, 'ES300') ON CONFLICT DO NOTHING`,
      [tender, `${tender}-2026`, `Procedure ${tender}`],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES ($1, $2, $3, CURRENT_DATE - 40)`,
      [r.id, tender, `${tender}-2026#${r.id}`],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, start_date, end_date, duration_months)
       VALUES ($1, $1, 1, $2, '72000000', $3, $4, $5, $6, $7, $8)`,
      [
        r.id, company, `Procedure ${tender}`, r.value ?? null, r.currency === undefined ? 'EUR' : r.currency,
        r.start == null ? null : day(r.start), r.end == null ? null : day(r.end), r.months ?? null,
      ],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES ($1, 1, '72000000', $2, $1, $3, $4, $5, 'medium', $6)`,
      [r.id, company, r.type ?? 'duration_expiry', day((r.end ?? 200) - 90), day((r.end ?? 200) + 90),
        JSON.stringify({ rule: r.rule ?? 'explicit_end_date' })],
    );
  }
}

async function list(q: Partial<RadarPreviewQuery> = {}, limit?: number) {
  const data = await radarPreviewData(pg.db, { window_months: 12, ...q }, limit);
  return { ...(data.renewals as { rows: Row[]; shown: number; total: number }), filters: data.filters };
}
const ids = (rows: Row[]) => rows.map((r) => r.id);

beforeAll(async () => {
  pg = await startEmbeddedTestDb(55477, 'licita-radar-list-');
  await pg.db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await pg.db.query(`INSERT INTO cpvs (code) VALUES ('72000000') ON CONFLICT DO NOTHING`);
  await pg.db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts) VALUES (1, 1, 'b1', 'Buyer', 'buyer', 'ESP', 'ES300')`,
  );
  await pg.db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES
      (1, 1, 'c1', 'Alfa SL', 'alfa sl'), (2, 1, 'c2', 'Beta SL', 'beta sl')`,
  );
}, 120_000);

afterAll(async () => {
  if (pg) await pg.stop();
}, 30_000);

describe('radar list rules (PostgreSQL)', () => {
  it('lists contracts ending in 6 to 12 months, nearest first', async () => {
    await seed([
      { id: 1, end: 350 }, { id: 2, end: 200 }, { id: 3, end: 90 }, { id: 4, end: 400 }, { id: 5, end: -10 },
      { id: 6, end: 250, type: 'framework_expiry' }, { id: 7, end: null },
      { id: 8, end: 210, type: 'recurrence' },
    ]);
    const got = await list();
    expect(ids(got.rows)).toEqual([2, 6, 1]);
    expect(got.total).toBe(3);
  });

  it('keeps window_months=6 for contracts ending within the next 6 months', async () => {
    await seed([{ id: 1, end: 200 }, { id: 2, end: 90 }, { id: 3, end: 10 }, { id: 4, end: -1 }]);
    const got = await list({ window_months: 6 });
    expect(ids(got.rows)).toEqual([3, 2]);
    expect(got.total).toBe(2);
  });

  it('shows one row per procedure, counts its awards and fills the page with other procedures', async () => {
    await seed([
      { id: 1, tender: 50, end: 220, value: 90_000 },
      { id: 2, tender: 50, end: 210, value: 20_000 },
      { id: 3, tender: 50, end: 210, value: 40_000, company: 2 },
      { id: 4, end: 230 }, { id: 5, end: 240 },
    ]);
    const got = await list({}, 2);
    expect(ids(got.rows)).toEqual([3, 4]);
    expect(got.rows[0].procedure).toEqual({ awards: 3, suppliers: 2 });
    expect(got.rows[0].contract.value).toBe(40_000);
    expect(got.rows[0].incumbent?.name).toBe('Beta SL');
    expect(got.rows[1].procedure).toEqual({ awards: 1, suppliers: 1 });
    expect(got.shown).toBe(2);
    expect(got.total).toBe(3);
  });

  it('leaves out contracts under 15,000 EUR but keeps unknown amounts and other currencies', async () => {
    await seed([
      { id: 1, end: 200, value: 14_999.99 }, { id: 2, end: 201, value: 15_000 }, { id: 3, end: 202, value: null },
      { id: 4, end: 203, value: 9_000, currency: 'PLN' }, { id: 5, end: 204, value: 9_000, currency: null },
      { id: 6, end: 205, value: 0 },
    ]);
    const got = await list();
    expect(ids(got.rows)).toEqual([2, 3, 4, 5, 6]);
    expect(got.total).toBe(5);
  });

  it('leaves out contracts lasting under 6 months but keeps an unknown length', async () => {
    await seed([
      { id: 1, end: 200, months: 4 }, { id: 2, end: 201, months: 6 }, { id: 3, end: 202, start: 100 },
      { id: 4, end: 203, start: 23 }, { id: 5, end: 204 }, { id: 6, end: 205, months: 5.91 },
      { id: 7, end: 206, start: 100, months: 4 },
    ]);
    const got = await list();
    // 5.91 is what ingestion stores for a published duration of 180 days.
    expect(ids(got.rows)).toEqual([2, 4, 5, 6]);
    expect(got.total).toBe(4);
  });

  it('gives the contract end date and says when it was estimated', async () => {
    await seed([{ id: 1, end: 200 }, { id: 2, end: 210, rule: 'derived_from_duration' }]);
    const got = await list();
    const stored = (await pg.db.query('SELECT end_date FROM contracts ORDER BY id')).rows.map((r) => dateStr(r.end_date));
    expect(got.rows.map((r) => [r.contract.end_date, r.contract.end_date_kind])).toEqual([
      [stored[0], 'reported'],
      [stored[1], 'estimated'],
    ]);
    expect(got.filters).toMatchObject({ window_months: 12 });
  });

  it('leaves GET /v1/renewals unfiltered', async () => {
    await seed([{ id: 1, end: 90, value: 500 }, { id: 2, tender: 9, end: 200 }, { id: 3, tender: 9, end: 200 }]);
    const q = buildRenewalsQuery(renewalsQuerySchema.parse({ window_months: 12 }));
    const res = await pg.db.query(q.text, q.values);
    expect(res.rows.map((r) => Number(r.id))).toEqual([1, 2, 3]);
  });
});

describe('weekly email rows', () => {
  const render = (locale: 'en' | 'es') => renderCustomerRadarEmail({
    rows: [{
      title: 'Support', buyer: 'Buyer', supplier: 'Alfa <SL>', moreSuppliers: 2, awards: 3, value: 40_000, currency: 'EUR',
      source: 'ted', contractEnd: '2027-07-10', endEstimated: true, confidence: 'low',
    }, {
      title: 'Licences', buyer: 'Buyer', supplier: null, value: null, currency: null, source: 'ted',
      contractEnd: '2027-08-01', confidence: 'medium',
    }],
    total: 2, filter: {}, radarUrl: 'https://x.test/radar', unsubscribeUrl: 'https://x.test/baja', locale,
  });

  it('shows contract end, current supplier and award count in both languages', () => {
    const en = render('en');
    expect(en).toContain('Contract ends: 10 July 2027 (estimated)');
    expect(en).toContain('Current supplier: Alfa &lt;SL&gt; and 2 more');
    expect(en).toContain('Awards in this procedure: 3');
    expect(en).toContain('Contract ends: 1 August 2027<');
    expect(en).toContain('Current supplier: Not reported');
    expect(en.match(/Awards in this procedure/g)).toHaveLength(1);
    expect(en).toContain('6 to 12 months');
    const es = render('es');
    expect(es).toContain('Fin del contrato: 10 de julio de 2027 (estimado)');
    expect(es).toContain('Proveedor actual: Alfa &lt;SL&gt; y 2 más');
    expect(es).toContain('Adjudicaciones en este procedimiento: 3');
    expect(es).toContain('Proveedor actual: No consta');
  });
});

describe('radar table in the browser', () => {
  it('shows contract end, estimate mark, award count and the other suppliers', async () => {
    const row = (over: object) => ({
      signal_type: 'duration_expiry', cpv: '72000000', confidence: 'medium', source: 'ted', source_ref: '1-2026', url: null,
      window_start: '2027-04-01', window_end: '2027-10-01', buyer: { name: 'Buyer' }, incumbent: { name: 'Alfa <SL>' }, ...over,
    });
    const rows = [
      row({
        contract: { title: 'Support', value: 40000, currency: 'EUR', end_date: '2027-07-10', end_date_kind: 'estimated' },
        procedure: { awards: 3, suppliers: 2 },
      }),
      row({
        contract: { title: 'Licences', value: null, currency: null, end_date: '2027-08-01', end_date_kind: 'reported' },
        procedure: { awards: 1, suppliers: 1 },
      }),
    ];
    const body = { data: { renewals: { rows, shown: 2, total: 2 }, opportunities: { rows: [], shown: 0, total: 0 } } };
    const dom = new JSDOM(
      `<html lang="en"><body><div id="radar-app" data-h-end="Contract end"><div id="radar-renewals"></div></div>${radarScript()}</body></html>`,
      {
        url: 'https://x.test/radar', runScripts: 'dangerously',
        beforeParse(window) {
          (window as unknown as { fetch: unknown }).fetch = async () => ({ ok: true, json: async () => body });
        },
      },
    );
    const el = dom.window.document;
    await vi.waitFor(() => expect(el.querySelectorAll('tbody tr')).toHaveLength(2));
    const cell = (tr: number, td: number) => el.querySelectorAll('tbody tr')[tr].querySelectorAll('td')[td].textContent;
    expect(el.querySelectorAll('th')[4].textContent).toBe('Contract end');
    expect(cell(0, 0)).toBe('SupportCPV 720000003 awards in this procedure');
    expect(cell(0, 2)).toBe('Alfa <SL>+1 more');
    expect(cell(0, 4)).toBe('Jul 10, 2027Estimated');
    expect(cell(1, 0)).toBe('LicencesCPV 72000000');
    expect(cell(1, 2)).toBe('Alfa <SL>');
    expect(cell(1, 4)).toBe('Aug 1, 2027');
  });
});
