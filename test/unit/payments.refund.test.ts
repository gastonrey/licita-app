// A charged request that we fail to serve must give the money back.
//
// Reversible rails (credit, trial, creem one-time credits) debit in the payment
// preHandler. If the handler then fails with 5xx, the debit used to stay taken:
// the client paid for a response that never existed. This suite drives the REAL
// buildServer wiring with a DB that succeeds for payment rows and throws for the
// endpoint query, so the handler answers 500 after a successful debit.

import { afterEach, describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import { buildServer } from '../../src/api/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { refundCharge, resetPayments, tryCreditDebit } from '../../src/pay/middleware.js';
import { generateKey, hashKey } from '../../src/pay/keys.js';
import { makeTestConfig } from './testconfig.js';
import { TEST_SCHEMA_SQL } from './testdb.js';

const SECRET = 'refund-test-secret';
const config = makeTestConfig({ payHmacSecret: SECRET, trialEnabled: true });

/**
 * Real pg-mem tables for the payment ledger, plus a router that throws for the
 * endpoint's own query so the handler fails AFTER the debit committed.
 */
async function makeFailingDb() {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  await pool.query(TEST_SCHEMA_SQL);
  const routed = (text: string): boolean =>
    /^\s*(INSERT\s+INTO|SELECT|UPDATE|BEGIN|COMMIT|ROLLBACK)/i.test(text) &&
    /payments|credit_accounts|api_clients|request_logs/i.test(text);
  const db = {
    query: async (text: string, values: unknown[] = []) => {
      if (routed(text)) return pool.query(text, values);
      throw new Error('endpoint query failed');
    },
    connect: async () => pool.connect(),
    end: async () => pool.end(),
  } as unknown as Db;
  return { db, pool: pool as unknown as Db };
}

async function payments(pool: Db) {
  const res = await pool.query('SELECT provider, proof, status, amount_usd FROM payments ORDER BY id');
  return res.rows as Array<{ provider: string; proof: string; status: string; amount_usd: unknown }>;
}

async function waitFor(fn: () => Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

async function waitForRefund(pool: Db): Promise<void> {
  await waitFor(async () => (await payments(pool)).some((r) => r.status === 'refunded'));
}

function devToken(endpoint: string): string {
  return new DevPaymentProvider({ secret: SECRET }).createToken(endpoint).token;
}

afterEach(() => resetPayments());

describe('a 5xx after a reversible charge is refunded', () => {
  it('restores the prepaid balance and records one refund row', async () => {
    const { db, pool } = await makeFailingDb();
    await pool.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_refund', 100)`);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software',
      headers: { 'x-client-key': 'acct_refund' },
    });
    expect(res.statusCode).toBe(500);

    // The debit happened (0.02) and was given back by the onResponse refund.
    await waitForRefund(pool);
    const balance = await pool.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_refund'`);
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);

    const rows = await payments(pool);
    expect(rows.map((r) => r.status)).toEqual(['success', 'refunded']);
    expect(rows[1].provider).toBe('credit');
    expect(rows[1].proof).toMatch(/^refund:/);

    // The ledger row says we gave it back, so the dashboard never reads a
    // refunded charge as collected revenue.
    await waitFor(async () => {
      const log = await pool.query(`SELECT refunded, payment_provider FROM request_logs WHERE endpoint = 'GET /v1/search'`);
      return (log.rows[0] as { refunded?: boolean } | undefined)?.refunded === true;
    });
    const log = await pool.query(`SELECT refunded, payment_provider FROM request_logs WHERE endpoint = 'GET /v1/search'`);
    expect(log.rows).toEqual([{ refunded: true, payment_provider: 'credit' }]);

    await app.close();
  });

  it('restores the trial quota after an internal error', async () => {
    const { db, pool } = await makeFailingDb();
    const key = generateKey();
    await pool.query(
      `INSERT INTO api_clients (key_hash, kind, calls_remaining, expires_at)
       VALUES ($1, 'trial', 25, now() + interval '30 days')`,
      [hashKey(key)],
    );
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software',
      headers: { 'x-payment': key },
    });
    expect(res.statusCode).toBe(500);

    await waitForRefund(pool);
    const quota = await pool.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
    expect(quota.rows).toEqual([{ calls_remaining: 25 }]);
    expect((await payments(pool)).map((r) => r.status)).toEqual(['success', 'refunded']);

    await app.close();
  });

  it('never refunds the same charge twice, even when invoked twice', async () => {
    const { pool } = await makeFailingDb();
    await pool.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_twice', 100)`);

    // Debit without any HTTP path, so this test owns both refund attempts.
    const debit = await tryCreditDebit(pool, 'GET /v1/search', '0.02', 'acct_twice');
    expect(debit.ok).toBe(true);
    const charge = {
      endpoint: 'GET /v1/search',
      proof: debit.proof!,
      provider: debit.provider as 'credit',
      amountCents: debit.amountCents!,
      balanceKey: debit.balanceKey!,
    };

    expect(await refundCharge(pool, charge)).toBe(true);
    expect(await refundCharge(pool, charge)).toBe(false);

    const balance = await pool.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_twice'`);
    // 100 - 2 (charge) + 2 (first refund) — the second call must not add again.
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);
  });

  it('does not invent a refund for the irreversible x402/dev rails', async () => {
    const { db, pool } = await makeFailingDb();
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software',
      headers: { 'x-payment': devToken('GET /v1/search') },
    });
    expect(res.statusCode).toBe(500);

    const rows = await payments(pool);
    expect(rows.map((r) => r.status)).toEqual(['success']);
    expect(rows.some((r) => r.proof.startsWith('refund:'))).toBe(false);

    await app.close();
  });

  it('does not refund a metered 4xx: the query was delivered', async () => {
    const { db, pool } = await makeFailingDb();
    await pool.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_metered', 100)`);
    const app = await buildServer(config, db);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software&size=9999',
      headers: { 'x-client-key': 'acct_metered' },
    });
    expect(res.statusCode).toBe(400);
    const balance = await pool.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_metered'`);
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);
    expect(await payments(pool)).toEqual([]);

    await app.close();
  });
});
