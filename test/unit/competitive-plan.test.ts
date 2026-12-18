// Competitive-plan acceptance: renewal ranking, amount hygiene, public honesty,
// alerts, region/open tenders, plan entitlements. Tests are written before the
// new behaviour.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { buildServer } from '../../src/api/server.js';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { buildRenewalsQuery, compareRenewalSignals, SIGNAL_ORDER_SQL } from '../../src/api/routes/renewals.js';
import { demoData } from '../../src/api/routes/demo.js';
import { buildSearchQuery } from '../../src/api/routes/search.js';
import { searchQuerySchema, renewalsQuerySchema } from '../../src/api/validate.js';
import { contractAmount } from '../../src/domain/amounts.js';
import { parseTedNotice } from '../../src/ingest/normalize.js';
import {
  MIN_RECURRENCE_INTERVAL_DAYS,
  recurrenceSignals,
  type RecurrenceAwardRow,
} from '../../src/forecast/signals.js';
import { registerWeb } from '../../src/web/pages.js';
import {
  CUSTOMER_RADAR_LIMIT,
  PAID_RADAR_LIMIT,
  renderCustomerRadarEmail,
  sendCustomerRadarDigest,
  type RadarMailMessage,
} from '../../src/obs/customer-radar.js';
import { hashKey } from '../../src/pay/keys.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';
import type { TedNotice } from '../../src/domain/types.js';
import type { NotifyLogger } from '../../src/obs/notify.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function log(): NotifyLogger {
  return { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
}

describe('0.1 renewal ranking and recurrence hygiene', () => {
  it('orders expiry signals ahead of buyer recurrence, then by closeness of the window', () => {
    expect(SIGNAL_ORDER_SQL).toMatch(/duration_expiry/);
    expect(SIGNAL_ORDER_SQL).toMatch(/framework_expiry/);
    expect(SIGNAL_ORDER_SQL).toMatch(/recurrence/);
    const durationIdx = SIGNAL_ORDER_SQL.indexOf('duration_expiry');
    const recurrenceIdx = SIGNAL_ORDER_SQL.indexOf('recurrence');
    expect(durationIdx).toBeGreaterThan(-1);
    expect(recurrenceIdx).toBeGreaterThan(durationIdx);
    const ranked = [
      { id: 2, signal_type: 'duration_expiry', window_start: isoInDays(200), confidence: 'high' },
      { id: 7, signal_type: 'recurrence', window_start: isoInDays(10), confidence: 'low' },
      { id: 3, signal_type: 'duration_expiry', window_start: isoInDays(15), confidence: 'medium' },
      { id: 4, signal_type: 'duration_expiry', window_start: isoInDays(-30), confidence: 'medium' },
    ].sort((a, b) => compareRenewalSignals(a, b));
    expect(ranked.map((row) => row.id)).toEqual([3, 4, 2, 7]);
  });

  it('counts lots of the same notice as one award and drops a median of a few days', () => {
    const lots: RecurrenceAwardRow[] = [
      { buyer_id: 1, cpv_main: '72200000', award_date: '2026-01-10', winner_company_id: 1, contract_id: 1, source_ref: '100-2026#0' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2026-01-10', winner_company_id: 2, contract_id: 2, source_ref: '100-2026#1' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2026-01-13', winner_company_id: 3, contract_id: 3, source_ref: '101-2026#0' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2026-01-16', winner_company_id: 4, contract_id: 4, source_ref: '102-2026' },
    ];
    expect(MIN_RECURRENCE_INTERVAL_DAYS).toBeGreaterThanOrEqual(90);
    expect(recurrenceSignals(lots)).toEqual([]);
  });

  it('keeps a credible yearly cadence after collapsing same-notice lots', () => {
    const rows: RecurrenceAwardRow[] = [
      { buyer_id: 1, cpv_main: '72200000', award_date: '2023-01-01', winner_company_id: 1, contract_id: 1, source_ref: 'a#0' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2023-01-01', winner_company_id: 2, contract_id: 2, source_ref: 'a#1' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2024-01-01', winner_company_id: 1, contract_id: 3, source_ref: 'b' },
      { buyer_id: 1, cpv_main: '72200000', award_date: '2025-01-01', winner_company_id: 1, contract_id: 4, source_ref: 'c' },
    ];
    const signals = recurrenceSignals(rows);
    expect(signals).toHaveLength(1);
    expect(signals[0].basis.evidence_count).toBe(3);
    expect(Number(signals[0].basis.median_interval_days)).toBeGreaterThanOrEqual(MIN_RECURRENCE_INTERVAL_DAYS);
  });

  it('ranks a close duration_expiry above a high-confidence recurrence whose contract ends years later', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES
        (1, 1, 'b1', 'Buyer DE', 'buyer de', 'DE300')`,
    );
    await db.query(
      `INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'c1', 'Holder GmbH', 'holder gmbh')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts) VALUES
        (1, 1, 'exp-1', 'Expiring support', '72000000', $1, 1, 'DE300'),
        (2, 1, 'far-1', 'Long SAP framework', '72000000', $1, 1, 'DE300')`,
      [isoInDays(-20)],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date, winner_company_id) VALUES
        (1, 1, 'exp-1', $1, 1), (2, 2, 'far-1', $1, 1)`,
      [isoInDays(-400)],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date, framework) VALUES
        (1, 1, 1, 1, '72000000', 'Expiring support', 120000, 'EUR', $1, false),
        (2, 2, 1, 1, '72000000', 'Long SAP framework', 900000, 'EUR', $2, true)`,
      [isoInDays(80), isoInDays(2400)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis) VALUES
        (1, 1, '72000000', 1, 1, 'duration_expiry', $1, $2, 'medium', '{"rule":"explicit_end_date"}'::jsonb),
        (2, 1, '72', 1, 2, 'recurrence', $3, $4, 'high', '{"window_rule":"last_award + median_interval ± 25%","evidence_count":4}'::jsonb)`,
      [isoInDays(20), isoInDays(80), isoInDays(10), isoInDays(40)],
    );
    const data = await radarPreviewData(db, { window_months: 12, region: 'DE' });
    const rows = (data.renewals as { rows: Array<{ id: number; signal_type: string; contract: { end_date: string | null } | null }> }).rows;
    expect(rows[0].signal_type).toBe('duration_expiry');
    expect(rows.map((row) => row.id)[0]).toBe(1);
    const recurrence = rows.find((row) => row.signal_type === 'recurrence');
    if (recurrence) {
      expect(recurrence.contract?.end_date && recurrence.contract.end_date > isoInDays(400)).toBe(true);
    }
    await db.end();
  });
});

describe('0.2 amount hygiene', () => {
  it('treats zero, negative and non-numeric amounts as null', () => {
    expect(contractAmount(0)).toBeNull();
    expect(contractAmount(-1)).toBeNull();
    expect(contractAmount('0')).toBeNull();
    expect(contractAmount('nope')).toBeNull();
    expect(contractAmount(120000)).toBe(120000);
  });

  it('does not persist a TED total-value of 0 or -1 as a contract amount', () => {
    const notice = {
      'publication-number': ['1-2026'],
      'buyer-name': [{ spa: ['Buyer'] }],
      'classification-cpv': ['72000000'],
      'winner-name': [{ spa: ['Winner'] }],
      'total-value': 0,
      'total-value-cur': ['EUR'],
    } as unknown as TedNotice;
    expect(parseTedNotice(notice)[0].value).toBeNull();
    const negative = { ...notice, 'total-value': -1 } as unknown as TedNotice;
    expect(parseTedNotice(negative)[0].value).toBeNull();
  });

  it('never paints 0 or a negative as a radar contract amount, and labels a framework ceiling', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'b1', 'Buyer', 'buyer')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, deadline) VALUES
        (1, 1, 'z-1', 'Zero value', '72000000', $1, 1, $2)`,
      [isoInDays(-5), `${isoInDays(20)}T00:00:00Z`],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'z-1', $1)`, [isoInDays(-40)]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date, framework) VALUES
        (1, 1, 1, '72000000', 'Zero value', 0, 'EUR', $1, true)`,
      [isoInDays(60)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis) VALUES
        (1, 1, '72000000', 1, 'framework_expiry', $1, $2, 'medium', '{"rule":"explicit_end_date"}'::jsonb)`,
      [isoInDays(10), isoInDays(70)],
    );
    const data = await radarPreviewData(db, { window_months: 12 });
    const row = (data.renewals as { rows: Array<{ contract: { value: number | null; value_kind?: string | null } | null }> }).rows[0];
    expect(row.contract?.value).toBeNull();
    expect(row.contract?.value_kind).toBe('ceiling');
    await db.end();
  });
});

describe('0.3 public honesty', () => {
  it('serves the live preview sample on the homepage when the index has rows', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'b1', 'Live Buyer', 'live buyer')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id) VALUES
        (1, 1, 'live-1', 'Live cyber support', '72000000', $1, 1)`,
      [isoInDays(-3)],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'live-1', $1)`, [isoInDays(-30)]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date) VALUES
        (1, 1, 1, '72000000', 'Live cyber support', 88000, 'EUR', $1)`,
      [isoInDays(50)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis) VALUES
        (1, 1, '72000000', 1, 'duration_expiry', $1, $2, 'medium', '{"rule":"explicit_end_date"}'::jsonb)`,
      [isoInDays(10), isoInDays(70)],
    );
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig({ placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false } }), db);
    const en = await app.inject({ method: 'GET', url: '/' });
    const es = await app.inject({ method: 'GET', url: '/es' });
    expect(en.body).toContain('Live cyber support');
    expect(en.body).not.toMatch(/empty index in this environment/i);
    expect(es.body).toContain('Live cyber support');
    expect(es.body).not.toMatch(/índice vacío/i);
    await app.close();
    await db.end();
  });

  it('shows an explicit loading state on the homepage when no database is wired', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());
    const res = await app.inject({ method: 'GET', url: '/' });
    const text = new JSDOM(res.body).window.document.getElementById('renewal-table')?.textContent ?? '';
    expect(text).toMatch(/Loading the index sample/i);
    expect(text).not.toMatch(/empty index in this environment/i);
    await app.close();
  });

  it('publishes live source counts and last ingestion on /status and GET /v1/demo', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'placsp', 'PLACSP')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date) VALUES
        (1, 1, 't-1', 'TED row', '72000000', '2024-01-15'),
        (2, 2, 'p-1', 'PLACSP row', '72000000', '2018-03-01')`,
    );
    await db.query(
      `INSERT INTO ingest_runs (source, finished_at, records, ok) VALUES
        ('ted', '2026-12-17T04:00:00Z', 1, true),
        ('placsp', '2026-12-17T04:10:00Z', 1, true)`,
    );
    const demo = await demoData(db, {}, true);
    const meta = demo.source_metadata as Array<{ source: string; last_ingestion: string | null; records: number | null }>;
    expect(meta.find((row) => row.source === 'ted')?.last_ingestion).toBeTruthy();
    expect(meta.find((row) => row.source === 'placsp')?.records).toBe(1);

    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig({ placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false } }), db);
    const status = await app.inject({ method: 'GET', url: '/status' });
    expect(status.body).toMatch(/TED/);
    expect(status.body).toMatch(/PLACSP/);
    expect(status.body).toMatch(/2024-01-15|15 Jan 2024|2024/);
    expect(status.body).toMatch(/live index|operational/i);
    await app.close();
    await db.end();
  });
});

describe('0.4 trustworthy alerts', () => {
  it('persists CPV, region and locale from a no-JS form POST', async () => {
    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/008_demo_funnel.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/016_competitive_plan.sql', import.meta.url), 'utf8'));
    resetPayments();
    const app = await buildServer(makeTestConfig(), db);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=homepage',
      headers: { 'content-type': 'application/x-www-form-urlencoded', referer: 'http://localhost/es' },
      payload: 'email=alert%40example.com&cpv=72&region=DE&locale=es',
    });
    expect(res.statusCode).toBe(303);
    const row = (await db.query(`SELECT cpv, region, locale FROM demo_requests WHERE email = 'alert@example.com'`)).rows[0] as {
      cpv: string;
      region: string;
      locale: string;
    };
    expect(row).toMatchObject({ cpv: '72', region: 'DE', locale: 'es' });
    await app.close();
    await db.end();
    resetPayments();
  });

  it('sends the weekly mail in the signup language and does not call recurrence a renewal', async () => {
    const htmlEs = renderCustomerRadarEmail({
      rows: [{
        title: 'Soporte',
        buyer: 'Buyer',
        value: 1000,
        currency: 'EUR',
        source: 'ted',
        windowStart: '2026-12-20',
        confidence: 'medium',
        signalType: 'duration_expiry',
      }],
      total: 1,
      filter: { cpv: '72', region: 'DE' },
      radarUrl: 'https://eutendersai.com/es/radar',
      unsubscribeUrl: 'https://eutendersai.com/radar/baja?token=abc',
      locale: 'es',
    });
    expect(htmlEs).toContain('lang="es"');
    expect(htmlEs).toMatch(/radar semanal|Tu radar/i);

    const htmlCadence = renderCustomerRadarEmail({
      rows: [{
        title: 'Cadencia',
        buyer: 'Buyer',
        value: null,
        currency: null,
        source: 'ted',
        windowStart: '2026-12-20',
        confidence: 'high',
        signalType: 'recurrence',
      }],
      total: 1,
      filter: {},
      radarUrl: 'https://eutendersai.com/radar',
      unsubscribeUrl: 'https://eutendersai.com/radar/baja?token=abc',
      locale: 'en',
    });
    expect(htmlCadence.toLowerCase()).toContain('buyer award pattern');
    expect(htmlCadence.toLowerCase()).not.toMatch(/estimated renewal date/);
  });

  it('keeps the free mail at 5 rows and lets a paid Radar subscriber receive more of the market list', async () => {
    expect(CUSTOMER_RADAR_LIMIT).toBe(5);
    expect(PAID_RADAR_LIMIT).toBeGreaterThan(5);
    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/008_demo_funnel.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/012_radar_digest.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/016_competitive_plan.sql', import.meta.url), 'utf8'));
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES (1, 1, 'b1', 'Buyer', 'buyer', 'DE300')`);
    for (let i = 1; i <= 7; i += 1) {
      await db.query(
        `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts) VALUES ($1, 1, $2, $3, '72000000', $4, 1, 'DE300')`,
        [i, `n-${i}`, `Contract ${i}`, isoInDays(-10)],
      );
      await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES ($1, $1, $2, $3)`, [i, `n-${i}`, isoInDays(-40)]);
      await db.query(
        `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date) VALUES ($1, $1, 1, '72000000', $2, 10000, 'EUR', $3)`,
        [i, `Contract ${i}`, isoInDays(40 + i)],
      );
      await db.query(
        `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis)
         VALUES ($1, 1, '72000000', $1, 'duration_expiry', $2, $3, 'medium', '{"rule":"explicit_end_date"}'::jsonb)`,
        [i, isoInDays(10 + i), isoInDays(50 + i)],
      );
    }
    await db.query(
      `INSERT INTO demo_requests (email, channel, source_url, cpv, region, locale) VALUES
        ('free@example.com', 'homepage', '/v1/demo/request', '72', 'DE', 'en')`,
    );
    const sent: RadarMailMessage[] = [];
    await sendCustomerRadarDigest({
      db,
      log: log(),
      resendApiKey: 're_test',
      from: 'EU Tenders AI <radar@example.com>',
      baseUrl: 'https://eutendersai.com',
      operatorKey: 'test-operator-key',
      now: new Date('2026-12-14T12:00:00Z'),
      deliver: async (message) => {
        sent.push(message);
        return true;
      },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].html.match(/<li /g)?.length ?? 0).toBe(5);
    await db.end();
  });
});

describe('1.1 region, open deadlines and multilingual search', () => {
  it('filters radar renewals by place-of-performance NUTS, matching search', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES
        (1, 1, 'es-buyer', 'Madrid buyer', 'madrid buyer', 'ES300'),
        (2, 1, 'de-buyer', 'Berlin buyer', 'berlin buyer', 'DE300')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts) VALUES
        (1, 1, 'es-t', 'Work in Germany', '72000000', $1, 1, 'DE300'),
        (2, 1, 'de-t', 'Work in Spain', '72000000', $1, 2, 'ES300')`,
      [isoInDays(-8)],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'es-t', $1), (2, 2, 'de-t', $1)`,
      [isoInDays(-20)],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, end_date) VALUES
        (1, 1, 1, '72000000', 'Work in Germany', $1),
        (2, 2, 2, '72000000', 'Work in Spain', $1)`,
      [isoInDays(40)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence) VALUES
        (1, 1, '72000000', 1, 'duration_expiry', $1, $2, 'medium'),
        (2, 2, '72000000', 2, 'duration_expiry', $1, $2, 'medium')`,
      [isoInDays(10), isoInDays(50)],
    );
    const de = await radarPreviewData(db, { window_months: 12, region: 'DE' });
    const ids = (de.renewals as { rows: Array<{ id: number }> }).rows.map((row) => row.id);
    expect(ids).toEqual([1]);
    await db.end();
  });

  it('keeps only opportunities whose deadline is still open', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, deadline) VALUES
        (1, 1, 'open-1', 'Open IT tender', '72000000', $1, $2),
        (2, 1, 'closed-1', 'Closed IT tender', '72000000', $1, $3),
        (3, 1, 'nodate-1', 'No deadline tender', '72000000', $1, NULL)`,
      [isoInDays(-4), `${isoInDays(12)}T12:00:00Z`, `${isoInDays(-3)}T12:00:00Z`],
    );
    const data = await radarPreviewData(db, { window_months: 12 });
    const titles = (data.opportunities as { rows: Array<{ title: string }>; total: number }).rows.map((row) => row.title);
    expect(titles).toEqual(['Open IT tender']);
    expect((data.opportunities as { total: number }).total).toBe(1);
    await db.end();
  });

  it('searches with simple unaccented full text so a German title can match', () => {
    const q = searchQuerySchema.parse({ q: 'Softwareentwicklung' });
    const { text } = buildSearchQuery(q);
    expect(text).toContain("plainto_tsquery('simple'");
    expect(text).toContain('unaccent');
    expect(text).not.toContain("plainto_tsquery('spanish'");
  });
});

describe('1.2 plan entitlements', () => {
  it('lets a Radar subscriber read more than 5 renewal rows and rejects an anonymous caller', async () => {
    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/008_demo_funnel.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/016_competitive_plan.sql', import.meta.url), 'utf8'));
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'b1', 'Buyer', 'buyer')`);
    for (let i = 1; i <= 6; i += 1) {
      await db.query(
        `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id) VALUES ($1, 1, $2, $3, '72000000', $4, 1)`,
        [i, `p-${i}`, `Paid ${i}`, isoInDays(-2)],
      );
      await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES ($1, $1, $2, $3)`, [i, `p-${i}`, isoInDays(-10)]);
      await db.query(
        `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, end_date) VALUES ($1, $1, 1, '72000000', $2, $3)`,
        [i, `Paid ${i}`, isoInDays(30)],
      );
      await db.query(
        `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence)
         VALUES ($1, 1, '72000000', $1, 'duration_expiry', $2, $3, 'medium')`,
        [i, isoInDays(8), isoInDays(40)],
      );
    }
    const key = 'lct_testradarkeyvalue0001';
    await db.query(
      `INSERT INTO api_clients (key_hash, kind, email, plan, current_period_end) VALUES ($1, 'creem', 'radar@example.com', 'radar', $2)`,
      [hashKey(key), isoInDays(20)],
    );
    resetPayments();
    const app = await buildServer(makeTestConfig(), db);
    const denied = await app.inject({ method: 'GET', url: '/v1/radar/list' });
    expect(denied.statusCode).toBe(401);
    const ok = await app.inject({ method: 'GET', url: '/v1/radar/list', headers: { 'x-client-key': key } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data.renewals.rows.length).toBeGreaterThan(5);
    await app.close();
    await db.end();
    resetPayments();
  });

  it('lets Pro open buyer and incumbent context, and lets Team invite five seats', async () => {
    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/008_demo_funnel.sql', import.meta.url), 'utf8'));
    await db.query(readFileSync(new URL('../../migrations/016_competitive_plan.sql', import.meta.url), 'utf8'));
    const proKey = 'lct_testprokeyvalue000001';
    const teamKey = 'lct_testteamkeyvalue00001';
    await db.query(
      `INSERT INTO api_clients (id, key_hash, kind, email, plan, current_period_end) VALUES
        (1, $1, 'creem', 'pro@example.com', 'pro', $3),
        (2, $2, 'creem', 'team@example.com', 'team', $3)`,
      [hashKey(proKey), hashKey(teamKey), isoInDays(20)],
    );
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm) VALUES (9, 1, 'b9', 'Org', 'org')`);
    await db.query(`INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES (8, 1, 'c8', 'Holder', 'holder')`);
    resetPayments();
    const app = await buildServer(makeTestConfig(), db);
    const buyer = await app.inject({ method: 'GET', url: '/v1/plans/buyers/9', headers: { 'x-client-key': proKey } });
    expect(buyer.statusCode).toBe(200);
    const company = await app.inject({ method: 'GET', url: '/v1/plans/companies/8', headers: { 'x-client-key': proKey } });
    expect(company.statusCode).toBe(200);
    const radarDenied = await app.inject({
      method: 'GET',
      url: '/v1/plans/buyers/9',
      headers: { 'x-client-key': 'lct_not-a-real-key-value' },
    });
    expect([401, 403]).toContain(radarDenied.statusCode);

    for (const email of ['a@example.com', 'b@example.com', 'c@example.com', 'd@example.com', 'e@example.com']) {
      const invited = await app.inject({
        method: 'POST',
        url: '/v1/team/invites',
        headers: { 'x-client-key': teamKey, 'content-type': 'application/json' },
        payload: { email },
      });
      expect(invited.statusCode).toBe(201);
    }
    const sixth = await app.inject({
      method: 'POST',
      url: '/v1/team/invites',
      headers: { 'x-client-key': teamKey, 'content-type': 'application/json' },
      payload: { email: 'f@example.com' },
    });
    expect(sixth.statusCode).toBe(409);
    await app.close();
    await db.end();
    resetPayments();
  });
});

describe('1.3 history and identity', () => {
  it('defaults the TED harvest window to 48 months so 12–36 month expiries have history', () => {
    const cfg = makeTestConfig();
    expect(cfg.ingestMonths).toBe(24); // test seam stays short; production default is asserted below
    const src = readFileSync(new URL('../../src/config.ts', import.meta.url), 'utf8');
    expect(src).toContain("env('INGEST_MONTHS', '48')");
  });

  it('shows a TED/PLACSP duplicate contract only once in renewals', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'placsp', 'PLACSP')`);
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'b1', 'Buyer', 'buyer')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id) VALUES
        (1, 1, 'ted-1', 'Shared contract', '72000000', $1, 1),
        (2, 2, 'pla-1', 'Shared contract', '72000000', $1, 1)`,
      [isoInDays(-15)],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'ted-1', $1), (2, 2, 'pla-1', $1)`,
      [isoInDays(-20)],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, end_date, dup_of) VALUES
        (2, 2, 1, '72000000', 'Shared contract', 50000, $1, NULL)`,
      [isoInDays(40)],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, end_date, dup_of) VALUES
        (1, 1, 1, '72000000', 'Shared contract', 50000, $1, 2)`,
      [isoInDays(40)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence) VALUES
        (1, 1, '72000000', 1, 'duration_expiry', $1, $2, 'medium'),
        (2, 1, '72000000', 2, 'duration_expiry', $1, $2, 'medium')`,
      [isoInDays(10), isoInDays(50)],
    );
    const data = await radarPreviewData(db, { window_months: 12 });
    expect((data.renewals as { total: number }).total).toBe(1);
    const q = renewalsQuerySchema.parse({ window_months: 12, page: 1, size: 20 });
    expect(buildRenewalsQuery(q).text).toContain('dup_of IS NULL');
    await db.end();
  });

  it('defaults compose harvest windows to 48 months so production matches the code default', () => {
    const prod = readFileSync(new URL('../../docker-compose.prod.yml', import.meta.url), 'utf8');
    const local = readFileSync(new URL('../../docker-compose.yml', import.meta.url), 'utf8');
    expect(prod).toContain('INGEST_MONTHS: ${INGEST_MONTHS:-48}');
    expect(local).toContain('INGEST_MONTHS: ${INGEST_MONTHS:-48}');
  });
});

describe('2.1 National below-threshold coverage copy', () => {
  it('names indexed national sources and does not claim skipped countries', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());
    const en = await app.inject({ method: 'GET', url: '/data' });
    const es = await app.inject({ method: 'GET', url: '/es/data' });
    expect(en.body).toMatch(/Germany/i);
    expect(en.body).toMatch(/France/i);
    expect(en.body).toMatch(/Netherlands/i);
    expect(en.body).toMatch(/Poland/i);
    expect(en.body).toMatch(/Latvia/i);
    expect(en.body).toMatch(/Greece/i);
    expect(en.body).toMatch(/Portugal/i);
    expect(en.body).not.toMatch(/German below-threshold notices<\/strong> — evaluated and not indexed/i);
    expect(en.body).toMatch(/Italy/i);
    expect(en.body).toMatch(/not indexed/i);
    expect(es.body).toMatch(/Alemania/i);
    expect(es.body).toMatch(/no indexad/i);
    await app.close();
  });
});
