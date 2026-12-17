// Creem one-time credit packs + credits-only production flow.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../../src/config.js';
import { buildServer } from '../../src/api/server.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { completeCreditPurchase, resolveCreditAccount } from '../../src/pay/billing.js';
import { generateKey, hashKey } from '../../src/pay/keys.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb, countRows } from './testdb.js';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const PACKS = {
  pack5: 'prod_credits_5',
  pack10: 'prod_credits_10',
  pack25: 'prod_credits_25',
};

const CREDITS_ON = makeTestConfig({
  paymentsMode: 'credits',
  creem: {
    enabled: true,
    apiKey: 'creem_test_x',
    webhookSecret: 'whsec_credits',
    productId: 'prod_legacy',
    priceCents: 2900,
    creditPacks: PACKS,
  },
});

function sig(payload: string, secret = 'whsec_credits'): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

async function postWebhook(app: FastifyInstance, event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  return app.inject({
    method: 'POST',
    url: '/v1/creem/webhook',
    headers: { 'content-type': 'application/json', 'creem-signature': sig(payload) },
    payload,
  });
}

describe('Creem credit pack checkout', () => {
  let db: ReturnType<typeof makeTestDb> extends Promise<infer T> ? T : never;
  let app: FastifyInstance;

  beforeEach(async () => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ checkout_url: 'https://checkout.creem.io/c/pay/cs_credits' }) });
    db = await makeTestDb();
    app = await buildServer(CREDITS_ON, db);
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  it('creates a Creem checkout for the selected pack product', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/creem/checkout',
      payload: { email: 'buyer@example.com', credits: '10' },
    });
    expect(res.statusCode).toBe(303);
    expect(res.json().data.url).toBe('https://checkout.creem.io/c/pay/cs_credits');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.product_id).toBe(PACKS.pack10);
    expect(body.customer.email).toBe('buyer@example.com');
  });

  it('returns 409 when that pack product id is not configured', async () => {
    await app.close();
    app = await buildServer(
      makeTestConfig({
        paymentsMode: 'credits',
        creem: { ...CREDITS_ON.creem, creditPacks: { ...PACKS, pack25: '' } },
      }),
      db,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/v1/creem/checkout',
      payload: { email: 'buyer@example.com', credits: '25' },
    });
    expect(res.statusCode).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a request that mixes plan and credits', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/creem/checkout',
      payload: { email: 'buyer@example.com', plan: 'radar', credits: '5' },
    });
    expect(res.statusCode).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('completeCreditPurchase / credit account identity', () => {
  let db: Awaited<ReturnType<typeof makeTestDb>>;

  beforeEach(async () => {
    db = await makeTestDb();
  });

  it('issues a key once, credits the account, and reuses both on repeat purchase', async () => {
    const first = await completeCreditPurchase(db, CREDITS_ON, { email: 'Repeat@Example.com', pack: '5' });
    expect(first.created).toBe(true);
    expect(first.issuedKey?.startsWith('lct_')).toBe(true);
    expect(first.balanceCents).toBe(500);

    const row = (await db.query('SELECT id, kind, email, key_hash FROM api_clients WHERE lower(email)=lower($1)', ['repeat@example.com'])).rows[0] as { id: number; kind: string; email: string; key_hash: string };
    expect(row.kind).toBe('creem');
    expect(row.email).toBe('repeat@example.com');
    expect(row.key_hash).toBe(hashKey(first.issuedKey!));

    const account = await resolveCreditAccount(db, first.issuedKey!);
    expect(account).toMatchObject({ balance_cents: 500 });

    const second = await completeCreditPurchase(db, CREDITS_ON, { email: 'repeat@example.com', pack: '10' });
    expect(second.created).toBe(false);
    expect(second.issuedKey).toBeUndefined();
    expect(second.balanceCents).toBe(1500);
    expect(await countRows(db, 'api_clients')).toBe(1);
    expect(await countRows(db, 'credit_accounts')).toBe(1);
  });

  it('rejects credit purchase when Creem is disabled', async () => {
    const off = makeTestConfig({ creem: { ...CREDITS_ON.creem, enabled: false } });
    await expect(completeCreditPurchase(db, off, { email: 'x@example.com', pack: '5' })).rejects.toThrow(/CREEM_ENABLED/);
  });
});

describe('Creem credit pack webhook', () => {
  let db: Awaited<ReturnType<typeof makeTestDb>>;
  let app: FastifyInstance;

  beforeEach(async () => {
    fetchMock.mockReset();
    db = await makeTestDb();
    app = await buildServer(CREDITS_ON, db);
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  it('credits the pack balance once and keeps replay idempotent', async () => {
    const event = {
      id: 'evt_pack_1',
      eventType: 'checkout.completed',
      object: {
        id: 'cs_pack_1',
        customer: { email: 'pack@example.com' },
        product: { id: PACKS.pack10 },
      },
    };
    const first = await postWebhook(app, event);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ ok: true });
    expect(await countRows(db, 'api_clients')).toBe(1);
    expect(await countRows(db, 'credit_accounts')).toBe(1);
    const acct = (await db.query('SELECT balance_cents FROM credit_accounts')).rows[0] as { balance_cents: number };
    expect(acct.balance_cents).toBe(1000);
    const client = (await db.query('SELECT kind, key_hash FROM api_clients')).rows[0] as { kind: string; key_hash: string };
    expect(client.kind).toBe('creem');
    // stored account key is derived from the key hash, not the raw key
    const stored = (await db.query('SELECT client_key FROM credit_accounts')).rows[0] as { client_key: string };
    expect(stored.client_key).toBe(`acct:${client.key_hash}`);

    const replay = await postWebhook(app, event);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual({ ok: true, replay: true });
    expect(await countRows(db, 'credit_accounts')).toBe(1);
    expect(((await db.query('SELECT balance_cents FROM credit_accounts')).rows[0] as { balance_cents: number }).balance_cents).toBe(1000);
  });
});

describe('credits-only paid API flow', () => {
  let db: Awaited<ReturnType<typeof makeTestDb>>;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = await makeTestDb();
    app = await buildServer(CREDITS_ON, db);
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  it('debits a lct_ account keyed by acct:<key_hash> and records the payment', async () => {
    const key = generateKey();
    const keyHash = hashKey(key);
    await db.query(
      `INSERT INTO api_clients(key_hash, kind, email) VALUES ($1, 'creem', 'payer@example.com')`,
      [keyHash],
    );
    await db.query(`INSERT INTO credit_accounts(client_key, balance_cents) VALUES ($1, 100)`, [`acct:${keyHash}`]);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/tenders/1',
      headers: { 'x-client-key': key },
    });
    expect(res.statusCode).not.toBe(402);
    expect(res.statusCode).not.toBe(403);
    const bal = (await db.query('SELECT balance_cents FROM credit_accounts WHERE client_key=$1', [`acct:${keyHash}`])).rows[0] as { balance_cents: number };
    expect(bal.balance_cents).toBe(98);
    const pay = (await db.query(`SELECT provider, status FROM payments ORDER BY id DESC LIMIT 1`)).rows[0] as { provider: string; status: string };
    expect(pay).toEqual({ provider: 'creem', status: 'success' });
  });

  it('returns a plain 402 JSON envelope (no x402 fields/headers) when unpaid', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/search?q=software' });
    expect(res.statusCode).toBe(402);
    expect(res.headers['payment-required']).toBeUndefined();
    const body = res.json();
    expect(body).toMatchObject({ error: { code: 'payment_required' } });
    expect(body.x402Version).toBeUndefined();
    expect(body.accepts).toBeUndefined();
    expect(`${body.error.hint}`).toContain('/v1/creem/checkout');
    expect(`${body.error.hint}`).not.toMatch(/USDC|x402/i);
  });

  it('GET /v1/billing resolves an lct_ key balance', async () => {
    const key = generateKey();
    await db.query(`INSERT INTO api_clients(key_hash, kind, email) VALUES ($1, 'creem', 'bal@example.com')`, [hashKey(key)]);
    await db.query(`INSERT INTO credit_accounts(client_key, balance_cents) VALUES ($1, 750)`, [`acct:${hashKey(key)}`]);
    const res = await app.inject({ method: 'GET', url: '/v1/billing', headers: { 'x-client-key': key } });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({ balance_cents: 750, balance_usd: '7.50' });
  });

  it('the legacy x402 credit purchase route is gone', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/billing/credits/5' });
    expect(res.statusCode).toBe(404);
  });
});

describe('/pricing credit-pack checkout form', () => {
  it('renders the Creem checkout form with configured pack options', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, CREDITS_ON);
    const res = await app.inject({ method: 'GET', url: '/pricing' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('id="credit-pack"');
    expect(res.body).toContain('data-credit-pack="1"');
    expect(res.body).toContain('action="/v1/creem/checkout"');
    for (const pack of ['5', '10', '25']) {
      expect(res.body).toContain(`<option value="${pack}">`);
    }
    await app.close();
  });

  it('shows the unavailable note when no pack product ids are configured', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());
    const res = await app.inject({ method: 'GET', url: '/pricing' });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('id="credit-pack"');
    expect(res.body).toContain('id="credit-pack-unavailable"');
    await app.close();
  });
});
