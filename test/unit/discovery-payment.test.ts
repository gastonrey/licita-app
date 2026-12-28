// Discovery surfaces must teach an external agent the prepaid-credits flow end
// to end: buy a $5/$10/$25 pack by card via Creem, send the emailed API key as
// x-client-key, and handle the plain 402 JSON error envelope. These are content
// assertions on /llms.txt, /docs, /v1/pricing and the machine-readable
// payment_flow — the artifacts an autonomous agent reads.

import { describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from '../../src/config.js';
import { registerWeb } from '../../src/web/pages.js';
import { buildPricing } from '../../src/api/routes/pricing.js';
import { makeTestConfig } from './testconfig.js';

const config: AppConfig = makeTestConfig();

async function webApp(mode: AppConfig['paymentsMode'] = 'dev', overrides: Partial<AppConfig> = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  registerWeb(app, { ...config, paymentsMode: mode, ...overrides });
  return app;
}

describe('discovery surfaces teach the prepaid-credits flow', () => {
  it('/llms.txt documents the Creem credit-pack purchase and x-client-key debit contract', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/llms.txt' });
    expect(res.statusCode).toBe(200);
    for (const needle of [
      '# EU Tenders AI',
      'payment_required',
      'GET /v1/search',
      'search_tenders',
      'POST /v1/creem/checkout',
      'POST /v1/creem/webhook',
      'checkout_url',
      'billing_purchase_credits',
      'billing_get_balance',
      'x-client-key',
      'GET /v1/billing',
      '$5',
      '$10',
      '$25',
    ]) {
      expect(res.body, `llms.txt missing "${needle}"`).toContain(needle);
    }
    expect(res.body).not.toContain('USDC');
    expect(res.body).not.toContain('x402');
    expect(res.body).not.toContain('PAYMENT-SIGNATURE');
    await app.close();
  });

  it('/llms.txt frames renewals as honest deterministic heuristics, not probabilities', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/llms.txt' });
    expect(res.body).toMatch(/methodology/);
    expect(res.body).toMatch(/deterministic\s+heuristic/i);
    expect(res.body).toMatch(/confidence_scale/);
    expect(res.body).toMatch(/low/);
    expect(res.body).toMatch(/high/);
    expect(res.body).not.toMatch(/probability model/i);
    await app.close();
  });

  it('/docs shows the Creem credit-pack curl flow with x-client-key usage', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.statusCode).toBe(200);
    for (const needle of ['curl', 'POST /v1/creem/checkout', 'x-client-key', 'GET /v1/billing', 'lct_', 'POST /v1/creem/webhook']) {
      expect(res.body, `/docs missing "${needle}"`).toContain(needle);
    }
    expect(res.body).not.toContain('USDC');
    expect(res.body).not.toContain('x402');
    expect(res.body).not.toContain('PAYMENT-SIGNATURE');
    await app.close();
  });

  it('/docs is pricing-honest when creem is DISABLED: not enabled, 404s, credits available (B2.6)', async () => {
    const app = await webApp('dev', { creem: { enabled: false, apiKey: '', webhookSecret: '', productId: '', priceCents: 2900 } });
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.statusCode).toBe(200);
    for (const needle of [
      'Creem billing is <strong>not enabled</strong>',
      'CREEM_ENABLED=false',
      'answers <code>404</code>',
      'credit packs',
      'Trial/pro keys are <strong>not enabled</strong>',
      'TRIAL_ENABLED=false',
      'unaffected',
    ]) {
      expect(res.body, `/docs missing "${needle}"`).toContain(needle);
    }
    expect(res.body).not.toContain('€29.00/month'); // never advertise a subscription that is not deployed
    expect(res.body).not.toContain('Known trade-off for trial keys (B1)'); // trial quota branch does not exist off
    await app.close();
  });

  it('/docs documents the B1 trial trade-off ONLY when TRIAL_ENABLED=true (D5 honesty)', async () => {
    const app = await webApp('dev', { creem: { enabled: false, apiKey: '', webhookSecret: '', productId: '', priceCents: 2900 }, trialEnabled: true });
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.statusCode).toBe(200);
    for (const needle of ['Known trade-off for trial keys (B1)', '24 of the 25 calls are usable', '403 trial_exhausted']) {
      expect(res.body, `/docs missing "${needle}"`).toContain(needle);
    }
    expect(res.body).not.toContain('not enabled on this deployment');
    await app.close();
  });

  it('/docs advertises the creem arm with a config-derived price and honest credit mechanics (B2.6)', async () => {
    const app = await webApp('dev', { creem: { enabled: true, apiKey: 'creem_test_x', webhookSecret: 'whsec_x', productId: 'prod_x', priceCents: 4950 } });
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.statusCode).toBe(200);
    for (const needle of [
      'POST /v1/creem/checkout',
      '€49.50/month', // derived from the configured cents, never a hardcoded 29.00
      '€39/month', // public Radar plan, independent of the legacy cents field
      'POST /v1/creem/webhook',
      'credit packs',
      'kind=creem',
      '402',
      'never sees a card number',
    ]) {
      expect(res.body, `/docs missing "${needle}"`).toContain(needle);
    }
    expect(res.body).not.toContain('not enabled on this deployment');
    expect(res.body).not.toContain('CREEM_PRICE_CENTS');
    await app.close();
  });

  it('redirects retired pricing pages to the early-access landing', async () => {
    const app = await webApp();
    for (const url of ['/pricing', '/es/pricing']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).toContain('pricing-page');
    }
    await app.close();
  });
  it('redirects retired Spanish pricing instead of serving credit bundles', async () => {
    const app = await webApp();
    const es = await app.inject({ method: 'GET', url: '/es/pricing' });
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('pricing-page');
    await app.close();
  });
  it('buildPricing payment_flow is machine-readable prepaid credits via Creem', () => {
    const p = buildPricing('credits');
    expect(p.payment_flow).toMatchObject({
      protocol: 'prepaid_credits',
      provider: 'creem',
      purchase_endpoint: 'POST /v1/creem/checkout',
      client_key_header: 'x-client-key',
      balance_endpoint: 'GET /v1/billing',
    });
    const steps = (p.payment_flow.steps as string[]).join(' ');
    expect(steps).toContain('POST /v1/creem/checkout');
    expect(steps).toContain('x-client-key');
    expect(steps).toContain('402');
    expect(steps).not.toContain('USDC');
    expect(steps).not.toContain('x402');
  });

  it('buildPricing advertises prepaid credit packs with Creem availability (P2)', () => {
    const p = buildPricing('credits', {
      enabled: true,
      priceCents: 3900,
      creditPacks: { pack5: 'prod_c5', pack10: 'prod_c10', pack25: 'prod_c25' },
    });
    expect(p.billing).toMatchObject({
      mechanism: 'prepaid_credits',
      provider: 'creem',
      balance_endpoint: 'GET /v1/billing',
      purchase_endpoint: 'POST /v1/creem/checkout',
    });
    const packs = p.billing.bundles as Array<{ pack: string; amount_usd: string; available: boolean }>;
    expect(packs).toEqual([
      { pack: '5', credits_usd: '5.00', amount_usd: '5.00', available: true, purchase_endpoint: 'POST /v1/creem/checkout' },
      { pack: '10', credits_usd: '10.00', amount_usd: '10.00', available: true, purchase_endpoint: 'POST /v1/creem/checkout' },
      { pack: '25', credits_usd: '25.00', amount_usd: '25.00', available: true, purchase_endpoint: 'POST /v1/creem/checkout' },
    ]);
    expect(String(p.billing.usage)).toContain('x-client-key');
    const disabled = buildPricing('credits');
    expect((disabled.billing.bundles as Array<{ available: boolean }>).every((b) => !b.available)).toBe(true);
  });

  it('buildPricing is pricing-honest about the creem subscription arm (B2.6): disabled → available=false', () => {
    const p = buildPricing('dev'); // default: creem disabled
    expect(p.subscription).toMatchObject({
      available: false,
      provider: 'creem',
    });
    expect(String(p.subscription.reason)).toContain('not enabled');
    expect(p.subscription.price_monthly_cents).toBeUndefined();
  });

  it('buildPricing creem arm derives the monthly price from config, never hardcodes it (B2.6)', () => {
    const p = buildPricing('dev', { enabled: true, priceCents: 4950 });
    expect(p.subscription).toMatchObject({
      available: true,
      provider: 'creem',
      currency: 'EUR',
      price_monthly_cents: 4950,
      price_monthly: '49.50',
      checkout_endpoint: 'POST /v1/creem/checkout',
    });
    // honesty contract: the displayed price is ALWAYS the configured cents / 100
    expect(p.subscription.price_monthly).toBe((4950 / 100).toFixed(2));
    expect(String(p.subscription.mechanics)).toContain('separately purchased prepaid credits');
  });

  it('redirects retired pricing pages even when Creem subscriptions are enabled', async () => {
    const app = await webApp('dev', { creem: { enabled: true, apiKey: 'creem_test_x', webhookSecret: 'whsec_x', productId: 'prod_x', priceCents: 4950 } });
    const en = await app.inject({ method: 'GET', url: '/pricing' });
    const es = await app.inject({ method: 'GET', url: '/es/pricing' });
    expect(en.statusCode).toBe(200);
    expect(es.statusCode).toBe(200);
    expect(en.body).toContain('pricing-page');
    await app.close();
  });
});

describe('P1 use-case and data pages (agent-first discovery)', () => {
  it('redirects the retired use-cases index to the early-access landing', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/use-cases' });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
    await app.close();
  });
  it('each use case teaches the mission, tools, cost and an honest labeled example', async () => {
    const app = await webApp();
    const cases: Array<[string, string]> = [
      ['tender-intelligence', 'GET /v1/search'],
      ['company-research', 'GET /v1/companies/:id'],
      ['buyer-intelligence', 'GET /v1/buyers/:id/history'],
      ['renewals-forecasting', 'GET /v1/renewals'],
    ];
    for (const [slug, endpoint] of cases) {
      const res = await app.inject({ method: 'GET', url: `/use-cases/${slug}` });
      expect(res.statusCode, `use-case ${slug} status`).toBe(200);
      for (const needle of [endpoint, 'labeled sample', 'Honesty note', 'provenance']) {
        expect(res.body, `${slug} en missing "${needle}"`).toContain(needle);
      }
    }
    for (const [slug, endpoint] of cases) {
      const res = await app.inject({ method: 'GET', url: `/es/use-cases/${slug}` });
      expect(res.statusCode, `use-case ${slug} es status`).toBe(200);
      for (const needle of [endpoint, 'muestra etiquetada', 'Nota de honestidad', 'provenance']) {
        expect(res.body, `${slug} missing "${needle}"`).toContain(needle);
      }
    }
    const missing = await app.inject({ method: 'GET', url: '/use-cases/nope' });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('redirects retired data overview pages and keeps data detail pages', async () => {
    const app = await webApp();
    const en = await app.inject({ method: 'GET', url: '/data' });
    const es = await app.inject({ method: 'GET', url: '/es/data' });
    expect(en.statusCode).toBe(302);
    expect(en.headers.location).toBe('/');
    expect(es.statusCode).toBe(302);
    expect(es.headers.location).toBe('/es');
    const spain = await app.inject({ method: 'GET', url: '/data/spain' });
    expect(spain.statusCode).toBe(200);
    expect(spain.body).toContain('PLACSP');
    await app.close();
  });
  it('homepage and llms.txt link the new discovery surfaces', async () => {
    const app = await webApp();
    const home = await app.inject({ method: 'GET', url: '/' });
    expect(home.body).not.toContain('href="/radar"');
    expect(home.body).toContain('/docs');
    const esHome = await app.inject({ method: 'GET', url: '/es' });
    expect(esHome.body).not.toContain('href="/es/radar"');
    expect(esHome.body).toContain('/docs');
    const llms = await app.inject({ method: 'GET', url: '/llms.txt' });
    expect(llms.body).toContain('/use-cases/renewals-forecasting');
    expect(llms.body).toContain('/data/eu');
    await app.close();
  });
});
