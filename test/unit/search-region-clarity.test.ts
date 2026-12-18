// Agent-facing contract clarity for live coverage and the `region` filter:
// the index covers Spanish public buyers only (TED buyer-country=ES + PLACSP),
// and `region` filters place-of-performance NUTS, not buyer country.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { registerWeb } from '../../src/web/pages.js';
import { buildOpenApi } from '../../src/api/openapi.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

const PLACE_SEMANTICS = /place-of-performance/i;
const BUYER_COUNTRY_NEGATION = /not buyer[- ]country/i;
const LIVE_COVERAGE = /Spanish-focused|Spanish public buyers|Spanish public-sector/i;
const OTHER_EU_NOT_INDEXED = /other EU (?:member states|countries) (?:are )?not indexed/i;

describe('search_tenders coverage and region semantics clarity', () => {
  it('states live coverage and place-of-performance semantics in MCP instructions, tool description and schema', async () => {
    const db = await makeTestDb();
    const provider = new DevPaymentProvider({
      secret: 'clarity-secret',
      db,
      prices: { 'POST /v1/research': '0.50' },
    });
    const server = buildMcpServer(provider, db, makeTestConfig());
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'clarity-client', version: '0.0.1' });
    await Promise.all([client.connect(clientT), server.connect(serverT)]);

    const instructions = client.getInstructions() ?? '';
    expect(instructions).toMatch(LIVE_COVERAGE);
    expect(instructions).toMatch(OTHER_EU_NOT_INDEXED);
    expect(instructions).toMatch(PLACE_SEMANTICS);
    expect(instructions).toMatch(BUYER_COUNTRY_NEGATION);

    const { tools } = await client.listTools();
    const search = tools.find((t) => t.name === 'search_tenders')!;
    expect(search.description).toMatch(LIVE_COVERAGE);
    expect(search.description).toMatch(OTHER_EU_NOT_INDEXED);
    expect(search.description).toMatch(PLACE_SEMANTICS);
    expect(search.description).toMatch(BUYER_COUNTRY_NEGATION);

    const region = (search.inputSchema.properties as Record<string, { description?: string }>).region;
    expect(region.description).toMatch(PLACE_SEMANTICS);
    expect(region.description).toMatch(BUYER_COUNTRY_NEGATION);
    await client.close();
    await db.end();
  });

  it('mirrors the same semantics in the server card, OpenAPI, docs, llms.txt and both glossaries', async () => {
    const config = makeTestConfig({ baseUrl: 'https://licita.example' });
    const app = Fastify({ logger: false });
    registerWeb(app, config);

    const card = (await app.inject({ method: 'GET', url: '/.well-known/mcp/server-card.json' })).json() as {
      tools: Array<{
        name: string;
        description: string;
        inputSchema: { properties: Record<string, { description?: string }> };
      }>;
    };
    const cardSearch = card.tools.find((t) => t.name === 'search_tenders')!;
    expect(cardSearch.description).toMatch(LIVE_COVERAGE);
    expect(cardSearch.description).toMatch(PLACE_SEMANTICS);
    expect(cardSearch.description).toMatch(BUYER_COUNTRY_NEGATION);
    expect(cardSearch.inputSchema.properties.region.description).toMatch(PLACE_SEMANTICS);
    expect(cardSearch.inputSchema.properties.region.description).toMatch(BUYER_COUNTRY_NEGATION);

    const openapi = buildOpenApi() as {
      paths: Record<string, { get?: { description?: string; parameters?: Array<{ name: string; description?: string }> } }>;
    };
    const searchOp = openapi.paths['/v1/search']!.get!;
    expect(searchOp.description).toMatch(LIVE_COVERAGE);
    expect(searchOp.description).toMatch(OTHER_EU_NOT_INDEXED);
    expect(searchOp.description).toMatch(PLACE_SEMANTICS);
    const regionParam = searchOp.parameters!.find((p) => p.name === 'region')!;
    expect(regionParam.description).toMatch(PLACE_SEMANTICS);
    expect(regionParam.description).toMatch(BUYER_COUNTRY_NEGATION);

    const docs = (await app.inject({ method: 'GET', url: '/docs' })).body;
    expect(docs).toMatch(LIVE_COVERAGE);
    expect(docs).toMatch(PLACE_SEMANTICS);
    expect(docs).toMatch(/(?:not buyer[- ]country)/i);

    const llms = (await app.inject({ method: 'GET', url: '/llms.txt' })).body;
    expect(llms).toMatch(LIVE_COVERAGE);
    expect(llms).toMatch(PLACE_SEMANTICS);
    expect(llms).toMatch(/(?:not buyer[- ]country)/i);

    const glossaryEn = (await app.inject({ method: 'GET', url: '/glossary' })).body;
    expect(glossaryEn).toMatch(PLACE_SEMANTICS);
    expect(glossaryEn).toMatch(/not (?:the )?buyer[- ]country/i);
    const glossaryEs = (await app.inject({ method: 'GET', url: '/es/glossary' })).body;
    expect(glossaryEs).toMatch(/lugar de ejecución|place-of-performance/i);
    expect(glossaryEs).toMatch(/no el país del comprador|not buyer[- ]country/i);

    await app.close();
  });
});
