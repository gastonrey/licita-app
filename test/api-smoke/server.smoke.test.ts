// Server wiring smoke test (no real DB; payment middleware stubbed via alias config).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/api/server.js';
import type { AppConfig } from '../../src/config.js';
import type { Db } from '../../src/db/client.js';
import { makeTestConfig } from '../unit/testconfig.js';

const config: AppConfig = makeTestConfig({ payHmacSecret: 'test', operatorKey: 'operator-secret' });

interface QueryCall {
  text: string;
  values: unknown[];
}

function fakeDb(): { db: Db; calls: QueryCall[] } {
  const calls: QueryCall[] = [];
  const db = {
    query: async (text: string, values: unknown[] = []) => {
      calls.push({ text, values });
      const t = text.replace(/\s+/g, ' ');
      if (t.includes('INSERT INTO request_logs')) return { rows: [] };
      if (t.includes('FROM tenders t JOIN sources s')) {
        return {
          rows: [
            {
              id: 1,
              source_ref: '123-2026',
              source_code: 'ted',
              notice_type: 'can-standard',
              publication_date: '2026-01-10',
              title: 'Servicio de ciberseguridad',
              description: null,
              cpv_main: '72000000',
              cpv_all: ['72000000'],
              procedure_type: 'open',
              deadline: null,
              estimated_value: '100000',
              currency: 'EUR',
              nuts: 'ES61',
              url: null,
              b_id: 5,
              b_name: 'Ayuntamiento de X',
              b_country: 'ESP',
              b_nuts: 'ES61',
              b_org_type: null,
            },
          ],
        };
      }
      if (t.includes('FROM awards a LEFT JOIN companies c ON c.id = a.winner_company_id WHERE a.tender_id')) {
        return { rows: [] };
      }
      if (t.includes('FROM companies c JOIN sources s')) {
        return {
          rows: [
            {
              id: 7,
              source_ref: 'acme s.a.|ESP',
              source_code: 'ted',
              name: 'ACME S.A.',
              country: 'ESP',
              nif: 'A12345674',
            },
          ],
        };
      }
      if (t.includes('FROM awards a WHERE a.winner_company_id'))
        return { rows: [{ wins: 2, total_value: '80000' }] };
      if (t.includes('FROM company_aliases')) return { rows: [{ alias: 'ACME SA' }] };
      if (t.includes('FROM company_identifiers'))
        return { rows: [{ scheme: 'nif', value: 'A12345674' }] };
      if (t.includes('FROM awards a') && t.includes('count(*) OVER()')) {
        return {
          rows: [
            {
              row_id: 9,
              source_ref: '123-2026',
              tender_id: 1,
              tender_source_ref: '123-2026',
              title: 'Servicio de ciberseguridad',
              row_date: '2026-01-15',
              buyer_id: 5,
              buyer_name: 'Ayuntamiento de X',
              company_id: 7,
              company_name: 'ACME S.A.',
              value: '80000',
              currency: 'EUR',
              cpv: '72000000',
              total_count: 1,
            },
          ],
        };
      }
      if (t.includes('GROUPING SETS')) {
        const base = {
          paid_requests: 0, paid_endpoint_requests: 0, charged_requests: 0, zero_results: 0,
          payment_required: 0, failed: 0, verify_failed: 0, facilitator_unavailable: 0,
          error_payment_required: 0, demo: 0, research_calls: 0, research_charged: 0,
          mcp_initialize: 0, mcp_tools_list: 0, discovered_hits: 0,
        };
        return {
          rows: [
            { dim: 'endpoint', endpoint: 'GET /v1/search', kind: 'api', requests: 10, paid_requests: 4, paid_endpoint_requests: 4, charged_requests: 4, payment_required: 3, failed: 2 },
            { dim: 'endpoint', endpoint: 'GET /', kind: 'page', requests: 2, zero_results: 1 },
            { dim: 'client', source: 'rest', client_key: 'dev_aaa', requests: 3, charged_requests: 3, discovered_hits: 0 },
            { dim: 'client', source: 'rest', client_key: 'cl1', requests: 7, charged_requests: 0, discovered_hits: 0 },
            { dim: 'client', source: 'mcp', client_key: 'cl2', requests: 2, charged_requests: 0, discovered_hits: 1 },
            { dim: 'ua', source: 'rest', user_agent: 'curl/8.1', requests: 9, mcp_initialize: 0, mcp_tools_list: 0 },
            { dim: 'ua', source: 'mcp', user_agent: 'agent/2', requests: 2, mcp_initialize: 0, mcp_tools_list: 0 },
          ].map((r) => ({ ...base, ...r })),
        };
      }
      if (t.includes('EXTRACT(YEAR FROM ts)') && t.includes('AS mcp_requests')) {
        return {
          rows: [{
            y: 2026, m: 12, d: 16, requests: 12, paid_requests: 4,
            paid_endpoint_requests: 4, charged_requests: 4, rest_requests: 10, mcp_requests: 2,
          }],
        };
      }
      if (t.includes('EXTRACT(YEAR FROM ts)') && t.includes('AS research_charged')) {
        return {
          rows: [{
            y: 2026,
            m: 12,
            d: 16,
            requests: 12,
            paid_requests: 4,
            paid_endpoint_requests: 4,
            charged_requests: 4,
            rest_requests: 10,
            mcp_requests: 2,
            zero_result_count: 1,
            payment_required: 3,
            failed: 2,
            verify_failed: 0,
            facilitator_unavailable: 0,
            error_payment_required: 0,
            demo: 0,
            research_calls: 0,
            research_charged: 0,
          }],
        };
      }
      if (t.includes('GROUP BY source, client_key')) {
        return {
          rows: [
            { source: 'rest', client_key: 'dev_aaa', requests: 3, charged_requests: 3, discovered_hits: 0 },
            { source: 'rest', client_key: 'cl1', requests: 7, charged_requests: 0, discovered_hits: 0 },
            { source: 'mcp', client_key: 'cl2', requests: 2, charged_requests: 0, discovered_hits: 1 },
          ],
        };
      }
      if (t.includes('GROUP BY source, user_agent')) {
        return {
          rows: [
            { source: 'rest', user_agent: 'curl/8.1', requests: 9, mcp_initialize: 0, mcp_tools_list: 0 },
            { source: 'mcp', user_agent: 'agent/2', requests: 2, mcp_initialize: 0, mcp_tools_list: 0 },
          ],
        };
      }
      if (t.includes('FROM request_logs GROUP BY endpoint'))
        return { rows: [{ endpoint: 'GET /v1/search', requests: 10, paid_requests: 4, paid_endpoint_requests: 4, charged_requests: 4, zero_result_count: 0 }] };
      if (t.includes('q IS NOT NULL AND zero_result'))
        return { rows: [{ q: 'cyber', n: 2 }] };
      if (t.includes('zero_result')) return { rows: [{ zero_result_count: 1, total: 12 }] };
      if (t.includes('status = 402 OR error = \'payment_required\''))
        return { rows: [{ n: 3 }] };
      if (t.includes('FROM payments GROUP BY status'))
        return { rows: [{ status: 'success', n: 4, amount: '0.20' }] };
      if (t.includes('FROM payments GROUP BY provider, network'))
        return { rows: [
          { provider: 'dev', network: 'dev', n: 3, amount: '0.20' },
          { provider: 'x402', network: 'eip155:84532', n: 1, amount: '0.05' },
        ] };
      if (t.includes('HAVING count(*) >= 2'))
        return { rows: [{ client_key: 'dev_aaa', charged_requests: 3 }] };
      if (t.includes('WHERE q IS NOT NULL')) return { rows: [{ q: 'software', n: 5 }] };
      if (t.includes('count(DISTINCT user_agent)')) return { rows: [{ n: 2 }] };
      if (t.includes('WHERE user_agent IS NOT NULL'))
        return { rows: [{ user_agent: 'curl/8.1', n: 9 }] };
      if (t.includes('FROM request_logs WHERE cpv IS NOT NULL')) return { rows: [{ value: '72', n: 6 }] };
      if (t.includes('FROM request_logs WHERE buyer IS NOT NULL')) return { rows: [] };
      if (t.includes('FROM request_logs WHERE company IS NOT NULL')) return { rows: [] };
      if (t.includes('AS failed,') && t.includes('FROM request_logs'))
        return { rows: [{ failed: 2, total: 12 }] };
      if (t.includes('status >= 400 OR error IS NOT NULL')) return { rows: [{ n: 2 }] };
      if (t.includes('FROM awards') && t.includes('value_null'))
        return { rows: [{ awards_total: 10, value_null: 3, winner_null: 1 }] };
      return { rows: [] };
    },
    on: () => undefined,
    end: async () => undefined,
  };
  return { db: db as unknown as Db, calls };
}

const PAY = { 'x-payment': 'test-proof' };

describe('buildServer wiring (stubbed payment, fake db)', () => {
  let app: FastifyInstance;
  let calls: QueryCall[];

  beforeAll(async () => {
    const f = fakeDb();
    calls = f.calls;
    app = await buildServer(config, f.db);
  });
  afterAll(async () => {
    await app.close();
  });

  it('402 x402-shaped body without payment', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/search?q=test' });
    expect(res.statusCode).toBe(402);
    const body = res.json();
    expect(body.x402Version).toBe(1);
    expect(body.accepts[0].amount).toBe('0.02');
    expect(body.accepts[0].resource).toBe('GET /v1/search');
  });

  it('200 envelope with meta when paid', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/search?q=test', headers: PAY });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      kind: 'award',
      id: 9,
      cpv: '72000000',
      value: 80000,
      tender_id: 1,
      tender_source_ref: '123-2026',
    });
    expect(body.meta.price_usd).toBe('0.02');
    expect(body.meta.paid).toBe(true);
    expect(body.meta.total).toBe(1);
    expect(typeof body.meta.request_id).toBe('string');
  });

  it('400 invalid_query envelope on bad params', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/search?size=101', headers: PAY });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('invalid_query');
    expect(typeof body.error.hint).toBe('string');
  });

  it('404 not_found envelope on unknown route', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it('GET /v1/tenders/:id returns tender with provenance incl. TED url', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/tenders/1', headers: PAY });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.id).toBe(1);
    expect(body.data.buyer.name).toBe('Ayuntamiento de X');
    expect(body.meta.provenance[0]).toMatchObject({
      source: 'ted',
      source_ref: '123-2026',
      url: 'https://ted.europa.eu/udl?uri=TED:NOTICE:123-2026:TEXT:EN:HTML',
    });
    expect(body.meta.price_usd).toBe('0.02');
  });

  it('GET /v1/companies/:id returns profile with identity aliases/identifiers', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/companies/7', headers: PAY });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toMatchObject({
      id: 7,
      name: 'ACME S.A.',
      nif: 'A12345674',
      aliases: ['ACME SA'],
      identifiers: [{ scheme: 'nif', value: 'A12345674' }],
    });
    expect(body.data.stats.wins).toBe(2);
    expect(body.meta.caveats[0]).toContain('Framework agreement values');
  });

  it('GET /v1/pricing is free and machine-readable', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/pricing' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.paid).toBe(false);
    expect(body.meta.price_usd).toBe('0.00');
    const renewals = body.data.endpoints.find((e: { endpoint: string }) => e.endpoint === 'GET /v1/renewals');
    expect(renewals.price_usd).toBe('0.25');
  });

  it('GET /v1/stats requires operator key', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/v1/stats' });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.json().error.code).toBeDefined();

    const ok = await app.inject({
      method: 'GET',
      url: '/v1/stats',
      headers: { 'x-operator-key': 'operator-secret' },
    });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.data.unique_clients).toBe(3);
    expect(body.data.payments).toMatchObject({ attempts: 4, successes: 4, revenue_usd: 0.2 });
    expect(body.data.payments.by_network_provider).toEqual([
      { provider: 'dev', network: 'dev', count: 3, amount_usd: 0.2 },
      { provider: 'x402', network: 'eip155:84532', count: 1, amount_usd: 0.05 },
    ]);
    expect(body.data.requests_by_source).toEqual([
      { source: 'rest', requests: 10 },
      { source: 'mcp', requests: 2 },
    ]);
    expect(body.data.zero_result_queries).toEqual({ count: 1, rate: 0.0833, top: [{ q: 'cyber', requests: 2 }] });
    expect(body.data.payment_required_responses).toBe(3);
    expect(body.data.repeat_clients).toEqual({
      count: 1,
      charged_requests_total: 3,
      top: [{ client_key: 'dev_aaa', charged_requests: 3 }],
    });
    expect(body.data.top_searches).toEqual([{ q: 'software', requests: 5 }]);
    expect(body.data.unique_user_agents).toEqual({ count: 2, top: [{ user_agent: 'curl/8.1', requests: 9 }, { user_agent: 'agent/2', requests: 2 }] });
    expect(body.data.failed_queries).toBe(2);
    expect(body.data.failed_requests_rate).toEqual({ count: 2, total: 12, rate: 0.1667 });
    expect(body.data.data_null_rates.award_value_null_rate).toBeCloseTo(0.3);
  });

  it('serves /openapi.json', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    expect(res.json().openapi).toBe('3.1.0');
  });

  it('writes request_logs rows asynchronously (fire-and-forget)', async () => {
    await new Promise((r) => setImmediate(r));
    const inserts = calls.filter((c) => c.text.includes('INSERT INTO request_logs'));
    expect(inserts.length).toBeGreaterThanOrEqual(8);
    const searchLogs = inserts.filter((c) => c.values[1] === 'GET /v1/search' && c.values[2] === 'GET');
    expect(searchLogs.length).toBeGreaterThanOrEqual(3); // 402, 200 paid, 400 invalid
    expect(searchLogs.some((c) => c.values[9] === true)).toBe(true); // paid flag on the paid request
    expect(searchLogs.some((c) => c.values[9] === false)).toBe(true); // unpaid 402 request also logged
    expect(searchLogs.some((c) => c.values[13] === 'rest')).toBe(true); // source = rest
    expect(searchLogs.some((c) => c.values[10] === 'test')).toBe(true); // q captured
  });
});

describe('rate limiting', () => {
  it('returns 429 rate_limited envelope after 60 req/min on the default class', async () => {
    const f = fakeDb();
    const app2 = await buildServer(config, f.db);
    let last = 0;
    let body: { error?: { code?: string } } = {};
    for (let i = 0; i < 61; i++) {
      const res = await app2.inject({ method: 'GET', url: '/v1/pricing' });
      last = res.statusCode;
      body = res.json();
    }
    expect(last).toBe(429);
    expect(body.error?.code).toBe('rate_limited');
    await app2.close();
  });
});
