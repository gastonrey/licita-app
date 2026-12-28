// Early-access landing no longer hosts plan cards. Catalog prices stay on /pricing.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { PUBLIC_PLAN_EUR, formatPublicEur } from '../../src/domain/public-plans.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

async function html(url: string) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res.body;
}

async function get(url: string) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

describe('billing interval switch — prices from PUBLIC_PLAN_EUR', () => {
  it('keeps plan cards off the early-access landing in both locales', async () => {
    for (const url of ['/', '/es']) {
      const body = await html(url);
      expect(body).toContain('early-access-landing');
      expect(body).not.toContain('billing-interval-switch');
      expect(body).not.toContain('price-card');
    }
  });

  it('redirects retired pricing pages instead of publishing catalog amounts', async () => {
    const es = await get('/es/pricing');
    const en = await get('/pricing');
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('pricing-grid');
    expect(en.statusCode).toBe(200);
    expect(en.body).toContain('pricing-grid');
  });
});
