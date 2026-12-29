// fiat-revenue-rails Slice A — domain-readiness (spec DR3 sitemap.xml,
// DR4 canonical/OG/meta head; byte-safe §5 needles). All assertions run
// through the real registerWeb routes so head output and sitemap are proven
// as served.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

const BASE = 'https://licita.example';

async function webApp(baseUrl = BASE) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev', baseUrl }));
  await app.ready();
  return app;
}

describe('GET /sitemap.xml (DR3)', () => {
  it('returns 200 application/xml urlset with absolute baseUrl-derived page URLs', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/sitemap.xml' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/xml/);
    // DISCLOSED change (spec R3): the urlset tag additionally declares the
    // xhtml namespace for the per-locale hreflang alternates emitted below.
    expect(res.body).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">');
    expect(res.body).toContain('</urlset>');
    for (const path of [
      '/', '/pricing', '/docs', '/use-cases/tender-intelligence',
      '/data/spain', '/data/eu', '/methodology', '/security', '/privacy', '/terms', '/status',
    ]) {
      expect(res.body, `loc for ${path}`).toContain(`<loc>${BASE}${path}</loc>`);
    }
    // Hub routes that 302 to the home page are not sitemap candidates.
    for (const path of ['/use-cases', '/data', '/radar', '/developers']) {
      expect(res.body, `redirecting hub ${path} must not be in the sitemap`).not.toContain(
        `<loc>${BASE}${path}</loc>`,
      );
    }
    // Machine channels are not indexable pages — never listed.
    expect(res.body).not.toContain(`<loc>${BASE}/mcp</loc>`);
    expect(res.body).not.toContain('/llms.txt');
    expect(res.body).not.toContain('/openapi.json');
    await app.close();
  });

  it('falls back to root-relative locs with no hardcoded host when BASE_URL is unset', async () => {
    const app = await webApp('');
    const res = await app.inject({ method: 'GET', url: '/sitemap.xml' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<loc>/pricing</loc>');
    // Every loc is root-relative. (The <urlset> xmlns namespace URI is the
    // required sitemaps.org schema identifier, not a deployment host — it
    // legitimately contains "http://".)
    expect(res.body).not.toMatch(/<loc>[^<]*https?:\/\//);
    expect(res.body).not.toMatch(/duckdns|eutenders|licita\.app/);
    await app.close();
  });
});

describe('page() head: canonical + OG + meta description (DR4)', () => {
  it('renders per-path canonical, og:url, og:title/og:type and description on the homepage', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`<link rel="canonical" href="${BASE}/">`);
    expect(res.body).toContain(`<meta property="og:url" content="${BASE}/">`);
    expect(res.body).toContain('<meta property="og:type" content="website">');
    expect(res.body).toContain('<meta property="og:site_name" content="EU Tenders AI">');
    expect(res.body).toContain('<meta property="og:title" content="');
    expect(res.body).toContain('<meta name="description" content="');
    await app.close();
  });

  it('renders per-path canonical/og:url for docs, pricing and data pages', async () => {
    const app = await webApp();
    for (const path of ['/data']) {
      const redirected = await app.inject({ method: 'GET', url: path });
      expect(redirected.statusCode, path).toBe(302);
      expect(redirected.headers.location, path).toBe('/');
    }
    for (const path of ['/docs', '/pricing']) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.body, `${path} canonical`).toContain(`<link rel="canonical" href="${BASE}${path}">`);
      expect(res.body, `${path} og:url`).toContain(`<meta property="og:url" content="${BASE}${path}">`);
    }
    await app.close();
  });

  it('keeps the existing head lines byte-identical (charset/viewport/theme-color + stylesheet order)', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/' });
    const head = res.body.slice(0, res.body.indexOf('</head>'));
    expect(head).toContain('<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="theme-color" content="#0F172A">');
    // §5 needle: stylesheet link present and BEFORE any canonical/og additions and the title.
    expect(head).toContain('<link rel="stylesheet" href="/styles.css?v=');
    expect(head.indexOf('<link rel="stylesheet" href="/styles.css?v=')).toBeLessThan(head.indexOf('<link rel="canonical"'));
    expect(head.indexOf('<link rel="stylesheet" href="/styles.css?v=')).toBeLessThan(head.indexOf('<title>'));
    await app.close();
  });

  it('emits root-relative canonical/og:url without a hardcoded host when BASE_URL is unset', async () => {
    const app = await webApp('');
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.body).toContain('<link rel="canonical" href="/docs">');
    expect(res.body).toContain('<meta property="og:url" content="/docs">');
    // No hardcoded deployment host. (The public contact email
    // eutendersai@gmail.com is an address, not a host — hence eutenders\.)
    expect(res.body).not.toMatch(/duckdns|licita\.app|eutenders\./);
    await app.close();
  });
});

describe('per-locale SEO head (R3)', () => {
  it('homepage pair: per-locale canonical, hreflang es/en + x-default→/, og:locale pair, JSON-LD inLanguage', async () => {
    const app = await webApp();
    const en = await app.inject({ method: 'GET', url: '/' });
    expect(en.statusCode).toBe(200);
    expect(en.body).toContain(`<link rel="canonical" href="${BASE}/">`);
    expect(en.body).toContain(`<link rel="alternate" hreflang="en" href="${BASE}/">`);
    expect(en.body).toContain(`<link rel="alternate" hreflang="es" href="${BASE}/es">`);
    expect(en.body).toContain(`<link rel="alternate" hreflang="x-default" href="${BASE}/">`);
    expect(en.body).toContain('<meta property="og:locale" content="en_US">');
    expect(en.body).toContain('<meta property="og:locale:alternate" content="es_ES">');
    expect(en.body).toContain('"inLanguage": "en"');

    const es = await app.inject({ method: 'GET', url: '/es' });
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain(`<link rel="canonical" href="${BASE}/es">`);
    expect(es.body).toContain(`<link rel="alternate" hreflang="en" href="${BASE}/">`);
    expect(es.body).toContain(`<link rel="alternate" hreflang="es" href="${BASE}/es">`);
    expect(es.body).toContain(`<link rel="alternate" hreflang="x-default" href="${BASE}/">`);
    expect(es.body).toContain('<meta property="og:locale" content="es_ES">');
    expect(es.body).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(es.body).toContain('"inLanguage": "es"');
    await app.close();
  });

  it('/docs stays single-locale: canonical + lone og:locale, no hreflang/x-default/og:locale:alternate, switcher suppressed', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/docs' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`<link rel="canonical" href="${BASE}/docs">`);
    expect(res.body).toContain('<meta property="og:locale" content="en_US">');
    expect(res.body).not.toContain('hreflang="x-default"');
    expect(res.body).not.toContain('<link rel="alternate" hreflang="');
    expect(res.body).not.toContain('<meta property="og:locale:alternate"');
    expect(res.body).not.toContain('class="lang-switch"');
    await app.close();
  });
});

describe('sitemap.xml per-locale alternates (R3)', () => {
  it('emits xhtml:link alternates (es | en | x-default) per human pair, Spanish /es locs, single-locale /docs entry', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/sitemap.xml' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    // Per-pair alternates on a human route.
    expect(res.body).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${BASE}/pricing" />`);
    expect(res.body).toContain(`<xhtml:link rel="alternate" hreflang="es" href="${BASE}/es/pricing" />`);
    expect(res.body).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${BASE}/" />`);
    // Home pair: the es alternate is /es, never /es/.
    expect(res.body).toContain(`<xhtml:link rel="alternate" hreflang="es" href="${BASE}/es" />`);
    expect(res.body).toContain(`<loc>${BASE}/es</loc>`);
    expect(res.body).not.toContain(`${BASE}/en`);
    // /docs is single-locale: a loc (+ lastmod) entry with NO hreflang alternates before the close.
    expect(res.body).toMatch(
      new RegExp(`<url><loc>${BASE}/docs</loc>\\s*<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>\\s*</url>`),
    );
    expect(res.body).toMatch(
      new RegExp(
        `<url><loc>${BASE}/docs</loc>\\s*<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>\\s*</url>\\s*</urlset>`,
      ),
    );
    expect(res.body).not.toMatch(
      new RegExp(`<url><loc>${BASE}/docs</loc>[\\s\\S]*?hreflang`),
    );
    // Every url carries lastmod (P1 freshness signal).
    const urls = [...res.body.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const entry of urls) {
      expect(entry).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    }
    await app.close();
  });

  it('uses root-relative alternate hrefs when BASE_URL is unset', async () => {
    const app = await webApp('');
    const res = await app.inject({ method: 'GET', url: '/sitemap.xml' });
    expect(res.body).toContain('<xhtml:link rel="alternate" hreflang="en" href="/pricing" />');
    expect(res.body).toContain('<xhtml:link rel="alternate" hreflang="es" href="/es/pricing" />');
    expect(res.body).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="/" />');
    // Alternate hrefs never carry a hardcoded host.
    expect(res.body).not.toMatch(/hreflang="[^"]*" href="[^"]*https?:\/\//);
    await app.close();
  });
});
