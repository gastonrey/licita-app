// An MCP client can authenticate a paid tool call with the same header the REST
// API uses. The prepaid key then never has to travel inside a tool argument,
// where it would sit in the model's context and in every transcript.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Db } from '../../src/db/client.js';
import { buildMcpServer, mountMcp } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { initPayments, resetPayments } from '../../src/pay/middleware.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';

const SECRET = 'mcp-header-key-secret';
const config = makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' });

const MCP_HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

function parseSse(body: string): Record<string, unknown> {
  const line = body.split('\n').find((l) => l.startsWith('data: '));
  expect(line).toBeDefined();
  return JSON.parse((line as string).slice(6)) as Record<string, unknown>;
}

async function seed(db: Db): Promise<void> {
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
     VALUES (1, 1, 'b-1', 'Stadt Muster', 'stadt muster', 'DEU', 'DE300')`,
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, signal_type, window_start, window_end, confidence)
     VALUES (1, 1, '72000000', 'recurrence', CURRENT_DATE - 1, CURRENT_DATE + 30, 'high')`,
  );
}

async function resetAccounts(db: Db): Promise<void> {
  await db.query(`DELETE FROM credit_accounts WHERE client_key IN ('acct_header', 'acct_arg')`);
  await db.query(
    `INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_header', 100), ('acct_arg', 100)`,
  );
}

async function balance(db: Db, key = 'acct_header'): Promise<number> {
  const res = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = $1`, [key]);
  return Number(res.rows[0].balance_cents);
}

async function httpCall(
  db: Db,
  headers: Record<string, string>,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const app = Fastify({ logger: false });
  initPayments(config, db);
  mountMcp(app, config, db);
  try {
    const res = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { ...MCP_HEADERS, ...headers },
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_renewals', arguments: args },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = parseSse(res.body);
    const result = body.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBeFalsy();
    return JSON.parse(result.content[0].text) as Record<string, unknown>;
  } finally {
    await app.close();
  }
}

describe('MCP paid tools accept the key as an HTTP header (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55473, 'licita-mcp-header-');
    await seed(pg.db);
  }, 120_000);

  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  beforeEach(async () => {
    resetPayments();
    await resetAccounts(pg.db);
  });

  afterEach(() => resetPayments());

  it('x-client-key header pays for the call without a client_key argument (HTTP)', async () => {
    const payload = await httpCall(pg.db, { 'x-client-key': 'acct_header' });
    expect(payload.payment_required).toBeUndefined();
    expect(payload.data).toBeDefined();
    expect((payload.data as { renewals: unknown[] }).renewals).toHaveLength(1);
    expect(payload.meta).toMatchObject({ price_usd: '0.25', paid: true });
    expect(await balance(pg.db)).toBe(75);
  });

  it('Authorization: Bearer <key> is accepted as well', async () => {
    const payload = await httpCall(pg.db, { authorization: 'Bearer acct_header' });
    expect(payload.payment_required).toBeUndefined();
    expect(await balance(pg.db)).toBe(75);
  });

  it('a malformed or unknown header is ignored and falls back to payment_required', async () => {
    const malformed = await httpCall(pg.db, { 'x-client-key': 'not a key; DROP TABLE' });
    expect(malformed).toMatchObject({ payment_required: true, price_usd: '0.25' });
    const unknown = await httpCall(pg.db, { 'x-client-key': 'acct_nobody' });
    expect(unknown).toMatchObject({ payment_required: true });
    expect(await balance(pg.db)).toBe(100);
  });

  it('an explicit client_key argument wins over the header', async () => {
    const payload = await httpCall(
      pg.db,
      { 'x-client-key': 'acct_nobody' },
      { client_key: 'acct_arg' },
    );
    expect(payload.payment_required).toBeUndefined();
    expect(await balance(pg.db, 'acct_header')).toBe(100);
    expect(await balance(pg.db, 'acct_arg')).toBe(75);
  });

  it('buildMcpServer headerClientKey option pays in-process paid calls', async () => {
    const provider = new DevPaymentProvider({ secret: SECRET, db: pg.db });
    const server = buildMcpServer(provider, pg.db, config, {
      clientIp: '203.0.113.30',
      headerClientKey: 'acct_header',
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'header-key-test', version: '0.0.1' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    try {
      const result = (await client.callTool({ name: 'get_renewals', arguments: {} })) as {
        content: Array<{ text: string }>;
      };
      const payload = JSON.parse(result.content[0].text) as Record<string, unknown>;
      expect(payload.payment_required).toBeUndefined();
    } finally {
      await client.close();
    }
    expect(await balance(pg.db)).toBe(75);
  });
});
