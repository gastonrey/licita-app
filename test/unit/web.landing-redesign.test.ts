// TDD contract for the EU Tenders AI marketing re-launch landing page redesign.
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
    const home = await get('/es');
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Newsreader');
    expect(home.body).toContain('Public+Sans');
    // Mono may stay as a system stack fallback for CWV; display face must still load.
    expect(home.body).toMatch(/display=optional/);
    expect(home.body).not.toMatch(/display=swap/);

    const cssRes = await get('/styles.css');
    expect(cssRes.statusCode).toBe(200);
    const css = cssRes.body;
    expect(css).toContain('--font-display:');
    expect(css).toContain('Newsreader');
    expect(css).toContain('Public Sans');
    expect(css).toContain('Azeret Mono');
    expect(css).toContain('--accent-cobalt:');
    expect(css).toContain('--surface-obsidian:');
    expect(css).toContain('--surface-canvas:');
    expect(css).not.toMatch(/--font-(display|heading|body):[^;]*(Inter|Roboto|Arial)/i);
  });

  it('keeps the early-access hero to one headline, one support sentence, and one primary form', async () => {
    for (const url of ['/', '/es']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;

      expect(doc.body.classList.contains('early-access-landing'), url + ' early-access class').toBe(true);
      const hero = doc.querySelector('section.ea-hero');
      expect(hero, url + ' early-access hero').not.toBeNull();
      expect(hero!.querySelectorAll('h1').length).toBe(1);
      expect(hero!.querySelector('.hero-brand, .hero-audience, .eyebrow'), url + ' no kicker above h1').toBeNull();
      expect(hero!.querySelectorAll('.ea-subtitle').length).toBe(1);
      expect(hero!.querySelector('#ea-video'), url + ' video stage').not.toBeNull();
      expect(hero!.querySelector('form.ea-form button.ea-submit'), url + ' overlay form').not.toBeNull();
      expect(hero!.querySelector('.badge, .chip, .tag'), url + ' no overlay badges/chips in hero').toBeNull();
      dom.window.close();
    }
  });

  it('presents the early-access sections in both locales: form, walkthrough, locked preview, channels', async () => {
    for (const url of ['/', '/es']) {
      const res = await get(url);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;
      expect(doc.querySelector('#alta form#early-access-form'), url + ' signup').not.toBeNull();
      expect(doc.querySelector('#demo-stage video'), url + ' walkthrough').not.toBeNull();
      expect(doc.querySelector('#signals table.ea-table'), url + ' preview').not.toBeNull();
      expect(doc.querySelector('#mcp'), url + ' mcp').not.toBeNull();
      expect(doc.querySelector('.ea-channels'), url + ' channels').not.toBeNull();
      expect(doc.querySelector('.band-workflow')).toBeNull();
      expect(doc.querySelector('#planes')).toBeNull();
      dom.window.close();
    }
    const es = await get('/es');
    expect(es.body).toContain('Ver con audio · 0:46');
    expect(es.body).toContain('Adjudicatario actual');
    const en = await get('/');
    expect(en.body).toContain('Watch with sound · 0:46');
    expect(en.body).toContain('Current incumbent');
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

  it('redirects retired secondary marketing pages and keeps dark docs', async () => {
    for (const [url, target] of [['/pricing', '/'], ['/radar', '/'], ['/developers', '/']] as const) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
    const docs = await get('/docs');
    expect(docs.statusCode).toBe(200);
    expect(docs.body).toContain('docs-page');
    expect(docs.body).not.toContain('<body class="page-home">');
  });
  it('prevents mobile table horizontal overflow, serves /favicon.ico cleanly, styles form tones, and closes mobile nav on Escape', async () => {
    const fav = await get('/favicon.ico');
    expect(fav.statusCode).toBe(204);

    const home = await get('/es');
    expect(home.body).toContain('rel="icon"');
    expect(home.body).toContain("e.key==='Escape'");
    expect(home.body).toContain('early-access-status');
    const radar = await get('/es/radar');
    expect(radar.statusCode).toBe(302);
    expect(radar.headers.location).toBe('/es');

    const css = (await get('/styles.css')).body;
    expect(css).toContain('clip-path: inset(50%)');
    expect(css).toContain('.cta-message[data-tone="ok"]');
    expect(css).toContain('.cta-message[data-tone="error"]');
  });
});
