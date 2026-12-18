// Agent-facing contract clarity for live coverage and the `region` filter:
// the index covers EU-wide TED award notices plus PLACSP Spain; omitting
// `region` searches all Europe in one shot; `region` filters structured NUTS
// place-of-performance (execution location), not buyer country.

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

const EU_COVERAGE = /EU-wide|all Europe|Europe-wide/i;
const ONE_SHOT = /in one shot/i;
const PLACE_SEMANTICS = /place-of-performance/i;
const BUYER_COUNTRY_NEGATION = /not buyer[- ]country/i;

describe('search_tenders coverage and region semantics clarity', () => {
  it('states EU-wide coverage, one-shot all-Europe search and place-of-performance semantics in MCP instructions, tool description and schema', async () => {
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
    expect(instructions).toMatch(EU_COVERAGE);
    expect(instructions).toMatch(ONE_SHOT);
    expect(instructions).toMatch(PLACE_SEMANTICS);
    expect(instructions).toMatch(BUYER_COUNTRY_NEGATION);

    const { tools } = await client.listTools();
    const search = tools.find((t) => t.name === 'search_tenders')!;
    expect(search.description).toMatch(EU_COVERAGE);
    expect(search.description).toMatch(ONE_SHOT);
    expect(search.description).toMatch(PLACE_SEMANTICS);
    expect(search.description).toMatch(BUYER_COUNTRY_NEGATION);

    const region = (search.inputSchema.properties as Record<string, { description?: string }>).region;
    expect(region.description).toMatch(PLACE_SEMANTICS);
    expect(region.description).toMatch(BUYER_COUNTRY_NEGATION);
    expect(region.description).toMatch(ONE_SHOT);
    await client.close();
    await db.end();
  });

  it('mirrors the same semantics in the server card, OpenAPI, docs, llms.txt, llms-full.txt and both glossaries', async () => {
    const config = makeTestConfig({ baseUrl: 'https://licita.example' });
    const app = Fastify({ logger: false });
    registerWeb(app, config);

    const card = (await app.inject({ method: 'GET', url: '/.well-known/mcp/server-card.json' })).json() as {
      description: string;
      tools: Array<{
        name: string;
        description: string;
        inputSchema: { properties: Record<string, { description?: string }> };
      }>;
    };
    expect(card.description).toMatch(EU_COVERAGE);
    expect(card.description).toMatch(ONE_SHOT);
    const cardSearch = card.tools.find((t) => t.name === 'search_tenders')!;
    expect(cardSearch.description).toMatch(EU_COVERAGE);
    expect(cardSearch.description).toMatch(ONE_SHOT);
    expect(cardSearch.description).toMatch(PLACE_SEMANTICS);
    expect(cardSearch.description).toMatch(BUYER_COUNTRY_NEGATION);
    expect(cardSearch.inputSchema.properties.region.description).toMatch(PLACE_SEMANTICS);
    expect(cardSearch.inputSchema.properties.region.description).toMatch(BUYER_COUNTRY_NEGATION);
    expect(cardSearch.inputSchema.properties.region.description).toMatch(ONE_SHOT);

    const openapi = buildOpenApi() as {
      paths: Record<string, { get?: { description?: string; parameters?: Array<{ name: string; description?: string }> } }>;
    };
    const searchOp = openapi.paths['/v1/search']!.get!;
    expect(searchOp.description).toMatch(EU_COVERAGE);
    expect(searchOp.description).toMatch(ONE_SHOT);
    expect(searchOp.description).toMatch(PLACE_SEMANTICS);
    const regionParam = searchOp.parameters!.find((p) => p.name === 'region')!;
    expect(regionParam.description).toMatch(PLACE_SEMANTICS);
    expect(regionParam.description).toMatch(BUYER_COUNTRY_NEGATION);
    expect(regionParam.description).toMatch(ONE_SHOT);

    const docs = (await app.inject({ method: 'GET', url: '/docs' })).body;
    expect(docs).toMatch(EU_COVERAGE);
    expect(docs).toMatch(ONE_SHOT);
    expect(docs).toMatch(PLACE_SEMANTICS);
    expect(docs).toMatch(BUYER_COUNTRY_NEGATION);

    const llms = (await app.inject({ method: 'GET', url: '/llms.txt' })).body;
    expect(llms).toMatch(EU_COVERAGE);
    expect(llms).toMatch(ONE_SHOT);
    expect(llms).toMatch(PLACE_SEMANTICS);
    expect(llms).toMatch(BUYER_COUNTRY_NEGATION);

    const llmsFull = (await app.inject({ method: 'GET', url: '/llms-full.txt' })).body;
    expect(llmsFull).toMatch(EU_COVERAGE);
    expect(llmsFull).toMatch(ONE_SHOT);
    expect(llmsFull).toMatch(PLACE_SEMANTICS);
    expect(llmsFull).toMatch(BUYER_COUNTRY_NEGATION);

    const glossaryEn = (await app.inject({ method: 'GET', url: '/glossary' })).body;
    expect(glossaryEn).toMatch(PLACE_SEMANTICS);
    expect(glossaryEn).toMatch(/not (?:the )?buyer[- ]country/i);
    const glossaryEs = (await app.inject({ method: 'GET', url: '/es/glossary' })).body;
    expect(glossaryEs).toMatch(/lugar de ejecución|place-of-performance/i);
    expect(glossaryEs).toMatch(/no el país del comprador|not buyer[- ]country/i);

    await app.close();
  });
});
