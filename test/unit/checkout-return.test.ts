// Creem sends the buyer back to the home page. The page must say what happens
// next, in the language of the purchase, instead of offering a free signup.

import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

const PRODUCTS = {
  plans: { radarMonthly: 'prod_radar_m', radarAnnual: '', proMonthly: '', proAnnual: '', teamMonthly: '' },
  creditPacks: { pack5: 'prod_c5', pack10: 'prod_c10', pack25: 'prod_c25' },
};

async function html(url: string): Promise<string> {
  const base = makeTestConfig();
  const app = Fastify();
  registerWeb(app, { ...base, creem: { ...base.creem, enabled: true, ...PRODUCTS } });
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  expect(res.statusCode).toBe(200);
  return res.body;
}

async function notice(url: string): Promise<Element | null> {
  return new JSDOM(await html(url)).window.document.querySelector('#checkout-return');
}

/** Submit a purchase form in the page and return the URL the buyer comes back to. */
async function successUrl(path: string, selector: string): Promise<unknown> {
  const requests: Array<Record<string, unknown>> = [];
  const dom = new JSDOM(await html(path), {
    url: `https://eutendersai.com${path}`,
    runScripts: 'dangerously',
    beforeParse(window) {
      Object.assign(window, {
        fetch: async (url: string, init?: { body?: string }) => {
          if (url === '/v1/creem/checkout' && init?.body) requests.push(JSON.parse(init.body));
          return { ok: false, status: 500, json: async () => ({}) };
        },
      });
    },
  });
  const form = dom.window.document.querySelector<HTMLFormElement>(selector)!;
  // Browsers expose fields as form.<name>; jsdom does not.
  for (const name of ['email', 'cpv', 'region', 'plan', 'interval', 'credits']) {
    const field = form.elements.namedItem(name);
    if (field) Object.defineProperty(form, name, { value: field });
  }
  (form.elements.namedItem('email') as HTMLInputElement).value = 'buyer@example.com';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  dom.window.close();
  return requests[0]!.successUrl;
}

describe('return from the Creem checkout', () => {
  it('tells a plan buyer what happens next, in both languages', async () => {
    const en = await notice('/?checkout=success&subscription_id=sub_1&product_id=p');
    expect(en?.getAttribute('role')).toBe('status');
    expect(en?.textContent).toContain('Thank you. We are activating your plan');
    expect(en?.textContent).toContain('weekly radar');
    expect(en?.querySelector('a[href="/radar"]')).not.toBeNull();
    expect(en?.querySelector('a[href="mailto:hola@eutendersai.com"]')).not.toBeNull();

    const es = await notice('/es?checkout=success&subscription_id=sub_1&product_id=p');
    expect(es?.textContent).toContain('Gracias. Estamos activando tu plan');
    expect(es?.querySelector('a[href="/es/radar"]')).not.toBeNull();
  });

  it('tells a credit buyer where the credits and the key are', async () => {
    const en = await notice('/?checkout=success&product_id=p');
    expect(en?.textContent).toContain('Thank you. We are adding your credits');
    expect(en?.textContent).toContain('GET /v1/billing');
    expect(en?.querySelector('a[href="/docs"]')).not.toBeNull();
    expect((await notice('/es?checkout=success&product_id=p'))?.textContent).toContain('Gracias. Estamos añadiendo tus créditos');
  });

  it('shows nothing on a normal visit and never echoes the query', async () => {
    expect(await notice('/')).toBeNull();
    expect(await notice('/es?checkout=cancelled')).toBeNull();
    expect(await html('/?checkout=success&subscription_id=<b>x</b>')).not.toContain('<b>x</b>');
  });

  it('brings the buyer back to the language of the purchase', async () => {
    const plan = 'form[data-checkout="1"]';
    const credits = 'form[data-credit-pack="1"]';
    expect(await successUrl('/es/pricing?plan=radar', plan)).toBe('https://eutendersai.com/es?checkout=success');
    expect(await successUrl('/pricing?plan=radar', plan)).toBe('https://eutendersai.com/?checkout=success');
    expect(await successUrl('/es/pricing', credits)).toBe('https://eutendersai.com/es?checkout=success');
    expect(await successUrl('/pricing', credits)).toBe('https://eutendersai.com/?checkout=success');
  });
});
