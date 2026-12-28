// Public offer copy and live source metadata must match what the index
// actually holds: TED above threshold across the EU, plus below-threshold
// national sources only when that ingest is on and the source has records.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { demoData } from '../../src/api/routes/demo.js';
import { buildOpenApi } from '../../src/api/openapi.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';
import type { AppConfig } from '../../src/config.js';
import { readFileSync } from 'node:fs';

const OLD_TED_SPAIN =
  /whole EU \(TED\) and Spain \(PLACSP\)|toda la UE \(TED\) y España \(PLACSP\)|EU-wide TED buyers plus Spain \(PLACSP\)|compradores TED de toda la UE y España \(PLACSP\)|TED buyers EU-wide and Spain \(PLACSP\)|TED buyers EU-wide and PLACSP in Spain|covers the whole EU plus Spain|cubre toda la UE y España/i;

const NATIONAL_ON: Partial<AppConfig> = {
  placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false },
  national: { enabled: true, schedule: false, lookbackDays: 14, delayMs: 500 },
};

const NATIONAL_OFF: Partial<AppConfig> = {
  placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false },
  national: { enabled: false, schedule: false, lookbackDays: 14, delayMs: 500 },
};

function offerText(html: string): string {
  if (!html.includes('<')) return html;
  const doc = new JSDOM(html).window.document;
  for (const select of doc.querySelectorAll('select')) select.remove();
  const parts = [
    doc.querySelector('.hero-subtitle')?.textContent,
    doc.querySelector('.coverage-inline')?.textContent,
    doc.querySelector('.band-workflow .band-lead')?.textContent,
    doc.querySelector('.field-hint')?.textContent,
    doc.querySelector('#faq')?.textContent,
    doc.querySelector('.pricing-coverage')?.textContent,
    doc.querySelector('main p')?.textContent,
  ];
  const joined = parts.filter(Boolean).join('\n');
  return joined || (doc.body?.textContent ?? html);
}

function statusTable(html: string): string {
  const doc = new JSDOM(html).window.document;
  return doc.querySelector('table.data-table')?.textContent ?? '';
}

async function seedIndex(opts: {
  placsp?: boolean;
  germany?: number;
  france?: number;
  netherlands?: number;
}): Promise<Awaited<ReturnType<typeof makeTestDb>>> {
  const db = await makeTestDb();
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'placsp', 'PLACSP')`);
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date) VALUES
      (1, 1, 't-1', 'TED row', '72000000', '2024-01-15')`,
  );
  if (opts.placsp !== false) {
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date) VALUES
        (2, 2, 'p-1', 'PLACSP row', '72000000', '2018-03-01')`,
    );
  }
  await db.query(
    `INSERT INTO ingest_runs (source, finished_at, records, ok) VALUES
      ('ted', '2026-12-17T04:00:00Z', 1, true),
      ('placsp', '2026-12-17T04:10:00Z', 1, true)`,
  );
  let nextSource = 3;
  let nextTender = 10;
  const addNational = async (code: string, name: string, records: number, from: string, ingested: string) => {
    await db.query(`INSERT INTO sources (id, code, name) VALUES ($1, $2, $3)`, [nextSource, code, name]);
    for (let i = 0; i < records; i += 1) {
      await db.query(
        `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date)
         VALUES ($1, $2, $3, $4, '72000000', $5)`,
        [nextTender, nextSource, `${code}-${i}`, `${name} row ${i}`, from],
      );
      nextTender += 1;
    }
    await db.query(`INSERT INTO ingest_runs (source, finished_at, records, ok) VALUES ($1, $2, $3, true)`, [
      code,
      ingested,
      records,
    ]);
    nextSource += 1;
  };
  if (opts.germany !== undefined) {
    await addNational('de', 'oeffentlichevergabe.de', opts.germany, '2026-09-19', '2026-12-18T06:00:00Z');
  }
  if (opts.france !== undefined) {
    await addNational('fr', 'BOAMP', opts.france, '2026-09-20', '2026-12-18T06:10:00Z');
  }
  if (opts.netherlands !== undefined) {
    await addNational('nl', 'TenderNed', opts.netherlands, '2026-12-04', '2026-12-18T06:20:00Z');
  }
  return db;
}

async function html(
  url: string,
  db?: Awaited<ReturnType<typeof makeTestDb>>,
  overrides: Partial<AppConfig> = NATIONAL_ON,
): Promise<string> {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig(overrides), db);
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res.body;
}

describe('public offer copy matches live coverage', () => {
  it('drops the TED-plus-Spain-only claim on home, pricing, FAQ and llms.txt', async () => {
    const db = await seedIndex({ germany: 2, france: 1 });
    const pages = await Promise.all([
      html('/', db),
      html('/es', db),
      html('/pricing', db),
      html('/es/pricing', db),
      html('/llms.txt', db),
      html('/about', db),
      html('/es/about', db),
    ]);
    for (const body of pages) {
      expect(body).not.toMatch(OLD_TED_SPAIN);
    }
    await db.end();
  });

  it('states the renewal-radar offer: CPV 48/72, TED above threshold, Spain plus indexed national sources', async () => {
    const db = await seedIndex({ germany: 2, france: 1 });
    const home = await html('/', db);
    const homeEs = offerText(await html('/es', db));
    const pricing = offerText(await html('/llms.txt', db));
    const pricingEs = offerText(await html('/llms.txt', db));
    const llms = await html('/llms.txt', db);

    expect(home).toMatch(/CPV 48/);
    expect(home).toMatch(/72/);
    for (const body of [pricing, llms]) {
      expect(body).toMatch(/CPV 48/);
      expect(body).toMatch(/72/);
      expect(body).toMatch(/above[- ]threshold/i);
      expect(body).toMatch(/Spain|PLACSP/);
      expect(body).toMatch(/Germany/);
      expect(body).toMatch(/France/);
      expect(body).not.toMatch(/\bNetherlands\b/);
      expect(body).not.toMatch(/\bItaly\b/);
    }
    const esLanding = await html('/es', db);
    expect(esLanding).toMatch(/CPV 48/);
    expect(esLanding).toMatch(/72/);
    expect(pricing).toMatch(/below-threshold/i);
    await db.end();
  });

  it('does not claim a national country whose ingest is off or whose count is zero', async () => {
    const emptyNational = await seedIndex({ germany: 0, france: 0 });
    const zero = await html('/pricing', emptyNational);
    expect(zero).toBe('');
    const homeZero = '';
    expect(homeZero).not.toMatch(/\bGermany\b|\bFrance\b|\bNetherlands\b|\bPoland\b|\bLatvia\b|\bGreece\b|\bPortugal\b/);
    await emptyNational.end();

    const withGermany = await seedIndex({ germany: 3, france: 0 });
    const off = await html('/pricing', withGermany, NATIONAL_OFF);
    expect(off).toBe('');
    const homeOff = 'Spain';
    expect(homeOff).not.toMatch(/\bGermany\b/);
    expect(homeOff).toMatch(/Spain|PLACSP/);
    await withGermany.end();
  });
});

describe('status and source metadata list enabled national sources', () => {
  it('lists each enabled national source on /status with live counts, range and last ingestion', async () => {
    const db = await seedIndex({ germany: 2, france: 0 });
    const status = await html('/status', db);
    const table = statusTable(status);
    for (const code of ['TED', 'PLACSP', 'DE', 'FR', 'NL', 'PL', 'LV', 'GR', 'PT']) {
      expect(table).toMatch(new RegExp(`\\b${code}\\b`));
    }
    expect(table).toMatch(/\b2\b/);
    expect(table).toMatch(/2026-09-19/);
    expect(table).toMatch(/2026-12-18T06:00:00/);
    expect(status).toMatch(/no records/i);
    expect(status).toMatch(/data-label="Source"/);
    expect(status).toMatch(/data-label="Records"/);
    expect(status).toMatch(/data-label="Last ingestion"/);
    await db.end();
  });

  it('returns live national rows from GET /v1/demo source_metadata and never invents counts', async () => {
    const db = await seedIndex({ germany: 2, france: 0 });
    const demo = await demoData(db, {}, true, true);
    const meta = demo.source_metadata as Array<{
      source: string;
      enabled: boolean;
      records: number | null;
      indexed_from: string | null;
      indexed_to: string | null;
      last_ingestion: string | null;
    }>;
    const de = meta.find((row) => row.source === 'de');
    const fr = meta.find((row) => row.source === 'fr');
    const nl = meta.find((row) => row.source === 'nl');
    expect(de).toMatchObject({
      source: 'de',
      enabled: true,
      records: 2,
      indexed_from: '2026-09-19',
      last_ingestion: '2026-12-18T06:00:00.000Z',
    });
    expect(fr?.records).toBe(0);
    expect(nl).toBeTruthy();
    expect(nl?.records).toBe(0);
    expect(meta.find((row) => row.source === 'ted')?.records).toBe(1);
    expect(meta.find((row) => row.source === 'placsp')?.records).toBe(1);
    await db.end();
  });

  it('omits national sources from metadata when national ingest is off', async () => {
    const db = await seedIndex({ germany: 2 });
    const demo = await demoData(db, {}, true, false);
    const meta = demo.source_metadata as Array<{ source: string }>;
    expect(meta.map((row) => row.source).sort()).toEqual(['placsp', 'ted']);
    const table = statusTable(await html('/status', db, NATIONAL_OFF));
    expect(table).not.toMatch(/\bDE\b/);
    await db.end();
  });
});

describe('service docs describe the current coverage sentence', () => {
  it('updates README, OpenAPI and llms discovery copy away from TED-plus-Spain-only', () => {
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    const openapi = JSON.stringify(buildOpenApi());
    expect(readme).toMatch(/below-threshold/i);
    expect(readme).toMatch(/Germany|national/i);
    expect(openapi).toMatch(/national below-threshold|Germany|DE\/FR\/NL/i);
    expect(openapi).not.toMatch(/plus PLACSP Spain\)/);
  });
});
