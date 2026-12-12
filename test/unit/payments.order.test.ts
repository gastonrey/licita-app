// Paid REST routes must validate BEFORE they charge.
//
// Regression: server.ts registered `preHandler: [paymentPreHandler(...), <validation>]`
// on every priced route, so an invalid query was charged and then rejected with
// 400. For x402 the facilitator settlement is final before the handler runs, so
// that 400 was an irreversible charge for input we refused. For credit/trial it
// silently burned balance on a request that never produced a response body.
//
// This test drives the REAL buildServer wiring (not a hand-built app) so the
// preHandler order in src/api/server.ts is what it verifies.

import { afterEach, describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import { buildServer } from '../../src/api/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { getPaymentProvider, resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { TEST_SCHEMA_SQL } from './testdb.js';

const SECRET = 'order-test-secret';
const config = makeTestConfig({ payHmacSecret: SECRET, researchPriceUsd: '0.50' });

async function makeDb(): Promise<Db> {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const db = new Pool();
  await db.query(TEST_SCHEMA_SQL);
  return db as unknown as Db;
}

/** Dev token signed with the same price overrides buildServer uses, so a
 *  config-priced endpoint (POST /v1/research) verifies instead of mismatching. */
function devToken(endpoint: string): string {
  const signer = new DevPaymentProvider({
    secret: SECRET,
    prices: { 'POST /v1/research': config.researchPriceUsd },
  });
  return signer.createToken(endpoint).token;
}

async function countPayments(db: Db): Promise<number> {
  const res = await db.query('SELECT count(*)::int AS n FROM payments');
  return Number((res.rows[0] as { n: number }).n);
}

afterEach(() => resetPayments());

describe('paid routes validate before they charge', () => {
  it('an invalid query costs nothing and leaves the x402/dev proof unspent', async () => {
    const db = await makeDb();
    const app = await buildServer(config, db);
    const token = devToken('GET /v1/search');

    const bad = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software&size=9999',
      headers: { 'x-payment': token },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('invalid_query');
    expect(await countPayments(db)).toBe(0);

    // The proof was never handed to the provider: it is still spendable.
    const verification = await getPaymentProvider().verify(token, 'GET /v1/search');
    expect(verification.ok).toBe(true);

    await app.close();
  });

  it('an invalid query leaves a prepaid credit balance untouched', async () => {
    const db = await makeDb();
    await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_order', 100)`);
    const app = await buildServer(config, db);

    const bad = await app.inject({
      method: 'GET',
      url: '/v1/search?q=software&size=9999',
      headers: { 'x-client-key': 'acct_order' },
    });
    expect(bad.statusCode).toBe(400);

    const balance = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_order'`);
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);
    expect(await countPayments(db)).toBe(0);

    await app.close();
  });

  it('an invalid body on POST /v1/research costs nothing', async () => {
    const db = await makeDb();
    const app = await buildServer(config, db);
    const token = devToken('POST /v1/research');

    const bad = await app.inject({
      method: 'POST',
      url: '/v1/research',
      headers: { 'x-payment': token, 'content-type': 'application/json' },
      payload: {},
    });
    expect(bad.statusCode).toBe(400);
    expect(await countPayments(db)).toBe(0);

    const verification = await getPaymentProvider().verify(token, 'POST /v1/research');
    expect(verification.ok).toBe(true);

    await app.close();
  });

  it('a valid but unpaid priced request still answers 402 with the payment envelope', async () => {
    const db = await makeDb();
    const app = await buildServer(config, db);

    const res = await app.inject({ method: 'GET', url: '/v1/search?q=software' });
    expect(res.statusCode).toBe(402);
    expect(res.json().error.code).toBe('payment_required');
    expect(await countPayments(db)).toBe(0);

    await app.close();
  });
});
