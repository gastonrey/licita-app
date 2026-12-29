import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { registerWeb } from '../../src/web/pages.js';
import { renderCustomerRadarEmail } from '../../src/obs/customer-radar.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe('Spanish month labels', () => {
  it('renders Spanish month names on /es and never the English Sept abbreviation', async () => {
    const db = await makeTestDb();
    const end = isoInDays(250);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Ayuntamiento', 'ayuntamiento', 'ESP', 'ES30')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts)
       VALUES (1, 1, 't1', 'Servicio', '72000000', $1, 1, 'ES30')`,
      [isoInDays(-10)],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES (1, 1, 'a1', $1, $2)`, [
      isoInDays(-100),
      end,
    ]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date)
       VALUES (1, 1, 1, '72000000', 'Servicio', 120000, 'EUR', $1)`,
      [end],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (1, 1, '72000000', 1, 'duration_expiry', '2027-03-01', '2027-09-15', 'medium', $1::jsonb)`,
      [JSON.stringify({ rule: 'explicit_end_date', end_date: end })],
    );

    const preview = await radarPreviewData(db, { window_months: 12, min_confidence: 'low' });
    expect((preview.renewals as { rows: unknown[] }).rows.length).toBeGreaterThan(0);

    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig(), db);
    const es = await app.inject({ method: 'GET', url: '/es' });
    expect(es.statusCode).toBe(200);
    const html = es.body;
    expect(html).not.toMatch(/\bSept\b/);
    expect(html).toMatch(/\b(sept?|sep)\.?\s+2027\b/i);
    const en = await app.inject({ method: 'GET', url: '/' });
    expect(en.body).toMatch(/\bSept?\b/);
    const dom = new JSDOM(html);
    expect(dom.window.document.documentElement.lang).toBe('es');
    dom.window.close();
    await app.close();
    await db.end();
  });

  it('formats Spanish customer-radar dates with Spanish month names', () => {
    const html = renderCustomerRadarEmail({
      locale: 'es',
      rows: [
        {
          title: 'Servicio',
          buyer: 'Ayuntamiento',
          supplier: null,
          moreSuppliers: 0,
          awards: 1,
          value: 120000,
          currency: 'EUR',
          source: 'ted',
          contractEnd: '2027-09-15',
          endEstimated: false,
          endDateKind: 'reported',
          extension: null,
          confidence: 'medium',
          url: null,
          valueKind: null,
        },
      ],
      total: 1,
      radarUrl: 'https://example.test/es',
      unsubscribeUrl: 'https://example.test/unsub',
      filter: { cpv: '72', region: 'ES' },
    });
    expect(html).not.toMatch(/\bSept\b/);
    expect(html).toMatch(/septiembre/i);
  });
});
