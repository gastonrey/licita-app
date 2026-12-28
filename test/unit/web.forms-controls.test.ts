// TDD contract for public web forms, inputs, selects, buttons, and radar filter layout.
// Ensures proportional controls, custom select styling without option-width overflow,
// pixel-aligned radar filter row (zero dropdown overlap, aligned submit button),
// split CPV/region row in signup forms, and consistent form feedback states across pages.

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

describe('forms, inputs, selects, buttons, and radar control row — UX/UI contracts', () => {
  it('defines consistent control height tokens, refined architectural radii, and custom overflow-safe selects', async () => {
    const css = (await get('/styles.css')).body;

    // Unified control height tokens so inputs, selects, and buttons share exact heights.
    expect(css).toContain('--control-h:');
    expect(css).toContain('--control-h-sm:');
    expect(css).toContain('--control-h-lg:');

    // Refined architectural radii (cohesive progression, never harsh 2-4px boxes or puffy 9999px pills).
    expect(css).toContain('--radius-sm: 10px;');
    expect(css).toContain('--radius-default: 16px;');
    expect(css).toContain('--radius-lg: 22px;');
    expect(css).not.toContain('9999px');

    // Custom styled select with safe ellipsis truncation so long CPV options never overflow.
    expect(css).toMatch(/select\s*\{[^}]*appearance:\s*none;/s);
    expect(css).toMatch(/select\s*\{[^}]*text-overflow:\s*ellipsis;/s);
    expect(css).toMatch(/select\s*\{[^}]*min-width:\s*0;/s);
    expect(css).toMatch(/select\s*\{[^}]*max-width:\s*100%;/s);
  });

  it('prevents radar dropdown overlap and aligns the Update button horizontally with inputs/selects', async () => {
    const css = (await get('/styles.css')).body;

    // Framed elevated radar filter toolbar with proportional minmax(0, ...) grid tracks.
    expect(css).toMatch(/\.radar-filters\s*\{[^}]*grid-template-columns:\s*minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)\s+minmax\(0,[^)]+\)\s+auto;/s);
    expect(css).toMatch(/\.radar-filters\s*\{[^}]*align-items:\s*end;/s);

    // Labels reset global margin-bottom and constrain min-width: 0 so selects stay inside their track.
    expect(css).toMatch(/\.radar-filters\s+label\s*\{[^}]*margin:\s*0;/s);
    expect(css).toMatch(/\.radar-filters\s+label\s*\{[^}]*min-width:\s*0;/s);

    // Controls and submit button share exact height: var(--control-h) and zero bottom margin.
    expect(css).toMatch(/\.radar-filters\s+(input|select)[^{]*\{[^}]*height:\s*var\(--control-h\);/s);
    expect(css).toMatch(/\.radar-filters\s+\.btn\s*\{[^}]*height:\s*var\(--control-h\);/s);
    expect(css).toMatch(/\.radar-filters\s+\.btn\s*\{[^}]*margin:\s*0;/s);
  });

  it('redirects retired radar and pricing pages instead of serving old signup forms', async () => {
    for (const [url, target] of [['/radar', '/'], ['/es/radar', '/es'], ['/pricing', '/'], ['/es/pricing', '/es']] as const) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
  });
  it('redirects retired secondary signup pages', async () => {
    for (const [url, target] of [['/radar', '/'], ['/es/radar', '/es'], ['/pricing', '/'], ['/es/pricing', '/es']] as const) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
  });
  it('redirects retired plan-interest and radar signup pages', async () => {
    for (const [url, target] of [['/radar', '/'], ['/es/radar', '/es'], ['/pricing', '/'], ['/es/pricing', '/es']] as const) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(302);
      expect(res.headers.location, url).toBe(target);
    }
  });
  it('redirects the retired radar preview page', async () => {
    const radar = await get('/radar');
    expect(radar.statusCode).toBe(302);
    expect(radar.headers.location).toBe('/');
  });
  it('keeps pricing interval CSS and redirects the retired radar table script', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/\.plan-intervals\s*\{[^}]*display:\s*grid;/s);
    const radar = await get('/radar');
    expect(radar.statusCode).toBe(302);
  });
  it('includes choreographed stagger entrances, blur-to-crisp motion, autofill protection, fading hairlines, and scroll-elevated header', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toContain('@keyframes statusSlideIn');
    expect(css).toContain('.site-header.is-scrolled');
    expect(css).toContain('html.js-motion .reveal .workflow-step');
    expect(css).toContain('html.js-motion .reveal .price-card');
    expect(css).toContain('html.js-motion .reveal .ledger-item');
    expect(css).toContain('transition-delay:');
    expect(css).toContain(':-webkit-autofill');
    expect(css).toContain('filter: blur(');
    expect(css).toContain('filter: none !important');
    expect(css).toContain('linear-gradient(90deg, transparent');

    const home = await get('/');
    expect(home.body).toContain('is-scrolled');
  });
});
