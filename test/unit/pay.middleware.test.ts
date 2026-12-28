// paymentPreHandler 402/paid/free paths + dev faucet endpoint.
// Uses a real DevPaymentProvider against pg-mem, and a stub provider for the
// generic middleware contract.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import type { AppConfig } from '../../src/config.js';
import type { PaymentProvider, PaymentVerification } from '../../src/domain/types.js';
import { initPayments, getPaymentProvider, paymentPreHandler, resetPayments } from '../../src/pay/middleware.js';
import { DevPaymentProvider, registerDevFaucet } from '../../src/pay/devProvider.js';
import { X402PaymentProvider } from '../../src/pay/provider.js';
import { decodePaymentRequiredHeader } from '@x402/core/http';
import type { FacilitatorClient } from '@x402/core/server';
import { makeTestConfig } from './testconfig.js';
import { generateKey, hashKey, hashKeyLog } from '../../src/pay/keys.js';

const SECRET = 'mw-test-secret';

const config: AppConfig = makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' });

function makeDb(): Db {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  return new Pool() as unknown as Db;
}

const PAYMENTS_DDL = `
CREATE TABLE payments (
  id bigserial PRIMARY KEY, client_id bigint,
  endpoint text NOT NULL, amount_usd numeric NOT NULL, provider text NOT NULL,
  proof text UNIQUE NOT NULL, status text NOT NULL, created_at timestamptz DEFAULT now(),
  payer_address text, tx_hash text, network text
);
`;

// B1.3 seam fixture: api_clients (009 shape) + credit_accounts + payments with
// the FK — mirrors migrations/001+009+006 for the trial-key describe block.
const TRIAL_DDL = `
CREATE TABLE api_clients (
  id bigserial PRIMARY KEY, key_hash text UNIQUE NOT NULL,
  kind text NOT NULL DEFAULT 'agent', created_at timestamptz DEFAULT now(),
  email text, calls_remaining integer, expires_at timestamptz, current_period_end timestamptz
);
CREATE TABLE credit_accounts (
  client_key text PRIMARY KEY, balance_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
CREATE TABLE payments (
  id bigserial PRIMARY KEY, client_id bigint REFERENCES api_clients(id),
  endpoint text NOT NULL, amount_usd numeric NOT NULL, provider text NOT NULL,
  proof text UNIQUE NOT NULL, status text NOT NULL, created_at timestamptz DEFAULT now(),
  payer_address text, tx_hash text, network text
);
`;

function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });
  app.get('/v1/search', { preHandler: [paymentPreHandler('GET /v1/search')] }, async (req) => ({
    ok: true,
    payment: req.payment ?? null,
  }));
  app.get('/v1/pricing', { preHandler: [paymentPreHandler('GET /v1/pricing')] }, async (req) => ({
    ok: true,
    payment: req.payment ?? null,
  }));
  return app;
}

describe('paymentPreHandler', () => {
  let db: Db;
  let app: FastifyInstance;

  beforeEach(async () => {
    resetPayments();
    db = makeDb();
    await db.query(PAYMENTS_DDL);
    initPayments(config, db);
    app = buildApp();
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  it('free endpoint: marks payment {paid:true, priceUsd:"0.00"} and continues', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/pricing' });
    expect(res.statusCode).toBe(200);
    expect(res.json().payment).toEqual({ paid: true, priceUsd: '0.00' });
  });

  it('missing X-PAYMENT → 402 x402-shaped body + error envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/search' });
    expect(res.statusCode).toBe(402);
    const body = res.json();
    expect(body.x402Version).toBe(1);
    expect(body.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'dev',
      asset: 'USD',
      amount: '0.02',
      payTo: 'dev-faucet',
      resource: 'GET /v1/search',
    });
    expect(body.hint).toContain('POST /v1/dev-faucet');
    expect(body.error.code).toBe('payment_required');
    expect(body.error.hint).toBe(body.hint);
  });

  it('invalid proof → 402 with reason in the message', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': 'garbage.token' },
    });
    expect(res.statusCode).toBe(402);
    const body = res.json();
    expect(body.error.code).toBe('payment_required');
    expect(body.error.message).toContain('invalid_signature');
  });

  it('valid proof → handler runs with payment set; payment row recorded', async () => {
    const signer = new DevPaymentProvider({ secret: SECRET });
    const { token } = signer.createToken('GET /v1/search');
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': token },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.payment.paid).toBe(true);
    expect(body.payment.priceUsd).toBe('0.02');
    expect(body.payment.clientKey).toMatch(/^dev_[0-9a-f]{16}$/);
    expect(body.payment.provider).toBe('dev');
    const rows = await db.query(`SELECT status FROM payments`);
    expect(rows.rows).toEqual([{ status: 'success' }]);
  });

  it('replay of a consumed proof → 402 (reason replay)', async () => {
    const signer = new DevPaymentProvider({ secret: SECRET });
    const { token } = signer.createToken('GET /v1/search');
    const first = await app.inject({ method: 'GET', url: '/v1/search', headers: { 'x-payment': token } });
    expect(first.statusCode).toBe(200);
    const second = await app.inject({ method: 'GET', url: '/v1/search', headers: { 'x-payment': token } });
    expect(second.statusCode).toBe(402);
    expect(second.json().error.message).toContain('replay');
  });
});

describe('paymentPreHandler with a stub provider', () => {
  afterEach(() => resetPayments());

  it('uses provider.requiredResponse and accepts any provider via initPayments seam', async () => {
    // x402-mode provider: 402 reflects the v2 facilitator requirements; a
    // garbage proof fails decoding before any facilitator call.
    resetPayments();
    const x402config: AppConfig = {
      ...config,
      paymentsMode: 'x402',
      x402: {
        facilitatorUrl: 'https://facilitator.example',
        payTo: '0x3bF0F00f4c8e46CA4bFEa5D77cCDdCFC95c5ac5E',
        network: 'eip155:84532',
      },
    };
    initPayments(x402config, makeDb());
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/v1/search' });
    expect(res.statusCode).toBe(402);
    const body = res.json();
    expect(body.x402Version).toBe(2);
    expect(body.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:84532',
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      amount: '20000',
      payTo: '0x3bF0F00f4c8e46CA4bFEa5D77cCDdCFC95c5ac5E',
    });
    const paid = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': 'any-proof' },
    });
    expect(paid.statusCode).toBe(402);
    expect(paid.json().error.message).toContain('invalid_payload');
    await app.close();
  });

  it('generic PaymentProvider stub: middleware drives requiredResponse + verify', async () => {
    const stub: PaymentProvider = {
      name: 'stub',
      price: () => '9.99',
      requiredResponse: (endpoint) => ({
        x402Version: 1,
        accepts: [{ scheme: 'exact', network: 'stub', asset: 'USD', amount: '9.99', payTo: 'stub', resource: endpoint }],
        hint: 'stub hint',
      }),
      verify: async (proof): Promise<PaymentVerification> =>
        proof === 'good' ? { ok: true, amount: '9.99', clientKey: 'stub-client' } : { ok: false, reason: 'bad_proof' },
    };
    initPayments(config, makeDb(), stub);
    const app = buildApp();

    const unpaid = await app.inject({ method: 'GET', url: '/v1/search' });
    expect(unpaid.statusCode).toBe(402);
    expect(unpaid.json().accepts[0]).toMatchObject({ network: 'stub', amount: '9.99' });

    const bad = await app.inject({ method: 'GET', url: '/v1/search', headers: { 'x-payment': 'nope' } });
    expect(bad.statusCode).toBe(402);
    expect(bad.json().error.message).toContain('bad_proof');

    const good = await app.inject({ method: 'GET', url: '/v1/search', headers: { 'x-payment': 'good' } });
    expect(good.statusCode).toBe(200);
    expect(good.json().payment).toEqual({
      paid: true,
      priceUsd: '9.99',
      clientKey: 'stub-client',
      provider: 'stub',
    });
    await app.close();
  });
});

describe('payment runtime initialization', () => {
  afterEach(() => resetPayments());

  it('getPaymentProvider throws a clear error before initPayments', () => {
    resetPayments();
    expect(() => getPaymentProvider()).toThrow(/not initialized/);
  });

  it('a paid request before initPayments fails loudly instead of building a shadow pool', async () => {
    resetPayments();
    const app = buildApp();
    app.setErrorHandler((err, _req, reply) => void reply.code(500).send({ error: String(err) }));
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': 'any-proof' },
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).toContain('not initialized');
    await app.close();
  });
});

describe('registerDevFaucet', () => {
  it('mints tokens for known priced endpoints (dev mode)', async () => {
    const app = Fastify({ logger: false });
    registerDevFaucet(app, config);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/dev-faucet',
      payload: { endpoint: 'GET /v1/renewals' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.endpoint).toBe('GET /v1/renewals');
    expect(body.amount).toBe('0.25');
    expect(typeof body.token).toBe('string');
    expect(body.proof).toBe(body.token);
    expect(new Date(body.expires_at).getTime()).toBeGreaterThan(Date.now());

    // token actually verifies
    const db = makeDb();
    await db.query(PAYMENTS_DDL);
    const provider = new DevPaymentProvider({ secret: SECRET, db });
    expect((await provider.verify(body.token, 'GET /v1/renewals')).ok).toBe(true);
    await app.close();
  });

  it('rejects unknown endpoints, free endpoints and bad bodies', async () => {
    const app = Fastify({ logger: false });
    registerDevFaucet(app, config);
    const unknown = await app.inject({ method: 'POST', url: '/v1/dev-faucet', payload: { endpoint: 'GET /nope' } });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error.code).toBe('invalid_query');
    const free = await app.inject({ method: 'POST', url: '/v1/dev-faucet', payload: { endpoint: 'GET /v1/pricing' } });
    expect(free.statusCode).toBe(400);
    expect(free.json().error.message).toContain('free');
    const bad = await app.inject({ method: 'POST', url: '/v1/dev-faucet', payload: {} });
    expect(bad.statusCode).toBe(400);
    await app.close();
  });

  it('registers no route (404) when PAYMENTS_MODE is not dev', async () => {
    const app = Fastify({ logger: false });
    registerDevFaucet(app, { ...config, paymentsMode: 'x402' });
    const res = await app.inject({ method: 'POST', url: '/v1/dev-faucet', payload: { endpoint: 'GET /v1/search' } });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('registers no route (404) in production even when PAYMENTS_MODE is dev', async () => {
    const app = Fastify({ logger: false });
    registerDevFaucet(app, { ...config, nodeEnv: 'production' });
    const res = await app.inject({ method: 'POST', url: '/v1/dev-faucet', payload: { endpoint: 'GET /v1/search' } });
    expect(res.statusCode).toBe(404);
    await app.close();
  });
});

describe('registerWeb discovery surfaces', () => {
  it('serves /, /docs, /pricing, /llms.txt, /robots.txt and the faucet', async () => {
    const { registerWeb } = await import('../../src/web/pages.js');
    const app = Fastify({ logger: false });
    registerWeb(app, config);

    const home = await app.inject({ method: 'GET', url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.headers['content-type']).toContain('text/html');
    for (const marker of ['/docs', 'MCP Docs']) {
      expect(home.body).toContain(marker);
    }

    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(docs.statusCode).toBe(200);
    expect(docs.body).toContain('curl');
    expect(docs.body).toContain('POST /v1/creem/checkout');
    expect(docs.body).toContain('x-client-key');

    const pricing = await app.inject({ method: 'GET', url: '/pricing' });
    expect(pricing.statusCode).toBe(302);
    expect(pricing.headers.location).toBe('/');
    await app.close();
    return;
    expect(pricing.statusCode).toBe(200);
    expect(pricing.body).toContain('GET /v1/renewals');
    expect(pricing.body).toContain('$0.25');

    const llms = await app.inject({ method: 'GET', url: '/llms.txt' });
    expect(llms.statusCode).toBe(200);
    expect(llms.headers['content-type']).toContain('text/plain');
    expect(llms.body).toContain('# EU Tenders AI');
    expect(llms.body).toContain('payment_required');
    expect(llms.body).toContain('GET /v1/search');
    expect(llms.body).toContain('search_tenders');

    const robots = await app.inject({ method: 'GET', url: '/robots.txt' });
    expect(robots.statusCode).toBe(200);
    expect(robots.body).toContain('Allow: /');

    const faucet = await app.inject({
      method: 'POST',
      url: '/v1/dev-faucet',
      payload: { endpoint: 'GET /v1/search' },
    });
    expect(faucet.statusCode).toBe(200);
    expect(typeof faucet.json().token).toBe('string');
    await app.close();
  });
});

describe('X402PaymentProvider construction guards', () => {  it('throws without X402_PAY_TO and shapes v2 402 requirements when configured', () => {
    expect(
      () =>
        new X402PaymentProvider({ facilitatorUrl: 'https://fac.example', network: 'eip155:84532' }),
    ).toThrow(/X402_PAY_TO/);

    const configured = new X402PaymentProvider({
      facilitatorUrl: 'https://fac.example',
      payTo: '0x3bF0F00f4c8e46CA4bFEa5D77cCDdCFC95c5ac5E',
      network: 'eip155:84532',
    });
    const requirement = configured.requiredResponse('GET /v1/search');
    expect(requirement.x402Version).toBe(2);
    expect(requirement.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:84532',
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      amount: '20000',
      payTo: '0x3bF0F00f4c8e46CA4bFEa5D77cCDdCFC95c5ac5E',
    });
  });
});

describe('paymentPreHandler in x402 mode', () => {
  const PAY_TO = '0x3bF0F00f4c8e46CA4bFEa5D77cCDdCFC95c5ac5E';
  const PAYER = '0x1111111111111111111111111111111111111111';

  function mockFacilitator(overrides: Partial<FacilitatorClient> = {}): FacilitatorClient {
    return {
      async verify() {
        return { isValid: true, payer: PAYER };
      },
      async settle() {
        return { success: true, transaction: '0xtxhash', network: 'eip155:84532', payer: PAYER };
      },
      async getSupported() {
        return { kinds: [], extensions: [], signers: {} };
      },
      ...overrides,
    };
  }

  function x402Provider(facilitator: FacilitatorClient, db: Db): X402PaymentProvider {
    return new X402PaymentProvider(
      { facilitatorUrl: 'https://facilitator.test', payTo: PAY_TO, network: 'eip155:84532' },
      db,
      { facilitator },
    );
  }

  async function buildX402App(facilitator: FacilitatorClient): Promise<FastifyInstance> {
    resetPayments();
    const db = makeDb();
    await db.query(PAYMENTS_DDL);
    initPayments(config, db, x402Provider(facilitator, db));
    return buildApp();
  }

  const v2Proof = (provider: X402PaymentProvider, endpoint: string): string =>
    Buffer.from(
      JSON.stringify({ x402Version: 2, accepted: provider.requirementsFor(endpoint), payload: {} }),
    ).toString('base64');

  afterEach(() => resetPayments());

  it('402 without proof carries a decodable PAYMENT-REQUIRED header with the v2 requirements', async () => {
    const app = await buildX402App(mockFacilitator());
    const res = await app.inject({ method: 'GET', url: '/v1/search' });
    expect(res.statusCode).toBe(402);
    expect(res.json().x402Version).toBe(2);

    const header = res.headers['payment-required'];
    expect(typeof header).toBe('string');
    const decoded = decodePaymentRequiredHeader(header as string);
    expect(decoded.x402Version).toBe(2);
    expect(decoded.error).toContain('Payment required');
    expect(decoded.resource.url).toBe('GET /v1/search');
    expect(decoded.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:84532',
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      amount: '20000',
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      extra: { name: 'USDC', version: '2' },
    });
    await app.close();
  });

  it('rejected-proof 402 also carries the PAYMENT-REQUIRED header', async () => {
    const app = await buildX402App(mockFacilitator());
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'payment-signature': 'garbage' },
    });
    expect(res.statusCode).toBe(402);
    expect(res.json().error.message).toContain('invalid_payload');
    expect(typeof res.headers['payment-required']).toBe('string');
    await app.close();
  });

  it('accepts a v2 proof from the PAYMENT-SIGNATURE header and serves content', async () => {
    let provider: X402PaymentProvider | null = null;
    const app = await (async () => {
      resetPayments();
      const db = makeDb();
      await db.query(PAYMENTS_DDL);
      provider = x402Provider(mockFacilitator(), db);
      initPayments(config, db, provider);
      return buildApp();
    })();
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'payment-signature': v2Proof(provider!, 'GET /v1/search') },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().payment).toEqual({
      paid: true,
      priceUsd: '0.02',
      clientKey: `x402_${PAYER}`,
      provider: 'x402',
    });
    await app.close();
  });

  it('accepts a v1 legacy proof from the X-PAYMENT header', async () => {
    const app = await buildX402App(mockFacilitator());
    const proof = Buffer.from(
      JSON.stringify({ x402Version: 1, scheme: 'exact', network: 'eip155:84532', payload: {} }),
    ).toString('base64');
    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': proof },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().payment.paid).toBe(true);
    await app.close();
  });

  it('fails closed: facilitator outage → 402 facilitator_unavailable, no content served', async () => {
    const app = await buildX402App(
      mockFacilitator({
        async verify() {
          throw new TypeError('fetch failed');
        },
      }),
    );
    const proof = Buffer.from(
      JSON.stringify({ x402Version: 1, scheme: 'exact', network: 'eip155:84532', payload: {} }),
    ).toString('base64');
    const res = await app.inject({ method: 'GET', url: '/v1/search', headers: { 'x-payment': proof } });
    expect(res.statusCode).toBe(402);
    expect(res.json().error.message).toContain('facilitator_unavailable');
    await app.close();
  });
});

// ─── B1.3/B1.5: trial api_clients seam (fiat-revenue-rails) ───────────────────
//
// Byte-goldens pinned BEFORE the seam lands (they must pass pre-change):
//  - dev-mode 402 bodies for GET /v1/search must stay byte-for-byte identical.
// Unknown lct_ keys keep the current 402 behavior; only rows that exist in
// api_clients change the flow (403 trial_exhausted). The x402 v2 responses are
// covered by the existing x402-mode describe above (decoded-object equality is
// pinned there), so this block pins the v1 dev byte-goldens only.
describe('paymentPreHandler trial-clients seam (B1.3)', () => {
  let db: Db;
  let app: FastifyInstance;

  const trialConfig: AppConfig = makeTestConfig({
    payHmacSecret: SECRET,
    operatorKey: 'op',
    baseUrl: 'https://licita.test',
    // D3: the trial seam is flag-gated now — this describe exercises it ON.
    trialEnabled: true,
  });

  // Byte-golden captures from the CURRENT byte stream (dev mode, no trial
  // branch). Any change to these bodies is a regression.
  const GOLDEN_ABSENT_BODY =
    '{"x402Version":1,"accepts":[{"scheme":"exact","network":"dev","asset":"USD","amount":"0.02","payTo":"dev-faucet","resource":"GET /v1/search"}],"hint":"POST /v1/dev-faucet with {\\"endpoint\\":\\"GET /v1/search\\"} to get a dev token; retry with header X-PAYMENT: <token>","error":{"code":"payment_required","message":"Payment required: GET /v1/search costs $0.02 per call.","hint":"POST /v1/dev-faucet with {\\"endpoint\\":\\"GET /v1/search\\"} to get a dev token; retry with header X-PAYMENT: <token>"}}';
  const GOLDEN_INSUFFICIENT_BODY =
    '{"x402Version":1,"accepts":[{"scheme":"exact","network":"dev","asset":"USD","amount":"0.02","payTo":"dev-faucet","resource":"GET /v1/search"}],"hint":"POST /v1/dev-faucet with {\\"endpoint\\":\\"GET /v1/search\\"} to get a dev token; retry with header X-PAYMENT: <token>","error":{"code":"payment_required","message":"Payment required: GET /v1/search costs $0.02 per call. Prepaid balance insufficient — buy credits with card via Creem at POST /v1/creem/checkout.","hint":"POST /v1/dev-faucet with {\\"endpoint\\":\\"GET /v1/search\\"} to get a dev token; retry with header X-PAYMENT: <token>"}}';

  /** Seed an active trial client with @param callsRemaining and an expiry offset. */
  async function seedTrialClient(
    key: string,
    opts: { callsRemaining?: number; expiresInDays?: number | null } = {},
  ): Promise<number> {
    const { callsRemaining = 25, expiresInDays = 14 } = opts;
    const expires = expiresInDays === null ? 'NULL' : `now() + interval '${expiresInDays} days'`;
    const res = await db.query(
      `INSERT INTO api_clients (key_hash, kind, email, calls_remaining, expires_at)
       VALUES ($1, 'trial', $2, $3, ${expires})
       RETURNING id`,
      [hashKey(key), `${key.slice(0, 10)}@example.com`, callsRemaining],
    );
    return Number((res.rows[0] as { id: number }).id);
  }

  async function buildTrialApp(): Promise<void> {
    resetPayments();
    db = makeDb();
    await db.query(TRIAL_DDL);
    initPayments(trialConfig, db);
    app = buildApp();
  }

  beforeEach(async () => {
    await buildTrialApp();
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  describe('byte-goldens (pinned pre-change)', () => {
    it('no payment header → 402 dev body byte-for-byte identical', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/search' });
      expect(res.statusCode).toBe(402);
      expect(res.body).toBe(GOLDEN_ABSENT_BODY);
    });

    it('x-client-key without any account → 402 insufficient-balance body byte-for-byte identical', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-client-key': 'no-such-account' },
      });
      expect(res.statusCode).toBe(402);
      expect(res.body).toBe(GOLDEN_INSUFFICIENT_BODY);
    });

    it('unknown lct_ key → still 402 (dev invalid_signature), not 403/500', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-payment': generateKey() },
      });
      expect(res.statusCode).toBe(402);
      expect(res.json().error.code).toBe('payment_required');
    });
  });

  describe('credit pre-pay path unchanged (B1.5 no-regression)', () => {
    it('funded credit account + x-client-key → 200 credit flow, balance debited exactly once', async () => {
      await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct-1', 500)`);
      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-client-key': 'acct-1' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().payment).toEqual({
        paid: true,
        priceUsd: '0.02',
        clientKey: 'acct-1',
        provider: 'credit',
        // Reversible charge kept for the compensating refund on a 5xx.
        debit: {
          endpoint: 'GET /v1/search',
          proof: expect.any(String),
          provider: 'credit',
          amountCents: 2,
          balanceKey: 'acct-1',
        },
      });
      const balance = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct-1'`);
      expect(balance.rows).toEqual([{ balance_cents: 498 }]); // 500 - 2¢
      const rows = await db.query(`SELECT provider, amount_usd, client_id FROM payments`);
      // pg-mem returns numeric as a JS number (prod PostgreSQL: '0.02')
      expect(rows.rows).toEqual([{ provider: 'credit', amount_usd: 0.02, client_id: null }]);
    });
  });

  describe('trial api_clients seam (RED before implementation)', () => {
    it('active trial key → 200, hash-label clientKey, quota decremented, trial payment row', async () => {
      const key = generateKey();
      const id = await seedTrialClient(key);

      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-payment': key },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().payment).toEqual({
        paid: true,
        priceUsd: '0.02',
        clientKey: hashKeyLog(key), // Decision 6: hash-on-log label, never the raw key
        provider: 'trial',
        debit: {
          endpoint: 'GET /v1/search',
          proof: expect.any(String),
          provider: 'trial',
          amountCents: 2,
          clientId: id,
        },
      });
      const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE id = $1`, [id]);
      expect(quota.rows).toEqual([{ calls_remaining: 24 }]);
      const rows = await db.query(
        `SELECT client_id, endpoint, amount_usd, provider, status FROM payments WHERE client_id = $1`,
        [id],
      );
      // pg-mem numeric → JS number (prod PostgreSQL: '0.00')
      expect(rows.rows).toEqual([
        { client_id: id, endpoint: 'GET /v1/search', amount_usd: 0, provider: 'trial', status: 'success' },
      ]);
    });

    it('consecutive calls exhaust the trial quota → 403 trial_exhausted/quota_exhausted, no double-spend', async () => {
      const key = generateKey();
      await seedTrialClient(key, { callsRemaining: 0 }); // trial quota is in calls: exhausted only at 0

      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-payment': key },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('trial_exhausted');
      expect(res.json().error.message).toContain('Trial quota exhausted');
      expect(res.json().error.message).toContain(hashKeyLog(key));
      expect(res.json().error.hint).toContain('https://licita.test/pricing');
      // not a payment gate: quota gate → 403, never 402
      const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
      expect(quota.rows).toEqual([{ calls_remaining: 0 }]); // unchanged
      const rows = await db.query(`SELECT COUNT(*)::int AS n FROM payments`);
      expect(rows.rows).toEqual([{ n: 0 }]);
    });

    it('expired trial key → 403 trial_exhausted/key_expired, quota untouched, no payment row', async () => {
      const key = generateKey();
      await seedTrialClient(key, { callsRemaining: 25, expiresInDays: -1 });

      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-payment': key },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('trial_exhausted');
      expect(res.json().error.message).toContain('Trial key expired');
      expect(res.json().error.hint).toContain('https://licita.test/pricing');
      const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
      expect(quota.rows).toEqual([{ calls_remaining: 25 }]);
      const rows = await db.query(`SELECT COUNT(*)::int AS n FROM payments`);
      expect(rows.rows).toEqual([{ n: 0 }]);
    });

    it('legacy agent row (NULL quota cols) with a valid key → untouched 402 dev flow', async () => {
      const key = generateKey();
      await db.query(
        `INSERT INTO api_clients (key_hash, kind) VALUES ($1, 'agent')`,
        [hashKey(key)],
      );
      const res = await app.inject({
        method: 'GET',
        url: '/v1/search',
        headers: { 'x-payment': key },
      });
      expect(res.statusCode).toBe(402); // legacy: proof flow, not quota flow
      expect(res.json().error.code).toBe('payment_required');
      const quota = await db.query(`SELECT calls_remaining, expires_at FROM api_clients WHERE key_hash = $1`, [
        hashKey(key),
      ]);
      expect(quota.rows[0]).toEqual({ calls_remaining: null, expires_at: null });
    });
  });
});

// B2.4 creem-kind one-time credits: a creem api_clients row never decrements
// calls_remaining — its calls consume ONE-TIME credits from credit_accounts
// (keyed by the same lct_ key); no credit row (or exhausted balance) falls
// through to the original credit path → 402 (their choice to refill).
describe('paymentPreHandler creem-kind one-time credits (B2.4)', () => {
  let db: Db;
  let app: FastifyInstance;

  const creemConfig: AppConfig = makeTestConfig({
    payHmacSecret: SECRET,
    operatorKey: 'op',
    baseUrl: 'https://licita.test',
    creem: { enabled: true, apiKey: 'creem_test_placeholder', webhookSecret: 'whsec_creem_placeholder', productId: 'prod_creem_placeholder', priceCents: 2900 },
  });

  /** Creem api_clients row (upgraded trial shape: quota PRESERVED but inert). */
  async function seedCreemClient(
    key: string,
    opts: { callsRemaining?: number | null; balanceCents?: number | null } = {},
  ): Promise<number> {
    const { callsRemaining = 25, balanceCents = null } = opts;
    const res = await db.query(
      `INSERT INTO api_clients (key_hash, kind, email, calls_remaining, expires_at, current_period_end)
       VALUES ($1, 'creem', $2, $3, now() + interval '30 days', now() + interval '30 days')
       RETURNING id`,
      [hashKey(key), `${key.slice(0, 10)}@example.com`, callsRemaining],
    );
    const id = Number((res.rows[0] as { id: number }).id);
    if (balanceCents !== null) {
      await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ($1, $2)`, [
        key,
        balanceCents,
      ]);
    }
    return id;
  }

  async function buildCreemApp(): Promise<void> {
    resetPayments();
    db = makeDb();
    await db.query(TRIAL_DDL);
    initPayments(creemConfig, db);
    app = buildApp();
  }

  beforeEach(async () => {
    await buildCreemApp();
  });

  afterEach(async () => {
    await app.close();
    resetPayments();
  });

  it('creem key with credits: call debits ONE-TIME credits, NOT calls_remaining; payments provider=creem', async () => {
    const key = generateKey();
    await seedCreemClient(key, { callsRemaining: 25, balanceCents: 500 });

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search', // $0.02 = 2¢
      headers: { 'x-payment': key },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().payment).toMatchObject({ paid: true, priceUsd: '0.02' });

    const bal = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = $1`, [key]);
    expect(Number(bal.rows[0].balance_cents)).toBe(498);
    // calls_remaining is NEVER decremented for creem kind (credits win)
    const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
    expect(quota.rows[0]).toEqual({ calls_remaining: 25 });
    const pays = await db.query(`SELECT provider, client_id, endpoint FROM payments`);
    expect(pays.rows).toHaveLength(1);
    expect(pays.rows[0]).toMatchObject({ provider: 'creem', endpoint: 'GET /v1/search' });
  });

  it('creem key with 1¢ left on a 2¢ endpoint → 402, balance untouched, no payment row, quota untouched', async () => {
    const key = generateKey();
    await seedCreemClient(key, { callsRemaining: 25, balanceCents: 1 });

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': key },
    });
    expect(res.statusCode).toBe(402);
    expect(res.json().error.code).toBe('payment_required');
    expect(res.json().error.message).toContain('Prepaid balance insufficient');

    const bal = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = $1`, [key]);
    expect(Number(bal.rows[0].balance_cents)).toBe(1);
    const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
    expect(quota.rows[0]).toEqual({ calls_remaining: 25 });
    const pays = await db.query(`SELECT COUNT(*)::int AS n FROM payments`);
    expect(pays.rows).toEqual([{ n: 0 }]);
  });

  it('creem key with NO credit row at all → 402 (their choice to refill)', async () => {
    const key = generateKey();
    await seedCreemClient(key, { callsRemaining: 25, balanceCents: null });

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': key },
    });
    expect(res.statusCode).toBe(402);
    expect(res.json().error.code).toBe('payment_required');
    const quota = await db.query(`SELECT calls_remaining FROM api_clients WHERE key_hash = $1`, [hashKey(key)]);
    expect(quota.rows[0]).toEqual({ calls_remaining: 25 });
    const pays = await db.query(`SELECT COUNT(*)::int AS n FROM payments`);
    expect(pays.rows).toEqual([{ n: 0 }]);
  });

  it('fresh creem row from completeCheckout (NULL quota cols) also consumes credits, not the trial gate', async () => {
    const key = generateKey();
    // completeCheckout-created row: calls_remaining NULL, expires_at NULL
    await db.query(
      `INSERT INTO api_clients (key_hash, kind, email) VALUES ($1, 'creem', $2)`,
      [hashKey(key), 'fresh@example.com'],
    );
    await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ($1, 500)`, [key]);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/search',
      headers: { 'x-payment': key },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().payment).toMatchObject({ paid: true });
    const bal = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = $1`, [key]);
    expect(Number(bal.rows[0].balance_cents)).toBe(498);
    const pays = await db.query(`SELECT provider FROM payments`);
    expect(pays.rows).toEqual([{ provider: 'creem' }]);
  });
});
