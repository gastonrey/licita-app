// Paid plan prices are net of VAT. Creem, as merchant of record, applies the
// buyer's VAT rate or EU B2B reverse charge with a valid VAT ID.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { buildPricing } from '../../src/api/routes/pricing.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

const VAT_NOTE =
  'Subscription prices exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout.';

async function html(url: string) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

describe('VAT is excluded from paid plan prices', () => {
  it('adds vat_note on /v1/pricing without changing price_monthly_cents', () => {
    const off = buildPricing('dev');
    expect(off.subscription.vat_note).toBe(VAT_NOTE);
    expect(off.subscription.price_monthly_cents).toBeUndefined();

    const on = buildPricing('dev', { enabled: true, priceCents: 4950 });
    expect(on.subscription.vat_note).toBe(VAT_NOTE);
    expect(on.subscription.price_monthly_cents).toBe(4950);
    expect(on.subscription.price_monthly).toBe('49.50');
  });

  it('redirects retired Spanish pricing and developers pages', async () => {
    const home = await html('/es');
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('early-access-landing');
    for (const [url, target] of [['/es/pricing', '/es'], ['/es/developers', '/es']] as const) {
      const res = await html(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
    const termsEs = await html('/es/terms');
    expect(termsEs.body).toMatch(/inversión del sujeto pasivo/i);
  });
  it('redirects retired English pricing and developers pages and keeps VAT copy on docs', async () => {
    const home = await html('/');
    expect(home.statusCode).toBe(200);
    for (const [url, target] of [['/pricing', '/'], ['/developers', '/']] as const) {
      const res = await html(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
    const docs = await html('/docs');
    expect(docs.statusCode).toBe(200);
    expect(docs.body).toMatch(/reverse charge/i);
    const terms = await html('/terms');
    expect(terms.body).toMatch(/reverse charge/i);
  });
  it('redirects retired pricing pages when Creem checkout is enabled and keeps docs VAT copy', async () => {
    const app = Fastify({ logger: false });
    registerWeb(
      app,
      makeTestConfig({
        creem: { enabled: true, apiKey: 'creem_test_x', webhookSecret: 'whsec_x', productId: 'prod_x', priceCents: 4950 },
      }),
    );
    const es = await app.inject({ method: 'GET', url: '/es/pricing' });
    const en = await app.inject({ method: 'GET', url: '/pricing' });
    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(es.statusCode).toBe(302);
    expect(en.statusCode).toBe(302);
    expect(docs.statusCode).toBe(200);
    expect(docs.body).toMatch(/VAT|IVA/);
    await app.close();
  });
  it('redirects retired pricing instead of publishing paid Offer JSON-LD', async () => {
    const res = await html('/pricing');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
  });
});
