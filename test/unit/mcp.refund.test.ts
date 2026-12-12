// A charged MCP tool call that fails internally must give the debit back.
//
// The tool handler commits the credit/trial debit before running the tool. When
// the tool throws (internal error), the client used to pay for a result that
// never existed. Tool-level errors that ARE the answer (not_found, validation)
// stay metered: they are delivered results.

import { afterEach, describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Db } from '../../src/db/client.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { TEST_SCHEMA_SQL } from './testdb.js';

const config = makeTestConfig({ payHmacSecret: 'mcp-refund-secret' });

/** pg-mem tables for the payment ledger; the tool's own SQL throws. */
async function makeFailingDb(failTool = true) {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  await pool.query(TEST_SCHEMA_SQL);
  const routed = (text: string): boolean =>
    /payments|credit_accounts|api_clients|request_logs/i.test(text);
  const db = {
    query: async (text: string, values: unknown[] = []) => {
      if (routed(text)) return pool.query(text, values);
      if (failTool) throw new Error('tool query failed');
      return { rows: [] };
    },
    connect: async () => pool.connect(),
    end: async () => pool.end(),
  } as unknown as Db;
  return { db, pool: pool as unknown as Db };
}

async function waitFor(fn: () => Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

afterEach(() => resetPayments());

describe('MCP charged tool failure', () => {
  it('refunds the debit when the tool throws after the charge', async () => {
    const { db, pool } = await makeFailingDb();
    await pool.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_mcp', 100)`);
    const provider = new DevPaymentProvider({ secret: 'mcp-refund-secret', db });
    const server = buildMcpServer(provider, db, config, { clientIp: '203.0.113.9' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'refund-test', version: '0.0.1' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);

    const result = (await client.callTool({
      name: 'search_tenders',
      arguments: { q: 'software', client_key: 'acct_mcp' },
    })) as { isError?: boolean };

    expect(result.isError).toBe(true);

    await waitFor(async () => {
      const rows = (await pool.query(`SELECT status FROM payments ORDER BY id`)).rows as Array<{ status: string }>;
      return rows.some((r) => r.status === 'refunded');
    });
    const balance = await pool.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_mcp'`);
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);
    const rows = (await pool.query(`SELECT provider, status, proof FROM payments ORDER BY id`)).rows as Array<{
      provider: string;
      status: string;
      proof: string;
    }>;
    expect(rows.map((r) => r.status)).toEqual(['success', 'refunded']);
    expect(rows[1].proof).toMatch(/^refund:/);

    const log = await pool.query(`SELECT refunded, payment_provider FROM request_logs WHERE endpoint = 'mcp:search_tenders'`);
    expect(log.rows).toEqual([{ refunded: true, payment_provider: 'credit' }]);

    await client.close();
  });

  it('does not refund a delivered zero-result answer', async () => {
    // Same ledger tables, but the tool query returns an empty result set instead
    // of throwing: the empty answer is what the caller paid for.
    const { db } = await makeFailingDb(false);
    await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_ok', 100)`);
    const provider = new DevPaymentProvider({ secret: 'mcp-refund-secret', db });
    const server = buildMcpServer(provider, db, config, { clientIp: '203.0.113.10' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'refund-test', version: '0.0.1' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);

    await client.callTool({ name: 'search_tenders', arguments: { q: 'software', client_key: 'acct_ok' } });

    // Poll for the charge, then assert no refund row appears.
    await waitFor(async () => {
      const rows = (await db.query(`SELECT status FROM payments`)).rows as Array<{ status: string }>;
      return rows.length > 0;
    });
    const rows = (await db.query(`SELECT status FROM payments`)).rows as Array<{ status: string }>;
    expect(rows.map((r) => r.status)).toEqual(['success']);
    const balance = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_ok'`);
    expect(balance.rows).toEqual([{ balance_cents: 98 }]);

    await client.close();
  });
});
