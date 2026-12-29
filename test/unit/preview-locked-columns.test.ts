// The landing's trial columns are locked server-side: neither the anonymous
// HTML nor GET /v1/radar/preview may expose the incumbent, verified extension
// terms or buyer history. A trial key unlocks the full rows via /v1/radar/list.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { buildServer } from '../../src/api/server.js';
import { registerWeb } from '../../src/web/pages.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { generateKey, hashKey } from '../../src/pay/keys.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const INCUMBENT = 'Incumbente Secreta SL';
const EXTENSION_TEXT = 'Dos prórrogas de 12 meses';

async function seedLockedSample() {
  const db = await makeTestDb();
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
     VALUES (1, 1, 'b1', 'Ayuntamiento de Prueba', 'ayuntamiento de prueba', 'ESP', 'ES511')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm)
     VALUES (1, 1, 'c1', $1, 'incumbente secreta sl')`,
    [INCUMBENT],
  );
  const end = isoInDays(220);
  const extension = JSON.stringify({
    allowed: true,
    max_extensions: 2,
    extension_months: 12,
    text: EXTENSION_TEXT,
    source_ref: '111-2026',
  });
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, estimated_value, currency, nuts, deadline, procedure_ref, extension_options)
     VALUES
       (1, 1, '111-2026', 'Mantenimiento de red', '72000000', $1, 1, 180000, 'EUR', 'ES511', $2, 'proc-1', $3::jsonb),
       (2, 1, '222-2026', 'Soporte de aplicaciones', '72000000', $1, 1, 90000, 'EUR', 'ES511', $2, 'proc-2', NULL)`,
    [isoInDays(-10), `${isoInDays(20)}T12:00:00Z`, extension],
  );
  await db.query(
    `INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES
       (1, 1, 'a1', $1), (2, 2, 'a2', $1)`,
    [isoInDays(-400)],
  );
  await db.query(
    `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date) VALUES
       (1, 1, 1, 1, '72000000', 'Mantenimiento de red', 120000, 'EUR', $1),
       (2, 2, 1, 1, '72000000', 'Soporte de aplicaciones', 90000, 'EUR', $1)`,
    [end],
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis) VALUES
       (1, 1, '72000000', 1, 1, 'duration_expiry', $1, $2, 'high', $3::jsonb),
       (2, 1, '72000000', 1, 2, 'duration_expiry', $1, $2, 'medium', $4::jsonb)`,
    [
      isoInDays(130),
      isoInDays(310),
      JSON.stringify({
        rule: 'explicit_end_date',
        confidence_rule: 'high: the award notice carried an explicit end date and explicit extension terms',
        end_date: end,
        incumbent_company_id: 1,
        provenance: { page: 2, clause_quote: 'Plazo de ejecucion hasta 2027.', document_type: 'pcap' },
      }),
      JSON.stringify({ rule: 'explicit_end_date', end_date: end, incumbent_company_id: 1 }),
    ],
  );
  return db;
}

describe('landing trial columns are locked server-side', () => {
  it('redacts incumbent, extension terms and buyer history from GET /v1/radar/preview', async () => {
    const db = await seedLockedSample();
    const app = await buildServer(makeTestConfig(), db);
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/radar/preview' });
      expect(res.statusCode).toBe(200);
      const rows = res.json().data.renewals.rows as Array<Record<string, unknown>>;
      expect(rows).toHaveLength(2);

      expect(res.body).not.toContain(INCUMBENT);
      expect(res.body).not.toContain(EXTENSION_TEXT);
      for (const row of rows) {
        expect(row).not.toHaveProperty('incumbent');
        expect(row.locked).toEqual(['buyer_history', 'incumbent', 'extension_terms']);
        const basis = row.basis as Record<string, unknown>;
        expect(basis).not.toHaveProperty('incumbent_company_id');
      }
      const withExtension = rows.find(
        (row) => ((row.contract as { extension?: { allowed?: boolean } })?.extension?.allowed) === true,
      );
      expect(withExtension).toBeDefined();
      expect((withExtension!.contract as { extension: Record<string, unknown> }).extension).toEqual({ allowed: true });

      const withoutExtension = rows.find(
        (row) => (row.contract as { extension?: unknown } | null)?.extension == null,
      );
      expect(withoutExtension).toBeDefined();

      // The evidence stays public: clause quote and source link are unchanged.
      expect(res.body).toContain('Plazo de ejecucion hasta 2027.');

      const spec = (await app.inject({ method: 'GET', url: '/openapi.json' })).json() as {
        paths: Record<string, { get: { description: string } }>;
      };
      expect(spec.paths['/v1/radar/preview'].get.description).toMatch(/omits the trial-gated columns/i);
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });

  it('renders placeholders (never values) for the three trial columns on / and /es', async () => {
    const db = await seedLockedSample();
    const web = Fastify({ logger: false });
    registerWeb(web, makeTestConfig(), db);
    try {
      const en = await web.inject({ method: 'GET', url: '/' });
      expect(en.statusCode).toBe(200);
      for (const header of ['Buyer re-buy history', 'Current incumbent', 'Extension terms']) {
        expect(en.body).toContain(header);
      }
      expect(en.body).toContain('With extension');
      expect(en.body).toContain('Not reported');
      expect(en.body).not.toContain(INCUMBENT);
      expect(en.body).not.toContain(EXTENSION_TEXT);
      expect(en.body).not.toContain('ea-blurred');

      const dom = new JSDOM(en.body);
      const rows = [...dom.window.document.querySelectorAll('.ea-table tbody tr')];
      expect(rows.length).toBe(2);
      const locksPerRow = rows.map((row) => row.querySelectorAll('.ea-locked-cell').length);
      // row 1: buyer history + incumbent + extension terms; row 2: buyer history + incumbent.
      expect(locksPerRow.sort()).toEqual([2, 3]);
      dom.window.close();

      const es = await web.inject({ method: 'GET', url: '/es' });
      expect(es.body).toContain('Recompra del comprador');
      expect(es.body).toContain('Con prórroga');
      expect(es.body).not.toContain(INCUMBENT);
    } finally {
      await web.close();
      await db.end();
    }
  });

  it('returns the full rows with a trial key via GET /v1/radar/list', async () => {
    const db = await seedLockedSample();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    try {
      const key = generateKey();
      await db.query(
        `INSERT INTO api_clients (key_hash, kind, email, calls_remaining, expires_at)
         VALUES ($1, 'trial', 'locked-columns@example.com', 25, now() + interval '14 days')`,
        [hashKey(key)],
      );
      const res = await app.inject({
        method: 'GET',
        url: '/v1/radar/list?min_confidence=medium',
        headers: { 'x-client-key': key },
      });
      expect(res.statusCode).toBe(200);
      const rows = res.json().data.renewals.rows as Array<Record<string, unknown>>;
      const full = rows.find((row) => Number(row.id) === 1);
      expect(full).toBeDefined();
      expect(full!.incumbent).toMatchObject({ name: INCUMBENT });
      expect((full!.contract as { extension: Record<string, unknown> }).extension).toMatchObject({
        allowed: true,
        max_extensions: 2,
        extension_months: 12,
        text: EXTENSION_TEXT,
      });
      expect((full!.basis as Record<string, unknown>).incumbent_company_id).toBe(1);
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });
});
