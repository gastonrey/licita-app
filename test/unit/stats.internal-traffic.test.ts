// Operator dashboard traffic must show real clients by default.
// Successful authenticated /v1/stats* polls and successful /health probes are
// internal noise; unauthorized or failed attempts stay visible as a security
// signal. Filtering happens in SQL before LIMIT so a flood of polls cannot
// push real rows out of the recent-activity window.

import { describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import { buildServer } from '../../src/api/server.js';
import { makeTestConfig } from './testconfig.js';

const OPERATOR_KEY = 'internal-traffic-key';
const config = makeTestConfig({ operatorKey: OPERATOR_KEY });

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

async function dbWithLogs(): Promise<Db> {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const db = new Pool() as unknown as Db;
  await db.query(DDL);
  return db;
}

async function insertLog(
  db: Db,
  row: { ts: string; endpoint: string; status: number; client_key?: string; error?: string | null },
): Promise<void> {
  await db.query(
    `INSERT INTO request_logs (ts, client_key, endpoint, method, status, latency_ms, paid, source, kind, error)
     VALUES ($1, $2, $3, 'GET', $4, 8, false, 'rest', 'api', $5)`,
    [row.ts, row.client_key ?? 'ip_client', row.endpoint, row.status, row.error ?? null],
  );
}

async function seedFlood(db: Db): Promise<void> {
  // Newest rows first in wall-clock: 200 successful operator polls, then one
  // real client call. Without SQL-before-LIMIT the recent feed would be all
  // internal traffic.
  for (let i = 0; i < 200; i += 1) {
    const minute = String(i % 60).padStart(2, '0');
    await insertLog(db, {
      ts: `2026-12-20T12:${minute}:00.000Z`,
      endpoint: i % 2 === 0 ? 'GET /v1/stats' : 'GET /v1/stats/recent',
      status: 200,
      client_key: 'ip_operator',
    });
  }
  await insertLog(db, {
    ts: '2026-12-20T11:00:00.000Z',
    endpoint: 'GET /health',
    status: 200,
    client_key: 'ip_healthcheck',
  });
  await insertLog(db, {
    ts: '2026-12-20T10:59:00.000Z',
    endpoint: 'GET /v1/search',
    status: 200,
    client_key: 'ip_buyer',
  });
  await insertLog(db, {
    ts: '2026-12-20T10:58:00.000Z',
    endpoint: 'GET /v1/stats',
    status: 401,
    client_key: 'ip_probe',
    error: 'invalid_query',
  });
  await insertLog(db, {
    ts: '2026-12-20T10:57:00.000Z',
    endpoint: 'GET /health',
    status: 503,
    client_key: 'ip_healthcheck',
    error: 'internal',
  });
}

describe('internal operator traffic filter', () => {
  it('hides successful /v1/stats* and /health from usage metrics by default', async () => {
    const db = await dbWithLogs();
    await seedFlood(db);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/stats?from=2026-12-20&to=2026-12-20',
      headers: { 'x-operator-key': OPERATOR_KEY },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data as {
      total_requests: number;
      requests_by_endpoint: Array<{ endpoint: string; requests: number }>;
      unique_clients: number;
    };
    const endpoints = data.requests_by_endpoint.map((row) => row.endpoint);
    expect(endpoints).toContain('GET /v1/search');
    expect(endpoints).toContain('GET /v1/stats');
    expect(endpoints).toContain('GET /health');
    expect(data.requests_by_endpoint.find((row) => row.endpoint === 'GET /v1/stats')?.requests).toBe(1);
    expect(data.requests_by_endpoint.find((row) => row.endpoint === 'GET /health')?.requests).toBe(1);
    expect(endpoints).not.toContain('GET /v1/stats/recent');
    expect(data.total_requests).toBe(3);
    expect(data.unique_clients).toBe(3);

    await app.close();
    await db.end();
  });

  it('includes successful internal traffic when include_internal=1', async () => {
    const db = await dbWithLogs();
    await seedFlood(db);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/stats?from=2026-12-20&to=2026-12-20&include_internal=1',
      headers: { 'x-operator-key': OPERATOR_KEY },
    });
    expect(res.statusCode).toBe(200);
    const data = res.json().data as {
      total_requests: number;
      requests_by_endpoint: Array<{ endpoint: string; requests: number }>;
    };
    expect(data.total_requests).toBe(204);
    expect(data.requests_by_endpoint.find((row) => row.endpoint === 'GET /v1/stats')?.requests).toBe(101);
    expect(data.requests_by_endpoint.find((row) => row.endpoint === 'GET /health')?.requests).toBe(2);
    expect(data.requests_by_endpoint.find((row) => row.endpoint === 'GET /v1/stats/recent')?.requests).toBe(100);

    await app.close();
    await db.end();
  });

  it('keeps unauthorized and failed stats/health rows in recent activity by default', async () => {
    const db = await dbWithLogs();
    await seedFlood(db);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/stats/recent?limit=200&from=2026-12-20&to=2026-12-20',
      headers: { 'x-operator-key': OPERATOR_KEY },
    });
    expect(res.statusCode).toBe(200);
    const rows = res.json().data as Array<{ endpoint: string; status: number }>;
    expect(rows.map((row) => `${row.endpoint}:${row.status}`)).toEqual([
      'GET /v1/search:200',
      'GET /v1/stats:401',
      'GET /health:503',
    ]);

    await app.close();
    await db.end();
  });

  it('applies the recent-activity exclusion in SQL before LIMIT so history stays clean', async () => {
    const db = await dbWithLogs();
    await seedFlood(db);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/stats/recent?limit=1&from=2026-12-20&to=2026-12-20',
      headers: { 'x-operator-key': OPERATOR_KEY },
    });
    expect(res.statusCode).toBe(200);
    const rows = res.json().data as Array<{ endpoint: string; status: number }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ endpoint: 'GET /v1/search', status: 200 });

    await app.close();
    await db.end();
  });

  it('returns successful internal rows on /v1/stats/recent when include_internal=1', async () => {
    const db = await dbWithLogs();
    await seedFlood(db);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/stats/recent?limit=1&from=2026-12-20&to=2026-12-20&include_internal=1',
      headers: { 'x-operator-key': OPERATOR_KEY },
    });
    expect(res.statusCode).toBe(200);
    const rows = res.json().data as Array<{ endpoint: string; status: number }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe(200);
    expect(rows[0].endpoint.startsWith('GET /v1/stats')).toBe(true);

    await app.close();
    await db.end();
  });
});
