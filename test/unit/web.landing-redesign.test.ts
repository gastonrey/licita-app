// TDD contract for the Relicita marketing re-launch landing page redesign.
// Covers: full-bleed hero budget (no overlays/inset cards), expressive typography,
// CSS custom properties, bilingual section architecture, developer REST/MCP gateway,
// intentional motion with reduced-motion fallback, and accessibility semantics.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

async function get(url: string) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

describe('landing page redesign — structure, design system, and a11y contracts', () => {
  it('loads expressive typography (no Inter/Roboto/Arial defaults) and defines CSS design tokens', async () => {
    const home = await get('/');
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Bricolage+Grotesque');
    expect(home.body).toContain('Plus+Jakarta+Sans');
    // Mono may stay as a system stack fallback for CWV; display face must still load.
    expect(home.body).toMatch(/display=optional/);
    expect(home.body).not.toMatch(/display=swap/);

    const cssRes = await get('/styles.css');
    expect(cssRes.statusCode).toBe(200);
    const css = cssRes.body;
    expect(css).toContain('--font-display:');
    expect(css).toContain('Bricolage Grotesque');
    expect(css).toContain('Plus Jakarta Sans');
    expect(css).toContain('JetBrains Mono');
    expect(css).toContain('--accent-cobalt:');
    expect(css).toContain('--surface-obsidian:');
    expect(css).toContain('--surface-canvas:');
    expect(css).not.toMatch(/--font-(display|heading|body):[^;]*(Inter|Roboto|Arial)/i);
  });

  it('enforces full-bleed hero budget: brand, one headline, one support sentence, one CTA group, one SVG visual, zero overlays', async () => {
    for (const url of ['/', '/en']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;

      expect(doc.body.classList.contains('page-home'), `${url} page-home class`).toBe(true);
      const hero = doc.querySelector('section.landing-hero');
      expect(hero, `${url} full-bleed hero`).not.toBeNull();

      // Brand-first signal, exactly one h1, one subtitle, one CTA group, one dominant SVG visual.
      expect(hero!.querySelector('.hero-brand')?.textContent).toContain('Relicita');
      expect(hero!.querySelectorAll('h1').length).toBe(1);
      expect(hero!.querySelectorAll('.hero-subtitle').length).toBe(1);
      expect(hero!.querySelectorAll('.hero-ctas').length).toBe(1);
      expect(hero!.querySelectorAll('.hero-ctas a').length).toBe(2);
      expect(hero!.querySelector('.hero-visual svg'), `${url} hero dominant SVG visual`).not.toBeNull();

      // Strict negative assertions: no overlay pills/badges/stickers or caption clutter inside hero.
      expect(hero!.querySelector('.hero-eyebrow'), `${url} no hero-eyebrow pill`).toBeNull();
      expect(hero!.querySelector('.hero-caption'), `${url} no extra hero-caption`).toBeNull();
      expect(hero!.querySelector('.badge, .chip, .tag'), `${url} no overlay badges/chips in hero`).toBeNull();
      dom.window.close();
    }
  });

  it('presents one job per section in both locales: renewal horizon, 3-step workflow, obsidian evidence band, sources + API/MCP gateway, signup, plans, FAQ', async () => {
    const cases = [
      {
        url: '/',
        workflowHeading: 'De señal a oferta en tres pasos',
        apiHeading: 'API REST y servidor MCP para tu equipo o tus agentes',
        steps: ['01', '02', '03'],
      },
      {
        url: '/en',
        workflowHeading: 'From signal to bid in three steps',
        apiHeading: 'REST API and MCP server for your team or agents',
        steps: ['01', '02', '03'],
      },
    ] as const;

    for (const c of cases) {
      const res = await get(c.url);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;

      expect(doc.querySelector('#renovaciones'), `${c.url} renewal section`).not.toBeNull();
      expect(doc.querySelector('.band-workflow'), `${c.url} workflow band`).not.toBeNull();
      expect(doc.body.textContent).toContain(c.workflowHeading);
      const stepNums = [...doc.querySelectorAll('.workflow-step .step-num')].map((el) => el.textContent?.trim());
      expect(stepNums).toEqual(c.steps);

      expect(doc.querySelector('.band-evidence #demo-sample'), `${c.url} obsidian evidence band`).not.toBeNull();
      expect(doc.querySelector('.source-ledger'), `${c.url} hairline source ledger (no chip clutter)`).not.toBeNull();
      expect(doc.querySelector('.band-api'), `${c.url} API/MCP gateway band`).not.toBeNull();
      expect(doc.body.textContent).toContain(c.apiHeading);
      expect(doc.querySelector('.band-api a[href="/docs"]')).not.toBeNull();
      // Human discovery links point at HTML surfaces; POST /mcp stays documented in copy.
      expect(doc.querySelector('.band-api a[href="/mcp"]')).toBeNull();
      expect(doc.body.textContent).toContain('POST /mcp');
      expect(doc.querySelector('.band-api a[href="/llms.txt"]')).not.toBeNull();
      expect(doc.querySelector('.band-api a[href="/openapi.json"]')).not.toBeNull();
      expect(doc.querySelector('#alta'), `${c.url} signup band`).not.toBeNull();
      expect(doc.querySelector('#planes'), `${c.url} plans band`).not.toBeNull();
      expect(doc.querySelector('.faq-list'), `${c.url} faq band`).not.toBeNull();

      dom.window.close();
    }
  });

  it('includes at least 3 intentional CSS motions, reduced-motion guard, focus-visible, and mobile responsive rules', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toContain('@keyframes heroRise');
    expect(css).toContain('@keyframes horizonScan');
    expect(css).toContain('@keyframes signalPulse');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('@media (max-width: 768px)');
    expect(css).toContain('.landing-hero');
  });

  it('keeps secondary pages free of page-home full-bleed overrides', async () => {
    for (const url of ['/pricing', '/radar', '/developers', '/docs']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).not.toContain('<body class="page-home">');
    }
  });

  it('prevents mobile table horizontal overflow, serves /favicon.ico cleanly, styles form tones, and closes mobile nav on Escape', async () => {
    const fav = await get('/favicon.ico');
    expect(fav.statusCode).toBe(204);

    const home = await get('/');
    expect(home.body).toContain('rel="icon"');
    expect(home.body).toContain("e.key==='Escape'");
    expect(home.body).toContain("aria-invalid");
    expect(home.body).toContain("m.dataset.tone='error'");

    const css = (await get('/styles.css')).body;
    expect(css).toContain('clip-path: inset(50%)');
    expect(css).toContain('.cta-message[data-tone="ok"]');
    expect(css).toContain('.cta-message[data-tone="error"]');
  });
});
