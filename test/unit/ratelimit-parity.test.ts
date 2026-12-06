// P1 app rate limits: stricter demo/MCP/free buckets; paid stays at 60/min;
// x-client-key preferred over IP; Creem webhook remains exempt; soft denylist.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../../src/config.js';
import type { Db } from '../../src/db/client.js';
import { buildServer } from '../../src/api/server.js';
import { makeTestConfig } from './testconfig.js';

const CONFIG: AppConfig = makeTestConfig({
  creem: {
    enabled: true,
    apiKey: 'creem_test_placeholder',
    webhookSecret: 'whsec_test_placeholder',
    productId: 'prod_creem_placeholder',
    priceCents: 2900,
  },
  rateLimitDenyIps: ['198.51.100.66'],
  trustProxy: true,
});

function fakeDb(): Db {
  const db = {
    query: async (text: string) => {
      const t = text.replace(/\s+/g, ' ');
      if (t.includes('INSERT INTO request_logs')) return { rows: [] };
      if (t.includes('INSERT INTO demo_requests')) {
        return {
          rows: [
            {
              id: 1,
              email: 'x@example.com',
              channel: 'direct',
              source_url: null,
              status: 'new',
              created_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (t.includes('DELETE FROM demo_requests')) return { rows: [] };
      if (t.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
      return { rows: [] };
    },
    end: async () => undefined,
  };
  return db as unknown as Db;
}

interface ErrorEnvelope {
  error: { code: string; message: string; hint?: string };
}

describe('app rate limits (P1)', () => {
  let db: Db;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = fakeDb();
    app = await buildServer(CONFIG, db);
  });

  afterEach(async () => {
    await app.close();
  });

  it('demo capture trips at 6th request (5/min), tighter than default 60', async () => {
    let last = 0;
    for (let i = 0; i < 6; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/demo/request',
        payload: { email: `lead${i}@example.com` },
      });
      last = res.statusCode;
    }
    expect(last).toBe(429);
    const body = (
      await app.inject({
        method: 'POST',
        url: '/v1/demo/request',
        payload: { email: 'one-more@example.com' },
      })
    ).json() as ErrorEnvelope;
    expect(body.error.code).toBe('rate_limited');
    expect(body.error.message).toMatch(/5 requests per minute/i);
  });

  it('draining demo does not throttle the default paid/discovery bucket', async () => {
    for (let i = 0; i < 6; i++) {
      await app.inject({
        method: 'POST',
        url: '/v1/demo/request',
        payload: { email: `a${i}@example.com` },
      });
    }
    const pricing = await app.inject({ method: 'GET', url: '/v1/pricing' });
    expect(pricing.statusCode).toBe(200);
  });

  it('free sample GETs throttle earlier than default 60/min', async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) {
      const res = await app.inject({ method: 'GET', url: '/v1/demo' });
      last = res.statusCode;
    }
    expect(last).toBe(429);
    // Default class still has budget for pricing after free was drained.
    const pricing = await app.inject({ method: 'GET', url: '/v1/pricing' });
    expect(pricing.statusCode).toBe(200);
  });

  it('default class still allows 60 req/min then 429', async () => {
    let last = 0;
    let body: ErrorEnvelope | undefined;
    for (let i = 0; i < 61; i++) {
      const res = await app.inject({ method: 'GET', url: '/v1/pricing' });
      last = res.statusCode;
      if (res.statusCode === 429) body = res.json() as ErrorEnvelope;
    }
    expect(last).toBe(429);
    expect(body?.error.code).toBe('rate_limited');
    expect(body?.error.message).toMatch(/60 requests per minute/i);
  });

  it('MCP path uses the 30/min class', async () => {
    let last = 0;
    for (let i = 0; i < 31; i++) {
      const res = await app.inject({ method: 'POST', url: '/mcp', payload: {} });
      last = res.statusCode;
    }
    expect(last).toBe(429);
    const res = await app.inject({ method: 'POST', url: '/mcp', payload: {} });
    expect(res.statusCode).toBe(429);
    const body = res.json() as ErrorEnvelope;
    expect(body.error.code).toBe('rate_limited');
    expect(body.error.message).toMatch(/30 requests per minute/i);
  });

  it('x-client-key gets its own bucket separate from bare IP', async () => {
    for (let i = 0; i < 61; i++) {
      await app.inject({ method: 'GET', url: '/v1/pricing' });
    }
    // IP default bucket exhausted → still 429 without a client key.
    expect((await app.inject({ method: 'GET', url: '/v1/pricing' })).statusCode).toBe(429);
    // Same IP with x-client-key uses a fresh client-keyed bucket.
    const withKey = await app.inject({
      method: 'GET',
      url: '/v1/pricing',
      headers: { 'x-client-key': 'lct_test_shared_budget' },
    });
    expect(withKey.statusCode).toBe(200);
  });

  it('keys rate limits on X-Forwarded-For when trustProxy is enabled', async () => {
    for (let i = 0; i < 61; i++) {
      await app.inject({
        method: 'GET',
        url: '/v1/pricing',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        remoteAddress: '10.0.0.1',
      });
    }
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/pricing',
          headers: { 'x-forwarded-for': '203.0.113.10' },
          remoteAddress: '10.0.0.1',
        })
      ).statusCode,
    ).toBe(429);
    // Different forwarded client IP still has budget.
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/v1/pricing',
          headers: { 'x-forwarded-for': '203.0.113.11' },
          remoteAddress: '10.0.0.1',
        })
      ).statusCode,
    ).toBe(200);
  });

  it('soft denylist returns 429 before the handler', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/pricing',
      remoteAddress: '198.51.100.66',
    });
    expect(res.statusCode).toBe(429);
    const body = res.json() as ErrorEnvelope;
    expect(body.error.code).toBe('rate_limited');
  });

  it('webhook stays exempt even when the default IP bucket is exhausted', async () => {
    for (let i = 0; i < 61; i++) {
      await app.inject({ method: 'GET', url: '/v1/pricing' });
    }
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/creem/webhook',
        payload: '{}',
        headers: { 'content-type': 'application/json' },
      });
      expect(res.statusCode).toBe(401);
      const body = res.json() as ErrorEnvelope;
      expect(body.error.code).toBe('invalid_signature');
    }
  });
});
