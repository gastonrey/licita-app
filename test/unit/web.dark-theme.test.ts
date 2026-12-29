// Public pages share the dark editorial theme. Billing toggles and secondary
// buttons must not render with a white background.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

const PUBLIC_PATHS = [
  '/',
  '/es',
  '/pricing',
  '/es/pricing',
  '/docs',
  '/terms',
  '/es/terms',
  '/privacy',
  '/es/privacy',
  '/status',
  '/es/status',
  '/about',
  '/es/about',
  '/methodology',
  '/es/methodology',
  '/security',
  '/es/security',
  '/use-cases/tender-intelligence',
  '/es/use-cases/tender-intelligence',
  '/glossary',
  '/es/glossary',
  '/guides/prioritize-public-it-renewals',
  '/es/guides/prioritize-public-it-renewals',
  '/data/spain',
  '/es/data/spain',
  '/data/eu',
  '/es/data/eu',
];

async function withWeb<T>(fn: (get: (url: string) => Promise<{ statusCode: number; body: string }>) => Promise<T>): Promise<T> {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig());
  try {
    return await fn(async (url) => {
      const res = await app.inject({ method: 'GET', url });
      return { statusCode: res.statusCode, body: res.body };
    });
  } finally {
    await app.close();
  }
}

async function get(url: string) {
  return withWeb((fetch) => fetch(url));
}

describe('public dark editorial theme', () => {
  it('puts every public HTML page on the dark landing theme', async () => {
    await withWeb(async (fetch) => {
      for (const path of PUBLIC_PATHS) {
        const res = await fetch(path);
        expect(res.statusCode, path).toBe(200);
        const dom = new JSDOM(res.body);
        expect(dom.window.document.body.classList.contains('early-access-landing'), path).toBe(true);
        expect(res.body, path).toContain('color-scheme: dark');
        expect(res.body, path).not.toMatch(/<body class="page-home">/);
        dom.window.close();
      }
    });
  });

  it('keeps pricing billing toggles off white backgrounds', async () => {
    const css = (await get('/styles.css')).body;
    const toggleRule = css.match(/body\.pricing-page \.plan-intervals a, body\.pricing-page main \.plan-intervals a \{[^}]+\}/);
    expect(toggleRule?.[0] ?? '').toMatch(/background:\s*#10203C/);
    expect(toggleRule?.[0] ?? '').not.toMatch(/background:\s*(?:#fff(?:fff)?|white|#FFFFFF)\b/i);

    for (const path of ['/pricing', '/es/pricing']) {
      const html = (await get(path)).body;
      expect(html).toContain('pricing-page');
      expect(html).toContain('plan-intervals');
      const dom = new JSDOM(html);
      const toggles = [...dom.window.document.querySelectorAll('.plan-intervals a')];
      expect(toggles.length, path).toBeGreaterThanOrEqual(4);
      dom.window.close();
    }
  });

  it('does not leave secondary or consent buttons on a white surface', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/body\.early-access-landing \.btn-secondary\s*\{[^}]*background:\s*#10203C/);
    expect(css).toMatch(/body\.early-access-landing \.consent-banner\s*\{[^}]*background:\s*#10203C/);
    expect(css).toMatch(/body\.early-access-landing\s*\{[^}]*background:\s*#081224/);
  });

  it('keeps status, docs, and pricing tables and tags on dark surfaces', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/body\.docs-page \.data-table[^{]*\{[^}]*background:\s*#0C1A30/);
    expect(css).toMatch(/body\.docs-page (?:thead th|\.data-table th)[^{]*\{[^}]*background:\s*#10203C/);
    expect(css).toMatch(/body\.docs-page \.tag\s*\{[^}]*background:\s*#10203C/);

    const status = (await get('/status')).body;
    expect(status).toContain('docs-page');
    const docs = (await get('/docs')).body;
    expect(docs).toContain('<table');
    const pricing = (await get('/pricing')).body;
    expect(pricing).toContain('class="tag"');
    expect(pricing).toContain('<table');
  });
});
