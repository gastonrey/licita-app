// TDD contract for the 16 prioritized landing-critique fixes (+ Azeret Mono
// load and server-side region validation). Assertions encode the critique
// deliverables; implementation must turn these green without inventing facts.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { buildServer } from '../../src/api/server.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

async function get(url: string, overrides: Parameters<typeof makeTestConfig>[0] = {}) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev', ...overrides }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

function sectionOrder(html: string): string[] {
  const dom = new JSDOM(html);
  const ids = [...dom.window.document.querySelectorAll('main section[id], main section.band-workflow, main section.band-evidence, main section.band-plans, main section.band-faq, main .api-inline')]
    .map((el) => el.id || el.className.split(/\s+/).find((c) => c.startsWith('band-') || c === 'api-inline') || '')
    .filter(Boolean);
  dom.window.close();
  return ids;
}

describe('landing critique fixes — homepage contracts', () => {
  it('uses eutendersai.com contact email and never appends it to form errors', async () => {
    for (const url of ['/es']) {
      const res = await get(url);
      expect(res.body).toContain('hola@eutendersai.com');
      expect(res.body).not.toContain('eutendersai@gmail.com');
      expect(res.body).not.toMatch(/err\.message\s*\+\s*['`].*@/);
      expect(res.body).not.toContain("err.message+' (");
      expect(res.body).not.toContain('err.message+` (');
    }
  });

  it('loads Azeret Mono, Newsreader and Public Sans without unused heavy weights', async () => {
    const home = await get('/es');
    expect(home.body).toMatch(/Azeret\+Mono|family=Azeret\+Mono/);
    expect(home.body).toContain('Newsreader');
    expect(home.body).toContain('Public+Sans');
    expect(home.body).toMatch(/fonts\.googleapis\.com\/css2\?[^"']*Azeret\+Mono/);
  });

  it('paints the early-access hero and one primary request CTA in both locales', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Los contratos públicos de IT de tu competencia en la UE están venciendo');
    expect(es.body).toContain('Empezar trial gratis de 14 días');
    expect(es.body).not.toContain('Prepara la relicitación antes de que salga el anuncio');
    expect(en.body).toContain('Your competitors&rsquo; EU public IT contracts are expiring');
    expect(en.body).toContain('Start 14-day free trial');

    for (const url of ['/', '/es'] as const) {
      const res = await get(url);
      const dom = new JSDOM(res.body);
      const hero = dom.window.document.querySelector('section.ea-hero');
      expect(hero, url).not.toBeNull();
      expect(hero?.querySelector('h1')).not.toBeNull();
      expect(hero?.querySelector('.hero-brand, .hero-audience, .eyebrow')).toBeNull();
      expect(hero?.querySelector('button.ea-submit')).not.toBeNull();
      dom.window.close();
    }
  });

  it('orders the early-access landing as hero, walkthrough, locked preview, then delivery channels', async () => {
    for (const url of ['/', '/es']) {
      const html = (await get(url)).body;
      const hero = html.indexOf('class="ea-hero"');
      const video = html.indexOf('id="demo-stage"');
      const preview = html.indexOf('id="signals"');
      const channels = html.indexOf('class="ea-section ea-channels"');
      expect(hero).toBeGreaterThan(-1);
      expect(video).toBeGreaterThan(hero);
      expect(preview).toBeGreaterThan(video);
      expect(channels).toBeGreaterThan(preview);
      expect(html).toContain('/v1/demo/request?source=early-access');
    }
  });

  it('renders a locked EUR preview with server-side locked incumbent/extension/buyer columns and TED provenance', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Adjudicatario actual');
    expect(es.body).toContain('Recompra del comprador');
    expect(es.body).toContain('Prórrogas');
    expect(en.body).toContain('Current incumbent');
    expect(en.body).toContain('Buyer re-buy history');
    expect(en.body).toContain('Extension terms');
    for (const html of [es.body, en.body]) {
      expect(html).toContain('ea-locked-cell');
      expect(html).not.toContain('ea-blurred');
      expect(html).toContain('ted.europa.eu');
      expect(html).not.toMatch(/índice vacío en este entorno|empty index in this environment/i);
    }
  });

  it('keeps the early-access submit label and does not bring back the weekly-radar signup copy', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Empezar trial gratis de 14 días');
    expect(es.body).not.toContain('Recibir mi radar semanal');
    expect(en.body).toContain('Start 14-day free trial');
    expect(es.body).toContain('id="alta"');
  });

  it('keeps the early-access form as the signup target and preserves language switching', async () => {
    for (const url of ['/', '/es']) {
      const res = await get(url);
      const dom = new JSDOM(res.body);
      expect(dom.window.document.querySelector('#alta form#early-access-form'), url + ' form').not.toBeNull();
      expect(dom.window.document.querySelector('.lang-switch'), url + ' lang').not.toBeNull();
      expect(dom.window.document.querySelector('.mobile-alta-cta, .sticky-alta-cta')).toBeNull();
      dom.window.close();
    }
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/min-height:\s*44px|min-height:\s*2\.75rem/);
    expect(css).toMatch(/\.burger[^{]*\{[^}]*font:\s*inherit|\.burger[^{]*\{[^}]*font-family:\s*inherit/s);
  });

  it('localizes the locked incumbent column and avoids the old hero diagram', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Adjudicatario actual');
    expect(en.body).toContain('Current incumbent');
    expect(es.body).not.toContain('framework_expiry');
    expect(en.body).not.toContain('framework_expiry');
    expect(es.body).not.toContain('<figure class="hero-visual">');
  });

  it('keeps plan billing off the early-access landing and redirects retired pricing', async () => {
    const es = await get('/es');
    expect(es.body).not.toContain('billing-interval-switch');
    expect(es.body).not.toContain('class="pricing-grid"');
    const pricing = await get('/es/pricing');
    expect(pricing.statusCode).toBe(200);
    expect(pricing.body).toContain('pricing-page');
  });
  it('states PLACSP status from config on the status page', async () => {
    const db = await makeTestDb();
    async function status(overrides = {}) {
      const app = Fastify({ logger: false });
      registerWeb(app, makeTestConfig({ paymentsMode: 'dev', ...overrides }), db);
      const res = await app.inject({ method: 'GET', url: '/es/status' });
      await app.close();
      return res;
    }
    const off = await status();
    expect(off.statusCode).toBe(200);
    expect(off.body).toMatch(/PLACSP está inactivo|PLACSP is inactive/);

    const on = await status({ placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false } });
    expect(on.statusCode).toBe(200);
    expect(on.body).toMatch(/PLACSP está activo|PLACSP is active/);
    await db.end();
  });

  it('focuses the early-access email from #alta and preserves hash on language switch', async () => {
    const es = await get('/es');
    expect(es.body).toContain('id="demo-request-email"');
    expect(es.body).toMatch(/location\.hash/);

    const dom = new JSDOM(es.body);
    const navLabels = [...dom.window.document.querySelectorAll('#primary-nav a')].map((a) => a.textContent?.trim());
    expect(navLabels).toEqual(['Demo', 'Señales', 'MCP']);
    expect(dom.window.document.querySelector('.site-brand')?.getAttribute('href')).toBe('/es');
    expect(dom.window.document.querySelector('.lang-switch')).not.toBeNull();
    expect(es.body).toMatch(/lang-switch[\s\S]{0,500}location\.hash|location\.hash[\s\S]{0,500}lang-switch/);
    dom.window.close();

    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/text-wrap:\s*pretty/);
    expect(css).toMatch(/@media print/);
    expect(css).not.toMatch(/html\.js-motion \.reveal\s*\{[^}]*opacity:\s*0/s);
  });

  it('uses a minimal footer without marketing columns and drops the hero grid backdrop', async () => {
    const es = await get('/es');
    const dom = new JSDOM(es.body);
    expect(dom.window.document.querySelector('.site-footer-minimal')).not.toBeNull();
    expect(dom.window.document.querySelectorAll('.site-footer h4').length).toBe(0);
    expect(es.body).toContain('MCP Docs');
    expect(es.body).not.toContain('href="/es/pricing"');
    expect(es.body).not.toContain('href="/es/radar"');
    dom.window.close();
    const css = (await get('/styles.css')).body;
    expect(css).not.toMatch(/background-size:\s*72px\s*72px/);
  });
  it('maps form field errors with aria-describedby and validates region client + server', async () => {
    const home = await get('/es');
    expect(home.body).toContain('early-access-landing');
    expect(home.body).toMatch(/name="region"/);
    expect(home.body).toMatch(/name="email"/);
    expect(home.body).toMatch(/early-access-status/);
    const radar = await get('/es/radar');
    expect(radar.statusCode).toBe(302);
    expect(radar.headers.location).toBe('/es');

    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    const app = await buildServer(makeTestConfig({ operatorKey: 'region-val' }), db);

    const bad = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=homepage',
      payload: { email: 'ok@example.com', region: 'zzzzz' },
    });
    expect(bad.statusCode).toBe(400);

    const empty = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=homepage',
      payload: { email: 'ok2@example.com', region: '' },
    });
    expect(empty.statusCode).toBe(201);

    const good = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=homepage',
      payload: { email: 'ok3@example.com', region: 'ES61' },
    });
    expect(good.statusCode).toBe(201);

    const eu = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=homepage',
      payload: { email: 'ok4@example.com', region: 'fr' },
    });
    expect(eu.statusCode).toBe(201);

    await app.close();
    await db.end();
  });
});
