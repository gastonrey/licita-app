// Regression tests for the operator dashboard performance fix:
// - GET /v1/stats must not fan out dozens of full-table queries or dump raw
//   request_logs rows into Node (they starved the shared pg pool, making
//   tiny endpoints like /v1/stats/readiness wait ~10s).
// - The aggregate is cached briefly per date range with single-flight so the
//   dashboard's 15s auto-refresh does not recompute the same 26-table sweep.
// - Stale entries are served immediately while one background refresh runs,
//   and the default 30-day range can be warmed at startup.
import { describe, expect, it, vi } from 'vitest';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import { statsHandler } from '../../src/api/routes/stats.js';
import { createMetrics } from '../../src/obs/metrics.js';
import { createLogger } from '../../src/obs/log.js';
import { makeTestConfig } from './testconfig.js';

const config = makeTestConfig({ operatorKey: 'perf-operator' });

function makeCtx(db: Db) {
  return { config, db, log: createLogger('error'), metrics: createMetrics() };
}

interface InstrumentedDb {
  db: Db;
  queries: string[];
  count(): number;
  maxActive(): number;
}

function instrumentedDb(delayMs = 1): InstrumentedDb {
  const queries: string[] = [];
  let total = 0;
  let active = 0;
  let max = 0;
  const db = {
    query: async (text: string) => {
      queries.push(text);
      total += 1;
      active += 1;
      if (active > max) max = active;
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      active -= 1;
      return { rows: [] };
    },
  } as unknown as Db;
  return { db, queries, count: () => total, maxActive: () => max };
}


async function makePgMemDb(): Promise<Db> {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const db = new Pool() as unknown as Db;
  await db.query(`CREATE TABLE request_logs (
    id bigserial PRIMARY KEY, ts timestamptz DEFAULT now(), client_key text,
    endpoint text, method text, status int, latency_ms int, cpv text, buyer text,
    company text, error text, paid boolean DEFAULT false, q text,
    zero_result boolean DEFAULT false, user_agent text,
    source text NOT NULL DEFAULT 'rest' CHECK (source IN ('rest', 'mcp')),
    price_usd numeric, payment_provider text, refunded boolean DEFAULT false)`);
  await db.query(`CREATE TABLE payments (
    id bigserial PRIMARY KEY, client_id bigint, endpoint text NOT NULL,
    amount_usd numeric NOT NULL, provider text NOT NULL, proof text UNIQUE NOT NULL,
    status text NOT NULL, created_at timestamptz DEFAULT now(), payer_address text,
    tx_hash text, network text)`);
  await db.query(`CREATE TABLE demo_requests (
    id bigserial PRIMARY KEY, email text NOT NULL, channel text NOT NULL,
    source_url text, status text NOT NULL, created_at timestamptz NOT NULL)`);
  await db.query('CREATE TABLE awards (id bigserial PRIMARY KEY, tender_id bigint NOT NULL, value numeric, winner_company_id bigint)');
  return db;
}

const reply = { send: (body: unknown) => body };

async function runStats(
  handler: ReturnType<typeof statsHandler>,
  query: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  return (await handler({ id: 'perf', query } as never, reply as never)) as Record<string, unknown>;
}

describe('GET /v1/stats performance guards', () => {
  it('bounds query fan-out/concurrency and aggregates daily traffic in SQL', async () => {
    const instrumented = instrumentedDb(1);
    const handler = statsHandler(makeCtx(instrumented.db));
    const body = await runStats(handler);
    expect(body).toMatchObject({ data: expect.any(Object) });

    // PostgreSQL fast path: 14 bounded queries (fallback stays at 20) instead of 41.
    expect(instrumented.count()).toBeLessThanOrEqual(14);
    // Never hold more than 4 pool connections from the stats sweep.
    expect(instrumented.maxActive()).toBeLessThanOrEqual(4);

    const joined = instrumented.queries.join('\n');
    // The old query dumped every request_logs row into JS; daily traffic must
    // be aggregated by day in SQL instead.
    expect(joined).not.toMatch(/SELECT\s+ts,\s*paid,\s*source\s+FROM\s+request_logs\s+ORDER\s+BY\s+ts/i);
    expect(
      instrumented.queries.some((q) => /GROUP BY/i.test(q) && /EXTRACT\(YEAR FROM ts\)/i.test(q)),
    ).toBe(true);
  });

  it('caches per date range with single-flight and recomputes after the TTL', async () => {
    const instrumented = instrumentedDb(1);
    const handler = statsHandler(makeCtx(instrumented.db));
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const [a, b] = await Promise.all([runStats(handler), runStats(handler)]);
      expect((a as { data: unknown }).data).toEqual((b as { data: unknown }).data);

      const firstCount = instrumented.count();
      expect(firstCount).toBeGreaterThan(0);
      // Concurrent calls shared one computation: one sweep, not two.
      expect(firstCount).toBeLessThanOrEqual(14);

      await runStats(handler);
      expect(instrumented.count()).toBe(firstCount);

      nowSpy.mockReturnValue(1_700_000_000_000 + 30_001);
      await runStats(handler);
      expect(instrumented.count()).toBeGreaterThan(firstCount);

      const beforeDifferentRange = instrumented.count();
      await runStats(handler, { from: '2026-08-01', to: '2026-08-31' });
      expect(instrumented.count()).toBeGreaterThan(beforeDifferentRange);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('preserves daily_traffic counts across multiple UTC days', async () => {
    const db = await makePgMemDb();
    await db.query(
      `INSERT INTO request_logs (endpoint, client_key, source, paid, status, ts) VALUES
       ('GET /', 'c1', 'rest', false, 200, '2026-08-15T08:00:00Z'),
       ('mcp:initialize', 'c2', 'mcp', false, 200, '2026-08-15T23:59:00Z'),
       ('GET /v1/search', 'c1', 'rest', true, 200, '2026-08-16T00:00:00Z')`,
    );
    const handler = statsHandler(makeCtx(db));
    const body = (await runStats(handler)) as { data: { daily_traffic: unknown[]; requests_by_source: unknown[] } };
    expect(body.data.daily_traffic).toEqual([
      { date: '2026-08-15', requests: 2, paid_requests: 0, paid_endpoint_requests: 0, charged_requests: 0, rest_requests: 1, mcp_requests: 1 },
      { date: '2026-08-16', requests: 1, paid_requests: 1, paid_endpoint_requests: 1, charged_requests: 1, rest_requests: 1, mcp_requests: 0 },
    ]);
    expect(body.data.requests_by_source).toEqual([
      { source: 'rest', requests: 2 },
      { source: 'mcp', requests: 1 },
    ]);
    await db.end();
  });

  it('serves a stale snapshot immediately while one background refresh runs', async () => {
    const db = await makePgMemDb();
    await db.query("INSERT INTO request_logs (endpoint, client_key, source, paid, status, ts) VALUES ('GET /', 'c1', 'rest', false, 200, '2026-08-15T08:00:00Z')");
    const handler = statsHandler(makeCtx(db));
    const base = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(base);
    try {
      const first = (await runStats(handler)) as { data: { total_requests: number } };
      expect(first.data.total_requests).toBe(1);

      await db.query("INSERT INTO request_logs (endpoint, client_key, source, paid, status, ts) VALUES ('GET /pricing', 'c2', 'rest', false, 200, '2026-08-15T09:00:00Z')");
      nowSpy.mockReturnValue(base + 30_001);

      const stale = (await runStats(handler)) as { data: { total_requests: number } };
      expect(stale.data.total_requests).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 80));
      const fresh = (await runStats(handler)) as { data: { total_requests: number } };
      expect(fresh.data.total_requests).toBe(2);
    } finally {
      nowSpy.mockRestore();
      await db.end();
    }
  });

  it('warms the cache so the first request for the default range is a hit', async () => {
    const instrumented = instrumentedDb(1);
    const handler = statsHandler(makeCtx(instrumented.db));
    handler.warm({ from: '2026-11-17', to: '2026-12-16' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const afterWarm = instrumented.count();
    expect(afterWarm).toBeGreaterThan(0);
    await runStats(handler, { from: '2026-11-17', to: '2026-12-16' });
    expect(instrumented.count()).toBe(afterWarm);
  });

  it('does not leave a failed computation stuck in the cache', async () => {
    let calls = 0;
    const failing = {
      query: async () => {
        calls += 1;
        throw new Error('db down');
      },
    } as unknown as Db;
    const handler = statsHandler(makeCtx(failing));

    await expect(runStats(handler)).rejects.toThrow(/db down/);
    const afterFirst = calls;
    await expect(runStats(handler)).rejects.toThrow(/db down/);
    expect(calls).toBeGreaterThan(afterFirst);
  });
});
