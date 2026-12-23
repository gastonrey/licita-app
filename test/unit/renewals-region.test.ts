// GET /v1/renewals must be scopeable to a market. The radar is sold per CPV
// and region, yet the endpoint had no region filter and its rows carried no
// geography: an agent could not answer "which IT contracts expire in Germany".
//
// region keeps the product-wide meaning (NUTS prefix). A renewal matches when
// the contract's place of performance or the buyer's seat falls in that NUTS
// area. A two-letter region also matches the buyer's country; a sub-region does not.

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Db } from '../../src/db/client.js';
import { buildRenewalsQuery, mapRenewalRow } from '../../src/api/routes/renewals.js';
import { renewalsQuerySchema } from '../../src/api/validate.js';
import { nutsCountryCode } from '../../src/domain/regions.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';

const SECRET = 'renewals-region-secret';

async function seed(db: Db): Promise<void> {
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(`INSERT INTO cpvs (code) VALUES ('72000000') ON CONFLICT DO NOTHING`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
     VALUES
       (1, 1, 'b-de', 'Beschaffungsamt Muster', 'beschaffungsamt muster', 'DEU', 'DEA22'),
       (2, 1, 'b-es', 'Ministerio de Prueba', 'ministerio de prueba', 'ESP', 'ES61')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm, country)
     VALUES (1, 1, 'acme|DEU', 'ACME GmbH', 'acme gmbh', 'DEU')`,
  );
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, notice_type, publication_date, buyer_id, title, cpv_main, nuts)
     VALUES
       (1, 1, '1-2024', 'can-standard', '2024-01-01', 1, 'IT services Berlin', '72000000', 'DE300'),
       (2, 1, '2-2024', 'can-standard', '2024-01-01', 2, 'Servicios IT Sevilla', '72000000', 'ES618')`,
  );
  await db.query(
    `INSERT INTO awards (id, tender_id, source_ref, award_date, winner_company_id)
     VALUES (1, 1, '1-2024', '2024-01-01', 1), (2, 2, '2-2024', '2024-01-01', 1)`,
  );
  await db.query(
    `INSERT INTO contracts (id, award_id, buyer_id, company_id, title, cpv, start_date, end_date)
     VALUES
       (1, 1, 1, 1, 'IT services Berlin', '72000000', '2024-01-01', '2027-01-01'),
       (2, 2, 2, 1, 'Servicios IT Sevilla', '72000000', '2024-01-01', '2027-01-01')`,
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence)
     VALUES
       (1, 1, '72000000', 1, 1, 'duration_expiry', CURRENT_DATE - 1, CURRENT_DATE + 30, 'medium'),
       (2, 2, '72000000', 1, 2, 'duration_expiry', CURRENT_DATE - 1, CURRENT_DATE + 30, 'medium')`,
  );
}

async function callRenewals(db: Db, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const config = makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' });
  await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_ren', 500)`);
  const provider = new DevPaymentProvider({ secret: SECRET, db });
  const server = buildMcpServer(provider, db, config, { clientIp: '203.0.113.21' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'renewals-test', version: '0.0.1' });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  try {
    const result = (await client.callTool({
      name: 'get_renewals',
      arguments: { ...args, client_key: 'acct_ren' },
    })) as { content: Array<{ type: string; text: string }>; isError?: boolean };
    expect(result.isError).toBeFalsy();
    return JSON.parse(result.content[0].text) as Record<string, unknown>;
  } finally {
    await client.close();
  }
}

afterEach(() => resetPayments());

describe('renewals region filter', () => {
  it('accepts a NUTS prefix, upper-cased, and is optional', () => {
    expect(renewalsQuerySchema.parse({ region: 'de' }).region).toBe('DE');
    expect(renewalsQuerySchema.parse({}).region).toBeUndefined();
    expect(() => renewalsQuerySchema.parse({ region: 'Germany' })).toThrow();
  });

  it('adds the geography predicate and its parameters only when region is set', () => {
    const plain = buildRenewalsQuery(renewalsQuerySchema.parse({}));
    expect(plain.text).not.toContain('tt.nuts LIKE');
    expect(plain.values).not.toContain('DE%');
    const withRegion = buildRenewalsQuery(renewalsQuerySchema.parse({ region: 'DE' }));
    expect(withRegion.text).toContain('tt.nuts LIKE');
    expect(withRegion.values).toContain('DE%');
    expect(withRegion.values).toContain('DEU');
  });
});

describe('renewal rows carry geography', () => {
  it('exposes buyer country + NUTS, incumbent country and contract place of performance', () => {
    const row = mapRenewalRow({
      id: 1,
      signal_type: 'duration_expiry',
      cpv: '72000000',
      window_start: '2026-12-01',
      window_end: '2027-01-01',
      confidence: 'medium',
      buyer_id: 1,
      buyer_name: 'Beschaffungsamt Muster',
      buyer_country: 'DEU',
      buyer_nuts: 'DEA22',
      incumbent_id: 1,
      incumbent_name: 'ACME GmbH',
      incumbent_country: 'DEU',
      contract_id: 1,
      contract_title: 'IT services Berlin',
      contract_nuts: 'DE300',
    });
    expect(row.buyer).toEqual({ id: 1, name: 'Beschaffungsamt Muster', country: 'DEU', nuts: 'DEA22' });
    expect(row.incumbent).toEqual({ id: 1, name: 'ACME GmbH', country: 'DEU' });
    expect(row.contract).toMatchObject({ id: 1, nuts: 'DE300' });
  });

  it('keeps explicit nulls when the source did not publish a country or place', () => {
    const row = mapRenewalRow({ id: 2, signal_type: 'recurrence', buyer_id: 2, buyer_name: 'X' });
    expect(row.buyer).toEqual({ id: 2, name: 'X', country: null, nuts: null });
    expect(row.contract).toBeNull();
  });
});

describe('nutsCountryCode', () => {
  it('maps every EU NUTS country prefix to its ISO alpha-3 code', () => {
    expect(nutsCountryCode('DE')).toBe('DEU');
    expect(nutsCountryCode('ES61')).toBe('ESP');
    expect(nutsCountryCode('EL')).toBe('GRC');
    expect(nutsCountryCode('UK')).toBe('GBR');
  });

  it('returns null for an unknown prefix instead of guessing', () => {
    expect(nutsCountryCode('ZZ')).toBeNull();
    expect(nutsCountryCode('')).toBeNull();
  });
});

describe('renewals region filter and MCP tool (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55472, 'licita-renewals-');
    await seed(pg.db);
  }, 120_000);

  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  it('keeps only renewals whose contract or buyer is in the region', async () => {
    const plain = buildRenewalsQuery(renewalsQuerySchema.parse({}));
    const all = await pg.db.query(plain.text, plain.values);
    expect(all.rows).toHaveLength(2);

    const de = buildRenewalsQuery(renewalsQuerySchema.parse({ region: 'DE' }));
    const deRows = await pg.db.query(de.text, de.values);
    expect(deRows.rows.map((r) => Number(r.id))).toEqual([1]);
    expect(Number(deRows.rows[0].total_count)).toBe(1);
    expect(deRows.rows[0].buyer_country).toBe('DEU');
    expect(deRows.rows[0].contract_nuts).toBe('DE300');

    const es = buildRenewalsQuery(renewalsQuerySchema.parse({ region: 'ES' }));
    const esRows = await pg.db.query(es.text, es.values);
    expect(esRows.rows.map((r) => Number(r.id))).toEqual([2]);
  });

  it('matches a buyer by country even when no place of performance is stored', async () => {
    // German buyer, Spanish execution site: still a German buyer to track.
    await pg.db.query(`UPDATE tenders SET nuts = 'ES618' WHERE id = 1`);
    const built = buildRenewalsQuery(renewalsQuerySchema.parse({ region: 'DE' }));
    const res = await pg.db.query(built.text, built.values);
    expect(res.rows.map((r) => Number(r.id))).toEqual([1]);
    await pg.db.query(`UPDATE tenders SET nuts = 'DE300' WHERE id = 1`);
  });

  it('returns zero rows, not an error, for a region with no signals', async () => {
    const built = buildRenewalsQuery(renewalsQuerySchema.parse({ region: 'FR' }));
    const res = await pg.db.query(built.text, built.values);
    expect(res.rows).toEqual([]);
  });

  it('MCP get_renewals exposes region in its schema and applies it', async () => {
    const config = makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' });
    const provider = new DevPaymentProvider({ secret: SECRET, db: pg.db });
    const server = buildMcpServer(provider, pg.db, config);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'renewals-schema-test', version: '0.0.1' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    const tools = await client.listTools();
    await client.close();
    const tool = tools.tools.find((t) => t.name === 'get_renewals');
    expect(tool?.inputSchema.properties).toHaveProperty('region');

    const body = await callRenewals(pg.db, { region: 'DE' });
    const data = body.data as Record<string, unknown>;
    const rows = data.renewals as Array<Record<string, unknown>>;
    expect(data.total).toBe(1);
    expect((rows[0].buyer as { country: string }).country).toBe('DEU');
  });
});
