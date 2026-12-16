// PostgreSQL fast path: GROUPING SETS mega query, charge facts and derived
// dimensions must match the portable pg-mem fallback contract.
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import { createDb } from '../../src/db/client.js';
import { statsHandler } from '../../src/api/routes/stats.js';
import { createLogger } from '../../src/obs/log.js';
import { createMetrics } from '../../src/obs/metrics.js';
import { makeTestConfig } from './testconfig.js';

const DDL = `
CREATE TABLE request_logs (
  id bigserial PRIMARY KEY, ts timestamptz DEFAULT now(), client_key text,
  endpoint text, method text, status int, latency_ms int, cpv text, buyer text,
  company text, error text, paid boolean DEFAULT false, q text,
  zero_result boolean DEFAULT false, user_agent text,
  source text NOT NULL DEFAULT 'rest', kind text NOT NULL DEFAULT 'api',
  referer text, price_usd numeric, payment_provider text,
  refunded boolean NOT NULL DEFAULT false
);
CREATE TABLE payments (
  id bigserial PRIMARY KEY, client_id bigint, endpoint text NOT NULL,
  amount_usd numeric NOT NULL, provider text NOT NULL, proof text UNIQUE NOT NULL,
  status text NOT NULL, created_at timestamptz DEFAULT now(), payer_address text,
  tx_hash text, network text
);
CREATE TABLE demo_requests (
  id bigserial PRIMARY KEY, email text NOT NULL, channel text NOT NULL,
  source_url text, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE awards (
  id bigserial PRIMARY KEY, tender_id bigint NOT NULL, value numeric, winner_company_id bigint
);
`;

const SEED = `
INSERT INTO request_logs
  (ts, client_key, endpoint, method, status, latency_ms, cpv, buyer, company, error, paid, q, zero_result, user_agent, source, kind, referer, price_usd, payment_provider, refunded)
VALUES
  ('2026-08-15T10:00:00Z','c1','GET /','GET',200,12,NULL,NULL,NULL,NULL,false,NULL,false,'curl/1','rest','page','https://news.example/a',0,NULL,false),
  ('2026-08-15T11:00:00Z','c1','GET /v1/search','GET',200,20,'72000000','Buyer A','Company X',NULL,true,'software',true,'curl/1','rest','api',NULL,0.02,'x402',false),
  ('2026-08-15T12:00:00Z','c2','GET /v1/search','GET',402,10,'72000000',NULL,NULL,'payment_required',false,'software',false,'curl/2','rest','api',NULL,0.02,NULL,false),
  ('2026-08-16T10:00:00Z','c3','mcp:initialize','POST',200,5,NULL,NULL,NULL,NULL,false,NULL,false,'agent/1','mcp','api',NULL,0,NULL,false),
  ('2026-08-16T11:00:00Z','c3','mcp:search_tenders','POST',200,8,NULL,NULL,NULL,NULL,false,'cyber',true,'agent/1','mcp','api',NULL,0,NULL,false),
  ('2026-08-16T12:00:00Z','c1','POST /v1/research','POST',200,40,NULL,NULL,NULL,NULL,true,NULL,false,'agent/2','rest','api',NULL,0.5,'trial',false),
  ('2026-08-16T13:00:00Z','c2','GET /v1/search','GET',200,15,NULL,NULL,NULL,NULL,true,NULL,false,'curl/2','rest','api',NULL,0.02,'x402',true)
`;
const TABLES = ['request_logs', 'payments', 'demo_requests', 'awards'];

describe('GET /v1/stats PostgreSQL fast path', () => {
  it('runs the GROUPING SETS fast query and derives every dimension', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'licita-stats-pg-'));
    const pg = new EmbeddedPostgres({
      databaseDir: join(dir, 'pg'), user: 'licita', password: 'licita', port: 55450,
      persistent: false, onLog: () => {}, onError: () => {},
    });
    let db: ReturnType<typeof createDb> | null = null;
    try {
      await pg.initialise();
      await pg.start();
      await pg.createDatabase('licita');
      db = createDb(makeTestConfig({ databaseUrl: 'postgres://licita:licita@127.0.0.1:55450/licita' }));
      await db.query(DDL);
      await db.query(SEED);

      const seen: string[] = [];
      const original = db.query.bind(db);
      (db as unknown as { query: typeof db.query }).query = ((text: string, values?: unknown[]) => {
        seen.push(String(text));
        return original(text, values as never);
      }) as typeof db.query;

      const ctx = {
        config: makeTestConfig({ operatorKey: 'k' }),
        db,
        log: createLogger('error'),
        metrics: createMetrics(),
      };
      const handler = statsHandler(ctx);
      const reply = { send: (body: unknown) => body };
      const body = (await handler(
        { id: 'pg', query: { from: '2026-08-01', to: '2026-08-31' } } as never,
        reply as never,
      )) as { data: Record<string, any> };

      expect(seen).toHaveLength(14);
      expect(seen.some((sql) => sql.includes('GROUPING SETS'))).toBe(true);
      expect(seen.filter((sql) => sql.includes('FROM request_logs')).some((sql) => /count\(DISTINCT/i.test(sql))).toBe(false);

      const d = body.data;
      expect(d.total_requests).toBe(7);
      expect(d.unique_clients).toBe(3);
      expect(d.requests_by_source).toEqual([
        { source: 'rest', requests: 5 },
        { source: 'mcp', requests: 2 },
      ]);
      expect(d.caq_by_channel).toEqual([
        { channel: 'mcp', requests: 2, charged_requests: 0, unique_clients: 1 },
        { channel: 'rest', requests: 5, charged_requests: 2, unique_clients: 2 },
      ]);
      expect(d.daily_traffic).toEqual([
        { date: '2026-08-15', requests: 3, paid_requests: 1, paid_endpoint_requests: 2, charged_requests: 1, rest_requests: 3, mcp_requests: 0 },
        { date: '2026-08-16', requests: 4, paid_requests: 2, paid_endpoint_requests: 2, charged_requests: 1, rest_requests: 2, mcp_requests: 2 },
      ]);
      expect(d.zero_result_queries).toEqual({
        count: 2,
        rate: 0.2857,
        top: [
          { q: 'cyber', requests: 1 },
          { q: 'software', requests: 1 },
        ],
      });
      expect(d.payment_required_responses).toBe(1);
      expect(d.failed_requests_rate).toEqual({ count: 1, total: 7, rate: 0.1429 });
      expect(d.repeat_clients).toEqual({
        count: 1,
        charged_requests_total: 2,
        top: [{ client_key: 'c1', charged_requests: 2 }],
      });
      expect(d.top_searches).toEqual([
        { q: 'software', requests: 2 },
        { q: 'cyber', requests: 1 },
      ]);
      expect(d.top_requested).toEqual({
        cpvs: [{ cpv: '72000000', requests: 2 }],
        buyers: [{ buyer: 'Buyer A', requests: 1 }],
        companies: [{ company: 'Company X', requests: 1 }],
      });
      expect(d.unique_user_agents).toEqual({
        count: 4,
        top: [
          { user_agent: 'agent/1', requests: 2 },
          { user_agent: 'curl/1', requests: 2 },
          { user_agent: 'curl/2', requests: 2 },
          { user_agent: 'agent/2', requests: 1 },
        ],
      });
      expect(d.mcp_discovery).toEqual({
        initialize_count: 1,
        tools_list_count: 0,
        mcp_clients: 1,
        discovered_clients: 1,
        top_handshake_user_agents: [{ user_agent: 'agent/1', requests: 1 }],
      });
      expect(d.growth).toMatchObject({
        free_demo_calls: 0,
        research_calls: 1,
        research_charged_calls: 1,
        research_conversion: 1,
      });
      expect(d.payment_health).toMatchObject({
        verify_failed: 0,
        payment_required: 1,
        facilitator_unavailable: 0,
      });
      expect(d.payment_health.recent_failures).toHaveLength(1);
      expect(d.web_traffic).toMatchObject({
        page_views: 1,
        page_views_by_path: [{ path: '/', requests: 1 }],
        api_requests: 6,
        mcp_requests: 2,
        referrers: [{ referrer: 'news.example', requests: 1 }],
      });
      const searchEconomics = d.endpoint_economics.find(
        (row: { endpoint: string }) => row.endpoint === 'GET /v1/search',
      );
      expect(searchEconomics).toMatchObject({
        requests: 3,
        paid_requests: 2,
        paid_endpoint_requests: 3,
        charged_requests: 1,
        paid_ratio: 0.3333,
        charge_ratio: 0.3333,
      });
      expect(d.zero_result_by_endpoint).toEqual([
        { endpoint: 'GET /v1/search', zero_result_requests: 1, total_requests: 3 },
        { endpoint: 'mcp:search_tenders', zero_result_requests: 1, total_requests: 1 },
      ]);
    } finally {
      if (db) {
        for (const table of [...TABLES].reverse()) await db.query(`DROP TABLE IF EXISTS ${table}`);
        await db.end();
      }
      await pg.stop();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30000);
});
