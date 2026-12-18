// Open-tender prospecting: TED contract notices (cn-standard) with submission
// deadlines, deadline filters and status in search rows, plus agent-facing docs.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildSearchQuery, mapSearchRow } from '../../src/api/routes/search.js';
import { searchQuerySchema } from '../../src/api/validate.js';
import { buildOpenApi } from '../../src/api/openapi.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { registerWeb } from '../../src/web/pages.js';
import { ensureSource, parseTedDeadline, parseTedNotice, persistNotice } from '../../src/ingest/normalize.js';
import { buildContractNoticeQuery } from '../../src/ingest/ted.js';
import type { TedNotice } from '../../src/domain/types.js';
import { countRows, makeTestDb } from './testdb.js';
import { makeTestConfig } from './testconfig.js';

const CN_NOTICE = {
  'publication-number': ['888888-2026'],
  'notice-type': ['cn-standard'],
  'publication-date': ['2026-12-01Z'],
  'deadline-receipt-tender-date-lot': ['2027-03-15+01:00'],
  'deadline-receipt-tender-time-lot': ['12:00:00+01:00'],
  'buyer-name': { eng: ['Stadt Muster'] },
  'buyer-country': ['DEU'],
  'place-of-performance': ['DE300'],
  'classification-cpv': ['72000000', '72200000'],
  'title-proc': { eng: 'Softwareentwicklung und Support' },
  'description-lot': { eng: ['Entwicklung einer Fachanwendung'] },
  'total-value': 120000,
  'total-value-cur': ['EUR'],
} as unknown as TedNotice;

describe('TED contract notices (open tenders)', () => {
  it('builds the open contract-notice query with a deadline floor', () => {
    const q = buildContractNoticeQuery('20261218');
    expect(q).toContain('notice-type=cn-standard');
    expect(q).toContain('deadline-receipt-tender-date-lot>=20261218');
    expect(q).toContain('classification-cpv IN (72* 48*)');
    expect(q).not.toContain('buyer-country');
  });

  it('combines deadline date + time with offsets into UTC ISO', () => {
    expect(parseTedDeadline('2027-03-15+01:00', '12:00:00+01:00')).toBe('2027-03-15T11:00:00.000Z');
    expect(parseTedDeadline('2027-03-15Z', '23:59:00Z')).toBe('2027-03-15T23:59:00.000Z');
    expect(parseTedDeadline('2027-03-15', undefined)).toBe('2027-03-15T23:59:00.000Z');
    expect(parseTedDeadline('nope', '12:00:00Z')).toBeNull();
  });

  it('parses a contract notice as a winnerless tender row with deadline/value', () => {
    const rows = parseTedNotice(CN_NOTICE);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sourceRef: '888888-2026',
      noticeType: 'cn-standard',
      winner: null,
      value: 120000,
      currency: 'EUR',
      deadline: '2027-03-15T11:00:00.000Z',
      publicationDate: '2026-12-01',
    });
  });

  it('persists deadline and estimated value on the tender with no award rows', async () => {
    const db = await makeTestDb();
    const sourceId = await ensureSource(db);
    await persistNotice(db, sourceId, CN_NOTICE);
    expect(await countRows(db, 'tenders')).toBe(1);
    expect(await countRows(db, 'awards')).toBe(0);
    const row = (await db.query('SELECT * FROM tenders')).rows[0] as Record<string, unknown>;
    expect(row.notice_type).toBe('cn-standard');
    expect(new Date(row.deadline as string).toISOString()).toBe('2027-03-15T11:00:00.000Z');
    expect(Number(row.estimated_value)).toBe(120000);
    expect(row.currency).toBe('EUR');
  });
});

describe('open-tender search filters and row fields', () => {
  it('filters by submission deadline without changing from/to publication semantics', () => {
    const q = searchQuerySchema.parse({
      type: 'tender',
      from: '2026-11-01',
      deadline_from: '2026-12-18',
      deadline_to: '2027-06-18',
    });
    const { text, values } = buildSearchQuery(q);
    expect(text).toContain('t.publication_date >= $1::date');
    expect(text).toContain('t.deadline >= $2::date');
    expect(text).toContain("t.deadline < ($3::date + interval '1 day')");
    expect(values).toEqual(['2026-11-01', '2026-12-18', '2027-06-18', 20, 0]);
    expect(text).toContain('t.notice_type AS notice_type');
    expect(text).toContain('t.deadline AS deadline');
    expect(text).toContain('AS tender_status');
  });

  it('validates deadline dates as ISO calendar days', () => {
    expect(searchQuerySchema.safeParse({ deadline_from: '2027-06-18' }).success).toBe(true);
    expect(searchQuerySchema.safeParse({ deadline_from: '2027-02-30' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ deadline_to: 'nope' }).success).toBe(false);
  });

  it('maps deadline, notice_type and derived status onto search rows', () => {
    const base = {
      row_id: '5',
      source_ref: '888888-2026',
      tender_id: '5',
      tender_source_ref: '888888-2026',
      title: 'Softwareentwicklung',
      row_date: new Date('2026-12-01T00:00:00Z'),
      buyer_id: '2',
      buyer_name: 'Stadt Muster',
      company_id: null,
      company_name: null,
      value: '120000',
      currency: 'EUR',
      cpv: '72000000',
      notice_type: 'cn-standard',
      deadline: '2027-03-15T11:00:00.000Z',
      tender_status: 'open',
    };
    expect(mapSearchRow('tender', base)).toMatchObject({
      kind: 'tender',
      notice_type: 'cn-standard',
      deadline: '2027-03-15T11:00:00.000Z',
      status: 'open',
    });
    expect(mapSearchRow('tender', { ...base, tender_status: 'closed' }).status).toBe('closed');
    expect(mapSearchRow('tender', { ...base, deadline: null, tender_status: null })).toMatchObject({
      deadline: null,
      status: null,
    });
  });
});

describe('agent-facing open tender guidance', () => {
  it('exposes deadline filters and clear open-tender guidance across MCP, server card, OpenAPI and llms docs', async () => {
    const config = makeTestConfig({ baseUrl: 'https://licita.example' });
    const db = await makeTestDb();
    const provider = new DevPaymentProvider({
      secret: 'open-tender-secret',
      db,
      prices: { 'POST /v1/research': '0.50' },
    });
    const server = buildMcpServer(provider, db, config);
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'open-tender-client', version: '0.0.1' });
    await Promise.all([client.connect(clientT), server.connect(serverT)]);

    const instructions = client.getInstructions() ?? '';
    expect(instructions).toMatch(/open.*tenders/i);
    expect(instructions).toMatch(/deadline_from/);
    expect(instructions).toMatch(/from\/to filter publication date/i);

    const { tools } = await client.listTools();
    const search = tools.find((t) => t.name === 'search_tenders')!;
    expect(search.description).toMatch(/open.*tenders/i);
    expect(search.description).toMatch(/deadline_from\/deadline_to/);
    expect(search.description).toMatch(/from\/to \(publication date/i);
    expect(search.description).toMatch(/status \(open\|closed\)/);
    const props = search.inputSchema.properties as Record<string, unknown>;
    expect(props).toHaveProperty('deadline_from');
    expect(props).toHaveProperty('deadline_to');
    await client.close();

    const app = Fastify({ logger: false });
    registerWeb(app, config);
    const card = (await app.inject({ method: 'GET', url: '/.well-known/mcp/server-card.json' })).json() as {
      tools: Array<{ name: string; description: string; inputSchema: { properties: Record<string, unknown> } }>;
    };
    const cardSearch = card.tools.find((t) => t.name === 'search_tenders')!;
    expect(cardSearch.description).toMatch(/open.*tenders/i);
    expect(cardSearch.inputSchema.properties).toHaveProperty('deadline_from');
    expect(cardSearch.inputSchema.properties).toHaveProperty('deadline_to');

    const openapi = buildOpenApi() as {
      paths: Record<string, { get?: { description?: string; parameters?: Array<{ name: string; description?: string }> } }>;
      components: { schemas: Record<string, { properties: Record<string, unknown> }> };
    };
    const op = openapi.paths['/v1/search']!.get!;
    expect(op.description).toMatch(/open tenders/i);
    expect(op.description).toMatch(/deadline_from\/deadline_to/);
    expect(op.parameters!.map((p) => p.name)).toEqual(expect.arrayContaining(['deadline_from', 'deadline_to']));
    expect(openapi.components.schemas.SearchRow.properties).toHaveProperty('deadline');
    expect(openapi.components.schemas.SearchRow.properties).toHaveProperty('status');

    const docs = (await app.inject({ method: 'GET', url: '/docs' })).body;
    expect(docs).toMatch(/Open-tender prospecting/);
    expect(docs).toMatch(/deadline_from/);
    expect(docs).toMatch(/not<\/strong> submission deadlines|not the submission deadline/i);
    for (const url of ['/llms.txt', '/llms-full.txt']) {
      const body = (await app.inject({ method: 'GET', url })).body;
      expect(body, url).toMatch(/open tenders/i);
      expect(body, url).toMatch(/deadline_from/);
      expect(body, url).toMatch(/from\/to filter publication date/i);
      expect(body, url).toMatch(/status \(open\|closed\)/i);
    }
    await app.close();
    await db.end();
  });
});
