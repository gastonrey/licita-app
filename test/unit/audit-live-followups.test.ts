// Live follow-ups after the first audit deploy: negated extension text,
// recurrence confidence wording, country-diverse opportunities, query aliases,
// and Postgres shared-memory headroom during recompute.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import { radarPreviewData, selectOpportunityPreviewRows } from '../../src/api/routes/radar.js';
import { RENEWALS_METHODOLOGY, buildRenewalsQuery, mapRenewalRow } from '../../src/api/routes/renewals.js';
import { radarPreviewQuerySchema } from '../../src/api/routes/radar.js';
import { renewalsQuerySchema } from '../../src/api/validate.js';
import { hasExplicitExtensionTerms } from '../../src/domain/extension-options.js';
import { contractSignals, recurrenceSignals } from '../../src/forecast/signals.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const NEGATED = [
  'No se admite prórroga',
  'keine Verlängerung',
  'No extensions are permitted',
  'aucune prolongation',
  'nessuna proroga',
  'não se admite prorrogação',
  'geen verlenging',
  'nie przewiduje się przedłużenia',
];

describe('negated extension text is not high-confidence evidence', () => {
  it.each(NEGATED)('does not treat %s as explicit extension terms', (text) => {
    expect(
      hasExplicitExtensionTerms({
        allowed: false,
        max_extensions: 0,
        extension_months: null,
        text,
      }),
    ).toBe(false);
    const [signal] = contractSignals({
      contract_id: 1,
      buyer_id: 1,
      company_id: 1,
      cpv: '72000000',
      framework: false,
      end_date: '2027-06-29',
      award_date: '2024-07-04',
      explicit_end_date: '2027-06-29',
      start_date: '2023-08-01',
      duration_months: null,
      extension_options: { allowed: false, max_extensions: 0, extension_months: null, text },
      source_ref: '5609931',
      tender_source_ref: '5609931',
    });
    expect(signal.confidence).toBe('medium');
    expect(String(signal.basis.confidence_rule)).not.toMatch(/explicit extension terms/);
  });

  it('downgrades a stored high expiry row whose text negates extension', async () => {
    const db = await makeTestDb();
    const end = isoInDays(220);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Ayuntamiento', 'ayuntamiento', 'ESP', 'ES30')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts, extension_options)
       VALUES (1, 1, '5609931', 'Servicio', '72000000', $1, 1, 'ES30', $2::jsonb)`,
      [isoInDays(-10), JSON.stringify({ allowed: false, max_extensions: 0, extension_months: null, text: 'No se admite prórroga' })],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES (1, 1, 'a1', $1, $2)`, [
      isoInDays(-400),
      end,
    ]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date)
       VALUES (1, 1, 1, '72000000', 'Servicio', 120000, 'EUR', $1)`,
      [end],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (5609931, 1, '72000000', 1, 'duration_expiry', $1, $2, 'high', $3::jsonb)`,
      [
        isoInDays(130),
        isoInDays(310),
        JSON.stringify({
          rule: 'explicit_end_date',
          confidence_rule: 'high: the award notice carried an explicit end date and explicit extension terms',
          end_date: end,
        }),
      ],
    );

    const preview = await radarPreviewData(db, { window_months: 12, min_confidence: 'low' });
    const row = (preview.renewals as { rows: Array<{ id: number; confidence: string; basis: { confidence_rule?: string }; contract: { extension: { allowed: boolean; text: string | null } | null } }> }).rows[0];
    expect(row.confidence).toBe('medium');
    expect(String(row.basis.confidence_rule ?? '')).not.toMatch(/explicit extension terms/);
    expect(row.contract.extension?.allowed).toBe(false);
    expect(row.contract.extension?.text).toBe('No se admite prórroga');

    const mapped = mapRenewalRow({
      id: 5609931,
      signal_type: 'duration_expiry',
      cpv: '72000000',
      window_start: isoInDays(130),
      window_end: isoInDays(310),
      confidence: 'high',
      basis: {
        rule: 'explicit_end_date',
        confidence_rule: 'high: the award notice carried an explicit end date and explicit extension terms',
        end_date: end,
      },
      computed_at: new Date().toISOString(),
      buyer_id: 1,
      buyer_name: 'Ayuntamiento',
      buyer_country: 'ESP',
      buyer_nuts: 'ES30',
      incumbent_id: null,
      incumbent_name: null,
      incumbent_country: null,
      contract_id: 1,
      contract_title: 'Servicio',
      contract_value: 120000,
      contract_currency: 'EUR',
      contract_start: null,
      contract_end: end,
      contract_framework: false,
      contract_nuts: 'ES30',
      extension_options: { allowed: false, max_extensions: 0, extension_months: null, text: 'No se admite prórroga' },
    });
    expect(mapped.confidence).toBe('medium');
    await db.end();
  });
});

describe('recurrence high confidence does not claim extension terms', () => {
  it('keeps recurrence high from notice cadence and says so in the rule', () => {
    const signals = recurrenceSignals([
      { buyer_id: 1, cpv_main: '72000000', award_date: '2022-01-01', winner_company_id: 1, contract_id: 1, source_ref: 'a', end_date: '2023-01-01' },
      { buyer_id: 1, cpv_main: '72000000', award_date: '2023-06-01', winner_company_id: 1, contract_id: 2, source_ref: 'b', end_date: '2024-06-01' },
      { buyer_id: 1, cpv_main: '72000000', award_date: '2025-01-01', winner_company_id: 1, contract_id: 3, source_ref: 'c', end_date: '2026-01-01' },
    ]);
    expect(signals).toHaveLength(1);
    expect(signals[0].confidence).toBe('high');
    expect(String(signals[0].basis.confidence_rule)).not.toMatch(/extension/i);
    expect(String(signals[0].basis.confidence_rule)).toMatch(/dated notices|cadence|award/i);
  });

  it('does not downgrade a high recurrence row just because extension is absent', () => {
    const mapped = mapRenewalRow({
      id: 9,
      signal_type: 'recurrence',
      cpv: '72',
      window_start: isoInDays(10),
      window_end: isoInDays(80),
      confidence: 'high',
      basis: {
        signal_role: 'buyer_award_pattern',
        confidence_rule: 'high: 3 dated notices for this buyer + CPV division (2 → medium, ≥ 3 → high)',
        evidence_count: 3,
      },
      computed_at: new Date().toISOString(),
      buyer_id: 1,
      buyer_name: 'Buyer',
      buyer_country: 'ESP',
      buyer_nuts: 'ES30',
      incumbent_id: null,
      incumbent_name: null,
      incumbent_country: null,
      contract_id: 1,
      contract_title: 'Cadence',
      contract_value: 100000,
      contract_currency: 'EUR',
      contract_start: null,
      contract_end: isoInDays(200),
      contract_framework: false,
      contract_nuts: 'ES30',
      extension_options: { allowed: false, max_extensions: 0, extension_months: null, text: null },
    });
    expect(mapped.confidence).toBe('high');
    expect(String((mapped.basis as { confidence_rule?: string }).confidence_rule ?? '')).not.toMatch(/extension/i);
  });

  it('states that recurrence high is cadence evidence, not extension terms', () => {
    expect(RENEWALS_METHODOLOGY).toMatch(/recurrence/i);
    expect(RENEWALS_METHODOLOGY).toMatch(/extension/i);
    expect(RENEWALS_METHODOLOGY.toLowerCase()).toMatch(/cadence|award pattern|dated notices/);
  });
});

describe('opportunity sample is country-diverse', () => {
  it('does not return eight Spanish rows when other material EU markets exist', async () => {
    const db = await makeTestDb();
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    const buyers: string[] = [];
    const tenders: string[] = [];
    let id = 1;
    for (let i = 0; i < 90; i += 1) {
      buyers.push(`(${id}, 1, 'es${id}', 'Buyer ES ${id}', 'buyer es ${id}', 'ESP', 'ES30')`);
      tenders.push(`(${id}, 1, 'es-t-${id}', 'Spanish IT ${id}', '72000000', '${isoInDays(-5)}', ${id}, 200000, 'EUR', 'ES30', '${isoInDays(20 + (i % 10))}T12:00:00Z')`);
      id += 1;
    }
    const others = [
      ['DE', 'DEU', 'DE21'],
      ['FR', 'FRA', 'FR10'],
      ['NL', 'NLD', 'NL33'],
      ['IT', 'ITA', 'ITI4'],
      ['PT', 'PRT', 'PT17'],
      ['BE', 'BEL', 'BE10'],
      ['PL', 'POL', 'PL91'],
      ['SE', 'SWE', 'SE11'],
    ] as const;
    for (const [nuts, country, region] of others) {
      buyers.push(`(${id}, 1, '${nuts}${id}', 'Buyer ${nuts}', 'buyer ${nuts.toLowerCase()}', '${country}', '${region}')`);
      tenders.push(`(${id}, 1, '${nuts}-t-${id}', '${nuts} IT platform', '72000000', '${isoInDays(-5)}', ${id}, 350000, 'EUR', '${region}', '${isoInDays(25)}T12:00:00Z')`);
      id += 1;
    }
    await db.query(`INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts) VALUES ${buyers.join(',')}`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, estimated_value, currency, nuts, deadline) VALUES ${tenders.join(',')}`,
    );

    const data = await radarPreviewData(db, { window_months: 12 });
    const rows = (data.opportunities as { rows: Array<{ region?: string | null; buyer: { name: string } | null }> }).rows;
    expect(rows.length).toBe(8);
    const countries = new Set(
      rows.map((row) => {
        const nuts = String(row.region ?? '');
        return nuts.slice(0, 2) || 'EU';
      }),
    );
    expect(countries.size).toBeGreaterThanOrEqual(4);
    expect([...countries].every((code) => code === 'ES')).toBe(false);
    await db.end();
  });

  it('caps any one country at two rows when other countries are available', () => {
    const candidates = [
      ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1, nuts: 'ES30', estimated_value: 200000, currency: 'EUR', source_code: 'ted', deadline: isoInDays(20) })),
      { id: 21, nuts: 'DE21', estimated_value: 300000, currency: 'EUR', source_code: 'ted', deadline: isoInDays(21) },
      { id: 22, nuts: 'FR10', estimated_value: 300000, currency: 'EUR', source_code: 'ted', deadline: isoInDays(22) },
      { id: 23, nuts: 'NL33', estimated_value: 300000, currency: 'EUR', source_code: 'ted', deadline: isoInDays(23) },
      { id: 24, nuts: 'ITI4', estimated_value: 300000, currency: 'EUR', source_code: 'ted', deadline: isoInDays(24) },
    ];
    const picked = selectOpportunityPreviewRows(candidates, 8);
    const countries = picked.map((row) => String(row.nuts).slice(0, 2));
    expect(new Set(countries).size).toBeGreaterThanOrEqual(4);
    expect(countries.filter((code) => code === 'ES').length).toBeLessThan(picked.length);
    const unusedOther = candidates.filter(
      (row) => !String(row.nuts).startsWith('ES') && !picked.some((pickedRow) => pickedRow.id === row.id),
    );
    expect(unusedOther).toEqual([]);
  });
});

describe('query aliases and unknown params', () => {
  it('treats radar preview country as a region alias and rejects unknown params', async () => {
    expect(radarPreviewQuerySchema.parse({ country: 'ES' }).region).toBe('ES');
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig(), db);
    try {
      const aliased = await app.inject({ method: 'GET', url: '/v1/radar/preview?country=ES' });
      expect(aliased.statusCode).toBe(200);
      const unknown = await app.inject({ method: 'GET', url: '/v1/radar/preview?foo=1' });
      expect(unknown.statusCode).toBe(400);
      expect(unknown.json().error.code).toBe('invalid_query');
      expect(String(unknown.json().error.message)).toMatch(/foo|unknown|unrecognized/i);
      const tracked = await app.inject({
        method: 'GET',
        url: '/v1/radar/preview?utm_source=newsletter&utm_medium=email&_=1710000000&cb=1',
      });
      expect(tracked.statusCode).toBe(200);
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });

  it('treats renewals limit as a size alias and rejects unknown params', async () => {
    const parsed = renewalsQuerySchema.parse({ limit: '3' });
    expect(parsed.size).toBe(3);
    const built = buildRenewalsQuery(parsed);
    expect(built.values).toContain(3);

    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig(), db);
    try {
      const unknown = await app.inject({ method: 'GET', url: '/v1/renewals?foo=1' });
      expect(unknown.statusCode).toBe(400);
      expect(unknown.json().error.code).toBe('invalid_query');
      expect(String(unknown.json().error.message)).toMatch(/foo|unknown|unrecognized/i);
      expect(renewalsQuerySchema.parse({ utm_campaign: 'spring', _: '1', gclid: 'abc' }).size).toBe(20);
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });

  it('documents country and limit aliases in OpenAPI and keeps trial examples on real params', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    try {
      const spec = (await app.inject({ method: 'GET', url: '/openapi.json' })).json() as {
        paths: Record<string, { get: { parameters: Array<{ name: string }>; description: string } }>;
      };
      const previewParams = spec.paths['/v1/radar/preview'].get.parameters.map((p) => p.name);
      const renewalParams = spec.paths['/v1/renewals'].get.parameters.map((p) => p.name);
      expect(previewParams).toContain('country');
      expect(renewalParams).toContain('limit');
      expect(spec.paths['/v1/radar/preview'].get.description).toMatch(/country/i);
      expect(spec.paths['/v1/renewals'].get.description).toMatch(/limit/i);

      const docs = (await app.inject({ method: 'GET', url: '/docs' })).body;
      expect(docs).toMatch(/size=/);
      expect(docs).not.toMatch(/\/v1\/renewals\?[^"'<\s]*limit=/);
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });
});

describe('recompute shared memory', () => {
  it('gives the production db container more than the Docker 64MB shm default', () => {
    const prod = readFileSync(new URL('../../docker-compose.prod.yml', import.meta.url), 'utf8');
    const cohost = readFileSync(new URL('../../docker-compose.cohost.yml', import.meta.url), 'utf8');
    expect(prod).toMatch(/shm_size:\s*(?:256|512)mb/i);
    expect(prod + cohost).toMatch(/shm_size:/);
  });

  it('disables parallel gather during signal recompute so a 64MB shm cannot 500 the API', () => {
    const src = readFileSync(new URL('../../src/forecast/signals.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/max_parallel_workers_per_gather\s*=\s*0/);
    expect(src).toMatch(/work_mem/);
  });
});
