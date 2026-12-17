// TDD contract for the 16 prioritized landing-critique fixes (+ JetBrains Mono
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
    for (const url of ['/', '/es']) {
      const res = await get(url);
      expect(res.body).toContain('hola@eutendersai.com');
      expect(res.body).not.toContain('eutendersai@gmail.com');
      expect(res.body).not.toMatch(/err\.message\s*\+\s*['`].*@/);
      expect(res.body).not.toContain("err.message+' (");
      expect(res.body).not.toContain('err.message+` (');
    }
  });

  it('loads JetBrains Mono and drops unused Plus Jakarta Sans 700 from the font request when unused', async () => {
    const home = await get('/');
    expect(home.body).toMatch(/JetBrains\+Mono|family=JetBrains\+Mono/);
    expect(home.body).toContain('Bricolage+Grotesque');
    expect(home.body).toContain('Plus+Jakarta+Sans');
    // Weight 700 was preloaded unused; prefer 400/500/600 only unless a real 700 use remains.
    expect(home.body).toMatch(/fonts\.googleapis\.com\/css2\?[^"']*JetBrains\+Mono/);
  });

  it('paints honest hero copy, audience eyebrow, and caption under CTAs', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Prepara la relicitación antes de que salga el anuncio');
    expect(es.body).not.toContain('ya sabes cuál va a ser');
    expect(en.body).toContain('Prepare for re-tender before the notice is published');
    expect(en.body).not.toContain('you already know which one it will be');

    for (const [url, eyebrow, caption] of [
      ['/es', 'Pymes europeas de software, IT y ciberseguridad', 'Sin tarjeta'],
      ['/', 'European software, IT and cyber SMEs', 'No card'],
    ] as const) {
      const res = await get(url);
      const dom = new JSDOM(res.body);
      const hero = dom.window.document.querySelector('section.landing-hero');
      expect(hero?.textContent).toContain(eyebrow);
      expect(hero?.querySelector('.hero-caption')?.textContent).toMatch(new RegExp(caption, 'i'));
      expect(hero?.querySelector('h1')).not.toBeNull();
      dom.window.close();
    }
  });

  it('orders sections as proof → workflow → evidence → plans → signup → FAQ with API as a one-liner', async () => {
    for (const url of ['/', '/es']) {
      const res = await get(url);
      const html = res.body;
      const renov = html.indexOf('id="renovaciones"');
      const workflow = html.indexOf('band-workflow');
      const evidence = html.indexOf('band-evidence');
      const plans = html.indexOf('id="planes"');
      const alta = html.indexOf('id="alta"');
      const faq = html.indexOf('band-faq');
      expect(renov).toBeGreaterThan(-1);
      expect(workflow).toBeGreaterThan(renov);
      expect(evidence).toBeGreaterThan(workflow);
      expect(plans).toBeGreaterThan(evidence);
      expect(alta).toBeGreaterThan(plans);
      expect(faq).toBeGreaterThan(alta);

      expect(html).toMatch(/api-inline|Integras con agentes|Integrate with agents/i);
      expect(html).not.toMatch(/<section[^>]*class="[^"]*band-api/);
      expect(html).not.toContain('GET /v1/demo ·');
    }
  });

  it('renders a dignified renewal empty state with historical TED provenance and no SSR No-consta row', async () => {
    const es = await get('/es');
    expect(es.body).toMatch(/618052-2024|TED:NOTICE:618052-2024/);
    expect(es.body).toContain('ted.europa.eu');
    expect(es.body).toMatch(/históric|ejemplo etiquetado|labeled historical|historical example/i);
    expect(es.body).toMatch(/Última ingesta|Last ingestion/i);
    expect(es.body).toMatch(/Recibe el radar|Get the radar/i);

    const dom = new JSDOM(es.body);
    const ssr = dom.window.document.querySelector('#renewal-table .ssr-evidence, #renewal-table .citation-sample');
    expect(ssr?.querySelector('tbody tr')?.textContent ?? '').not.toMatch(/No consta.*No consta.*No consta/);
    // Live-dot must be state-aware (neutral when empty), not always pulsing green.
    expect(es.body).toMatch(/live-dot[^\n]*data-state|live-dot--neutral|data-live=/);
    dom.window.close();
  });

  it('renames plans heading and signup submit; strips CRM lead clause from primary signup body', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Planes');
    expect(es.body).toContain('Recibir mi radar semanal');
    const esAlta = es.body.slice(es.body.indexOf('id="alta"'), es.body.indexOf('band-faq'));
    expect(esAlta).not.toMatch(/cuando un lead pasa a contactado/);
    expect(en.body).toMatch(/Plans|Pricing plans/);
    expect(en.body).toContain('Get my weekly radar');
    const enAlta = en.body.slice(en.body.indexOf('id="alta"'), en.body.indexOf('band-faq'));
    expect(enAlta).not.toMatch(/once a lead advances/);
  });

  it('exposes mobile alta CTA in the nav menu and a post-hero sticky CTA', async () => {
    for (const url of ['/', '/es']) {
      const res = await get(url);
      const dom = new JSDOM(res.body);
      const nav = dom.window.document.querySelector('#primary-nav');
      expect(nav?.querySelector('a[href*="#alta"]'), `${url} nav alta`).not.toBeNull();
      expect(dom.window.document.querySelector('.mobile-alta-cta, .sticky-alta-cta'), `${url} sticky alta`).not.toBeNull();
      dom.window.close();
    }
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/min-height:\s*44px|min-height:\s*2\.75rem/);
    expect(css).toMatch(/\.burger[^{]*\{[^}]*font:\s*inherit|\.burger[^{]*\{[^}]*font-family:\s*inherit/s);
  });

  it('translates hero diagram labels and avoids raw framework_expiry token in SVG', async () => {
    const es = await get('/es');
    const en = await get('/');
    expect(es.body).toContain('Fin de acuerdo marco');
    const esHero = es.body.match(/<figure class="hero-visual">[\s\S]*?<\/figure>/)?.[0] ?? '';
    expect(esHero).not.toContain('framework_expiry');
    expect(en.body).toContain('Framework end');
    const enHero = en.body.match(/<figure class="hero-visual">[\s\S]*?<\/figure>/)?.[0] ?? '';
    expect(enHero).not.toContain('framework_expiry');
  });

  it('uses a single billing interval switcher, one CTA per plan card, and a single VAT note without naming Creem on the homepage', async () => {
    const es = await get('/');
    const dom = new JSDOM(es.body);
    const grid = dom.window.document.querySelector('.pricing-grid');
    expect(dom.window.document.querySelectorAll('.billing-interval-switch, .plan-interval-switch').length).toBe(1);
    expect(grid?.querySelectorAll('.plan-intervals').length ?? 0).toBe(0);
    for (const card of grid?.querySelectorAll('.price-card') ?? []) {
      expect(card.querySelectorAll('a.btn').length).toBe(1);
    }
    const plansBand = es.body.slice(es.body.indexOf('band-plans'), es.body.indexOf('id="alta"'));
    expect(plansBand.match(/pricing-note/g)?.length ?? 0).toBe(1);
    expect(plansBand).toMatch(/Precios sin IVA|Prices exclude VAT/i);
    expect(plansBand).not.toMatch(/Creem/);
    expect(es.body).not.toMatch(/id="alta"[\s\S]{0,2000}Creem/);
    dom.window.close();

    const css = (await get('/styles.css')).body;
    expect(css).not.toMatch(/\.price-card\.featured\s*\{[^}]*inset 0 3px/s);
  });

  it('states PLACSP status from config (próximamente vs activo)', async () => {
    const off = await get('/');
    expect(off.body).toMatch(/Próximamente|Coming soon/);
    expect(off.body).not.toContain('cuando esté activado');
    expect(off.body).not.toContain('when enabled');

    const on = await get('/', { placsp: { enabled: true, maxPages: 5, delayMs: 500, schedule: false } });
    expect(on.body).toMatch(/Activo|Active/);
  });

  it('distills renewal intro, uses Trazabilidad heading, focuses #alta email, and preserves hash on language switch', async () => {
    const es = await get('/');
    expect(es.body).toMatch(/Trazabilidad|Provenance/);
    expect(es.body).toMatch(/Cómo lo calculamos|How we calculate/i);
    expect(es.body).toContain('tabindex="-1"');
    expect(es.body).toMatch(/#alta[\s\S]{0,400}focus\(|location\.hash[\s\S]{0,200}alta|demo-request-email[\s\S]{0,300}focus\(/);

    const dom = new JSDOM(es.body);
    const homeLink = [...dom.window.document.querySelectorAll('#primary-nav a')].find((a) =>
      /inicio|home/i.test(a.textContent ?? ''),
    );
    expect(homeLink?.getAttribute('aria-current')).toBe('page');
    expect(dom.window.document.querySelector('.lang-switch')).not.toBeNull();
    // Script must preserve location.hash when switching language.
    expect(es.body).toMatch(/lang-switch[\s\S]{0,500}location\.hash|location\.hash[\s\S]{0,500}lang-switch/);
    dom.window.close();

    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/\.band-lead[^{]*\{[^}]*max-width:\s*65ch/s);
    expect(css).toMatch(/text-wrap:\s*pretty/);
    expect(css).toMatch(/@media print/);
    // Reveal must not park sections at opacity 0 for full-page captures.
    expect(css).not.toMatch(/html\.js-motion \.reveal\s*\{[^}]*opacity:\s*0/s);
  });

  it('footer contact headings are h3 (not h4) and hero grid backdrop is gone', async () => {
    const es = await get('/');
    const dom = new JSDOM(es.body);
    expect(dom.window.document.querySelectorAll('.site-footer h4').length).toBe(0);
    expect(dom.window.document.querySelectorAll('.site-footer h3').length).toBeGreaterThanOrEqual(3);
    dom.window.close();
    const css = (await get('/styles.css')).body;
    expect(css).not.toMatch(/background-size:\s*72px\s*72px/);
  });

  it('maps form field errors with aria-describedby and validates region client + server', async () => {
    const home = await get('/');
    expect(home.body).toMatch(/aria-describedby/);
    expect(home.body).toMatch(/demo-request-region|name="region"/);
    expect(home.body).toMatch(/pattern=|region-error|data-region-error|CCAA|comunidad/i);
    expect(home.body).toMatch(/rate-limit-error|Demasiadas|Too many requests/i);
    expect(home.body).toMatch(/network-error|No hay conexión|No connection/i);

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

    await app.close();
    await db.end();
  });
});
