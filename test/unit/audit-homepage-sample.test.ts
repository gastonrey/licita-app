// Homepage title/nav, live sample table, and the open-opportunity preview.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function seedPreviewIndex() {
  const db = await makeTestDb();
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'placsp', 'PLACSP'), (3, 'gr', 'KHMDHS'), (4, 'pl', 'BZP')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts) VALUES
      (1, 1, 'b1', 'Ayuntamiento de Terrassa', 'ayuntamiento de terrassa', 'ESP', 'ES51'),
      (2, 2, 'b2', 'Junta de Castilla y León', 'junta de castilla y leon', 'ESP', 'ES41'),
      (3, 3, 'b3', 'ΔΗΜΟΣ ΑΜΦΙΠΟΛΗΣ', 'dimos amfipolis', 'GRC', 'EL526'),
      (4, 4, 'b4', 'Gmina Maków', 'gmina makow', 'POL', 'PL10'),
      (5, 1, 'b5', 'Stadtwerke München', 'stadtwerke munchen', 'DEU', 'DE21')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES
      (1, 1, 'c1', 'Rocket Software B.v', 'rocket software b.v'),
      (2, 2, 'c2', 'WALINWA S.L.', 'walinwa s.l.')`,
  );

  const verified = isoInDays(247);
  const estimated = isoInDays(200);
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, estimated_value, currency, nuts, deadline) VALUES
      (1, 1, '644393-2024', 'Uniface licences', '48985000', $1, 1, 900000, 'EUR', 'ES51', $2),
      (2, 2, 'placsp:A2026/005516', 'Licencias', '48931000', $1, 2, 66000, 'EUR', 'ES41', $2),
      (10, 3, 'gr:1', 'Tiny Greek licence', '48000000', $1, 3, 8064, 'EUR', 'EL526', $3),
      (11, 3, 'gr:2', 'Tiny Greek NIS2', '72000000', $1, 3, 30000, 'EUR', 'EL526', $3),
      (12, 4, 'pl:1', 'Tiny Polish hardware', '48000000', $1, 4, 12000, 'EUR', 'PL10', $3),
      (13, 4, 'pl:2', 'Tiny Polish IT', '72000000', $1, 4, 18000, 'EUR', 'PL10', $3),
      (16, 3, 'gr:3', 'Tiny Greek cyber', '72000000', $1, 3, 9000, 'EUR', 'EL526', $3),
      (17, 3, 'gr:4', 'Tiny Greek software', '48000000', $1, 3, 11000, 'EUR', 'EL526', $3),
      (18, 4, 'pl:3', 'Tiny Polish licences', '48000000', $1, 4, 14000, 'EUR', 'PL10', $3),
      (19, 4, 'pl:4', 'Tiny Polish support', '72000000', $1, 4, 16000, 'EUR', 'PL10', $3),
      (14, 1, '555-2026', 'Madrid SOC platform', '72000000', $1, 1, 450000, 'EUR', 'ES30', $4),
      (15, 1, '556-2026', 'Munich ERP support', '72260000', $1, 5, 380000, 'EUR', 'DE21', $4)`,
    [isoInDays(-10), `${isoInDays(40)}T12:00:00Z`, `${isoInDays(1)}T00:00:00Z`, `${isoInDays(25)}T12:00:00Z`],
  );
  await db.query(
    `INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES
      (1, 1, 'a1', $1, $2),
      (2, 2, 'a2', $1, NULL)`,
    [isoInDays(-40), isoInDays(220)],
  );
  await db.query(
    `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date, duration_months) VALUES
      (1, 1, 1, 1, '48985000', 'Uniface licences', 900000, 'EUR', $1, 12),
      (2, 2, 2, 2, '48931000', 'Licencias de ortografía', 66000, 'EUR', $2, 12)`,
    [isoInDays(220), estimated],
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis) VALUES
      (1, 1, '48985000', 1, 1, 'duration_expiry', $1, $2, 'high', $3::jsonb),
      (2, 2, '48931000', 2, 2, 'duration_expiry', $4, $5, 'medium', $6::jsonb)`,
    [
      isoInDays(130),
      isoInDays(310),
      JSON.stringify({ rule: 'explicit_end_date', end_date: isoInDays(220) }),
      isoInDays(157),
      isoInDays(337),
      JSON.stringify({ rule: 'pdf_explicit_end_date', end_date: verified }),
    ],
  );
  return { db, verified };
}

describe('homepage and opportunity sample', () => {
  it('drops Early Access from titles and docs nav on EN and ES', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());
    const home = await app.inject({ method: 'GET', url: '/' });
    const homeEs = await app.inject({ method: 'GET', url: '/es' });
    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(home.body).not.toMatch(/Early Access/i);
    expect(homeEs.body).not.toMatch(/Acceso anticipado/i);
    expect(docs.body).not.toMatch(/Early Access/i);
    const homeDom = new JSDOM(home.body);
    expect(homeDom.window.document.title).not.toMatch(/Early Access/i);
    homeDom.window.close();
    await app.close();
  });

  it('renders the homepage verified table from the same live preview rows', async () => {
    const { db, verified } = await seedPreviewIndex();
    const preview = await radarPreviewData(db, { window_months: 12, min_confidence: 'medium' });
    const previewRows = (preview.renewals as { rows: Array<{ buyer: { name: string }; contract: { end_date: string } }> }).rows;
    expect(previewRows.length).toBeGreaterThan(0);

    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig(), db);
    const home = await app.inject({ method: 'GET', url: '/' });
    const html = home.body;
    for (const row of previewRows) {
      expect(html).toContain(row.buyer.name);
      expect(html).toContain(row.contract.end_date);
    }
    expect(html).toContain(verified);
    expect(html).not.toContain('Oracle Iberica');
    await app.close();
    await db.end();
  });

  it('makes the open-opportunity preview representative instead of eight Greek/Polish micro-tenders', async () => {
    const { db } = await seedPreviewIndex();
    const data = await radarPreviewData(db, { window_months: 12 });
    const rows = (data.opportunities as { rows: Array<{ source: string; estimated_value: number | null; buyer: { name: string } | null }> }).rows;
    expect(rows.length).toBeGreaterThan(0);
    const sources = new Set(rows.map((row) => row.source));
    expect(sources.has('ted') || sources.has('placsp')).toBe(true);
    expect(rows.every((row) => row.source === 'gr' || row.source === 'pl')).toBe(false);
    const knownTiny = rows.filter((row) => row.estimated_value != null && row.estimated_value < 50_000);
    expect(knownTiny.length).toBeLessThan(rows.length);
    await db.end();
  });
});
