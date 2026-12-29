// The 14-day no-card trial must include the weekly medium/high radar digest
// that paid Radar sells, using the existing digest machinery and unsubscribe.

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import { sendCustomerRadarDigest, type RadarMailMessage } from '../../src/obs/customer-radar.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

const MIGRATIONS = ['007_demo_requests', '008_demo_funnel', '012_radar_digest', '016_competitive_plan'];

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function dbWithRadar() {
  const db = await makeTestDb();
  for (const file of MIGRATIONS) {
    await db.query(readFileSync(new URL(`../../migrations/${file}.sql`, import.meta.url), 'utf8'));
  }
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
     VALUES (1, 1, 'b1', 'Ayuntamiento de Test', 'ayuntamiento de test', 'ESP', 'ES511')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'c1', 'Soft SL', 'soft sl')`,
  );
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts)
     VALUES (1, 1, '111-2026', 'Servicios de ciberseguridad', '72000000', $1, 1, 'ES511')`,
    [isoInDays(-10)],
  );
  await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'a1', $1)`, [isoInDays(-400)]);
  await db.query(
    `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date)
     VALUES (1, 1, 1, 1, '72000000', 'Mantenimiento ciber', 120000, 'EUR', $1)`,
    [isoInDays(220)],
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis)
     VALUES (1, 1, '72000000', 1, 1, 'duration_expiry', $1, $2, 'medium', '{"rule":"explicit_end_date"}'::jsonb)`,
    [isoInDays(130), isoInDays(310)],
  );
  return db;
}

describe('trial includes the weekly medium/high radar', () => {
  const apps: Array<{ close: () => Promise<unknown> }> = [];
  afterEach(async () => {
    while (apps.length) await apps.pop()?.close();
  });

  it('enrols a new trial email onto the weekly radar without requiring a separate demo signup', async () => {
    const db = await dbWithRadar();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    apps.push(app);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/trial',
      payload: { email: 'trial@example.com', countries: ['ES'], cpv: ['72'] },
    });
    expect(res.statusCode).toBe(201);
    const lead = await db.query(`SELECT email, channel, unsubscribed_at FROM demo_requests WHERE lower(email) = 'trial@example.com'`);
    expect(lead.rows).toHaveLength(1);
    expect(lead.rows[0].unsubscribed_at).toBeNull();
    await db.end();
  });

  it('sends the weekly digest to an active trial address and skips unsubscribed or expired trials', async () => {
    const db = await dbWithRadar();
    await db.query(
      `INSERT INTO api_clients (key_hash, kind, email, calls_remaining, expires_at) VALUES
        ('hash-active', 'trial', 'active-trial@example.com', 25, now() + interval '10 days'),
        ('hash-expired', 'trial', 'expired-trial@example.com', 25, now() - interval '1 day'),
        ('hash-unsub', 'trial', 'unsub-trial@example.com', 25, now() + interval '10 days')`,
    );
    await db.query(
      `INSERT INTO demo_requests (email, channel, status) VALUES
        ('active-trial@example.com', 'trial', 'used'),
        ('expired-trial@example.com', 'trial', 'used'),
        ('unsub-trial@example.com', 'trial', 'used')`,
    );
    await db.query(`UPDATE demo_requests SET unsubscribed_at = now() WHERE email = 'unsub-trial@example.com'`);

    const sent: RadarMailMessage[] = [];
    const result = await sendCustomerRadarDigest({
      db,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
      resendApiKey: 're_test',
      from: 'EU Tenders AI <hola@example.com>',
      baseUrl: 'https://eutendersai.com',
      operatorKey: 'test-operator-key',
      now: new Date('2026-12-29T12:00:00Z'),
      deliver: async (message) => {
        sent.push(message);
        return true;
      },
    });
    expect(result.blocked).toBeNull();
    expect(sent.map((m) => m.to)).toEqual(['active-trial@example.com']);
    expect(sent[0].html).toMatch(/medium|high|Mantenimiento ciber/i);
    await db.end();
  });

  it('states in landing, pricing, trial email and terms what the trial includes', async () => {
    const db = await dbWithRadar();
    const config = makeTestConfig({ trialEnabled: true, resendApiKey: 're_test_trial_0000000000000000000000' });
    const app = await buildServer(config, db);
    registerWeb(app, config, db);
    apps.push(app);
    const home = await app.inject({ method: 'GET', url: '/' });
    const homeEs = await app.inject({ method: 'GET', url: '/es' });
    const pricing = await app.inject({ method: 'GET', url: '/pricing' });
    const pricingEs = await app.inject({ method: 'GET', url: '/es/pricing' });
    const terms = await app.inject({ method: 'GET', url: '/terms' });
    const termsEs = await app.inject({ method: 'GET', url: '/es/terms' });

    for (const body of [home.body, pricing.body, terms.body]) {
      expect(body).toMatch(/14-day/i);
      expect(body).toMatch(/weekly/i);
      expect(body).toMatch(/25/);
    }
    for (const body of [homeEs.body, pricingEs.body, termsEs.body]) {
      expect(body).toMatch(/14 d[ií]as/i);
      expect(body).toMatch(/semanal|cada lunes/i);
      expect(body).toMatch(/25/);
    }
    expect(terms.body).toMatch(/trial/i);
    expect(termsEs.body).toMatch(/trial|prueba/i);
    await db.end();
  });
});
