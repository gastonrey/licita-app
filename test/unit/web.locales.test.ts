// SDD slice S1 — i18n infrastructure + es/en locale dictionaries (Part 1).
// Hard contracts (spec R2 + design architecture decision b):
//  - es<->en key-set parity, placeholder parity: a missing/extra key or a
//    mismatched {placeholder} fails the suite (no silent English leak).
//  - t() hard-fails on missing keys and on missing variables.
//  - href() keeps English human pages unprefixed, prefixes Spanish human pages
//    with /es, and keeps dev surfaces (/docs, /v1/*, /mcp, /llms.txt,
//    /openapi.json, ...) bare on both locales.
//  - en dict keeps byte-fidelity of the current English copy for the protected
//    text needles (spec N1 matrix).
import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../src/api/server.js';
import { registerWeb } from '../../src/web/pages.js';
import { LOCALES, href, localeFromPath, otherLocale, t } from '../../src/web/i18n.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';
import type { Db } from '../../src/db/client.js';

/** Recursively list leaf keys as dot paths ("home.heroTitle", "faq.items.x.a"). */
function flattenKeys(obj: unknown, prefix = ''): string[] {
  if (typeof obj === 'string') return [prefix];
  if (Array.isArray(obj)) return obj.flatMap((v, i) => flattenKeys(v, `${prefix}.${i}`));
  if (obj !== null && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([k, v]) => flattenKeys(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

function valueAt(obj: unknown, key: string): string | undefined {
  const v = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], obj);
  return typeof v === 'string' ? v : undefined;
}

/** Sorted {placeholder} token list for a string. */
function tokens(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('web.locales — dictionary parity es <-> en', () => {
  it('es and en expose identical key sets (hard parity, no silent leak)', () => {
    const enKeys = flattenKeys(LOCALES.en);
    const esKeys = flattenKeys(LOCALES.es);
    expect(enKeys).toEqual(esKeys);
    // Prove this is a real dictionary: parity over an empty pair is not a GREEN.
    expect(enKeys.length).toBeGreaterThan(100);
  });

  it('placeholder token sets match between locales for every key', () => {
    const esKeys = flattenKeys(LOCALES.es);
    expect(esKeys.length).toBeGreaterThan(100);
    for (const key of esKeys) {
      const en = valueAt(LOCALES.en, key);
      const es = valueAt(LOCALES.es, key);
      expect(en, `en missing value for ${key}`).toBeDefined();
      expect(es, `es missing value for ${key}`).toBeDefined();
      expect(tokens(en as string), `placeholder mismatch on ${key}`).toEqual(tokens(es as string));
    }
  });

  it('en dict keeps byte-fidelity of the protected text needles (spec N1)', () => {
    expect(t('en', 'nav.home')).toBe('Home');
    expect(t('en', 'nav.requestDemo')).toBe('Start free');
    expect(t('en', 'home.heroTitle')).toBe('Prepare for re\u2011tender before the notice is published');
    expect(t('en', 'home.builtOn')).toBe('Built on primary sources');
    expect(t('en', 'home.trustStrip.dates.label')).toBe('Not reported when unknown');
    expect(t('en', 'usecases.title')).toBe('Use cases');
    expect(t('en', 'data.overview.h1')).toBe('Data');
    expect(t('en', 'data.spain.h1')).toBe('Data — Spain (PLACSP)');
    expect(t('en', 'data.eu.h1')).toBe('Data — EU (TED)');
    expect(t('en', 'notFound.title')).toBe('Not found');
    expect(t('en', 'pricing.title')).toBe('Pricing');
    expect(t('en', 'footer.provenance')).toContain(
      'Provenance: every data row exposes <code>meta.provenance</code>',
    );
    // Retention copy: exactly 180 days, never "for 30 days".
    expect(t('en', 'home.ctaDemo.privacyLine')).toContain('180 days');
    expect(t('en', 'home.faq.items.demoRetention.answer')).toContain('<strong>180 days</strong>');
    expect(t('en', 'trust.privacy.body', { email: 'eutendersai@gmail.com' })).toContain('180 days');
    // Creem needle set lives in the dictionary (monthly card + FAQ answers).
    expect(t('en', 'home.pricing.cards.monthly.desc')).toContain('paid period');
    expect(t('en', 'home.faq.items.accountSubscription.answerCreem')).toContain('kind=creem');
    expect(t('en', 'home.pricing.introCreem')).toContain('no signup');
    expect(t('en', 'home.pricing.intro')).toContain('no subscriptions, no signup');
  });

  it('en dict writes unprefixed hrefs for human links and bare hrefs for dev surfaces', () => {
    expect(t('en', 'home.coverage.body', { coverage: 'Live coverage.' })).toContain('href="/data"');
    expect(t('en', 'home.coverage.dataLinks')).toContain('href="/data/spain"');
    expect(t('en', 'data.overview.bullets.1')).toContain('href="/data/eu"');
    expect(t('es', 'home.coverage.body', { coverage: 'Cobertura en vivo.' })).toContain('href="/es/data"');
    expect(t('es', 'data.overview.bullets.1')).toContain('href="/es/data/eu"');
    expect(t('en', 'data.spain.overviewLink')).toBe('data overview');
    // Dev surfaces stay bare even on the en dict.
    expect(t('en', 'home.pricing.note')).toContain('href="/v1/pricing"');
    expect(t('en', 'home.developers.body')).toContain('href="/llms.txt"');
    expect(t('en', 'usecases.freeBody')).toContain('href="/v1/demo"');
    expect(t('en', 'pricing.intro', { paymentsMode: 'x402', researchPrice: '0.50' })).toContain(
      'href="/v1/pricing"',
    );
  });
});

describe('web.locales — resolver t()', () => {
  it('substitutes {creemPrice}, {researchPrice}, {mcpEndpoint}, {email}, {year}', () => {
    expect(t('en', 'home.pricing.cards.monthly.amountN', { creemPrice: '49.50' })).toBe('€49.50');
    expect(t('en', 'home.pricing.cards.research.amountN', { researchPrice: '0.50' })).toBe('$0.50');
    expect(t('en', 'home.connect.body', { mcpEndpoint: 'https://licita.example/mcp' })).toContain(
      'https://licita.example/mcp',
    );
    expect(t('en', 'footer.copyright', { year: 2026 })).toBe('© 2026 EU Tenders AI');
    expect(t('en', 'trust.privacy.body', { email: 'eutendersai@gmail.com' })).toContain(
      'mailto:eutendersai@gmail.com',
    );
  });

  it('HARD-fails on a missing key for both locales (R2 — no silent English leak)', () => {
    expect(() => t('en', 'nav.doesNotExist')).toThrow();
    expect(() => t('es', 'home.nope')).toThrow();
    expect(() => t('en', 'nav')).toThrow(); // non-leaf key
  });

  it('HARD-fails on a missing variable and stays byte-exact when provided', () => {
    expect(() => t('en', 'home.connect.body')).toThrow();
    expect(() => t('es', 'home.pricing.cards.monthly.amountN')).toThrow();
    expect(t('es', 'home.connect.body', { mcpEndpoint: 'https://licita.example/mcp' })).toContain(
      'https://licita.example/mcp',
    );
  });
});

describe('web.locales — resolver href()', () => {
  it('en keeps human pages unprefixed', () => {
    expect(href('en', '/pricing')).toBe('/pricing');
    expect(href('en', '/use-cases/tender-intelligence')).toBe('/use-cases/tender-intelligence');
    expect(href('en', '/data/spain')).toBe('/data/spain');
    expect(href('en', '/methodology')).toBe('/methodology');
    expect(href('en', '/#demo')).toBe('/#demo');
  });

  it('dev surfaces stay bare on en (/docs, /v1, /mcp, discovery files)', () => {
    for (const p of [
      '/docs',
      '/v1/pricing',
      '/v1/demo',
      '/mcp',
      '/llms.txt',
      '/llms-full.txt',
      '/openapi.json',
      '/styles.css',
      '/sitemap.xml',
      '/robots.txt',
      '/.well-known/mcp/server-card.json',
    ]) {
      expect(href('en', p), `dev surface ${p} must stay bare`).toBe(p);
    }
  });

  it('es prefixes human pages with /es and keeps dev surfaces bare', () => {
    expect(href('es', '/pricing')).toBe('/es/pricing');
    expect(href('es', '/')).toBe('/es');
    expect(href('es', '/docs')).toBe('/docs');
    expect(href('es', '/#demo')).toBe('/es#demo');
  });

  it('is idempotent for already-prefixed /es paths', () => {
    expect(href('es', '/es/pricing')).toBe('/es/pricing');
    expect(href('es', '/es')).toBe('/es');
  });
});

describe('web.locales — localeFromPath / otherLocale', () => {
  it('maps /es and /es/* to es and everything else to en', () => {
    expect(localeFromPath('/es')).toBe('es');
    expect(localeFromPath('/es/pricing')).toBe('es');
    expect(localeFromPath('/es/nope')).toBe('es');
    expect(localeFromPath('/')).toBe('en');
    expect(localeFromPath('/pricing')).toBe('en');
    expect(localeFromPath('/v1/nope')).toBe('en');
  });

  it('otherLocale flips both directions', () => {
    expect(otherLocale('en')).toBe('es');
    expect(otherLocale('es')).toBe('en');
  });
});

// --- Part 2 — route-level integration (spec R1/R3/R4/R5, run through the real
// buildServer + registerWeb wiring so the 301 family, the 404 split and the
// head SEO contract are proven as served).
describe('web.locales — route-level integration (Part 2)', () => {
  async function webServer(): Promise<{ app: FastifyInstance; db: Db }> {
    const db = await makeTestDb();
    const config = makeTestConfig({ paymentsMode: 'dev' });
    const app = await buildServer(config, db);
    registerWeb(app, config);
    return { app, db };
  }

  it('R1 301 family: legacy /en paths and /es/ redirect to the current locale equivalents, query preserved', async () => {
    const { app, db } = await webServer();
    const cases: Array<[string, string]> = [
      ['/en', '/'],
      ['/en/', '/'],
      ['/en/pricing', '/pricing'],
      ['/en/use-cases/tender-intelligence', '/use-cases/tender-intelligence'],
      ['/en/data/spain?x=1', '/data/spain?x=1'],
      ['/es/', '/es'],
    ];
    for (const [from, to] of cases) {
      const res = await app.inject({ method: 'GET', url: from });
      expect(res.statusCode, `${from} status`).toBe(301);
      expect(res.headers.location, `${from} location`).toBe(to);
    }
    await app.close();
    await db.end();
  });

  it('R4/M2 404 split: locale HTML at web paths, JSON not_found envelope on machine paths', async () => {
    const { app, db } = await webServer();
    const en = await app.inject({ method: 'GET', url: '/nope' });
    expect(en.statusCode).toBe(404);
    expect(en.headers['content-type']).toMatch(/^text\/html/);
    expect(en.body).toContain('<html lang="en">');
    expect(en.body).toContain('Not found');
    expect(en.body).toContain('<meta name="robots" content="noindex">');

    const es = await app.inject({ method: 'GET', url: '/es/nope' });
    expect(es.statusCode).toBe(404);
    expect(es.headers['content-type']).toMatch(/^text\/html/);
    expect(es.body).toContain('<html lang="es">');
    expect(es.body).toContain('No encontrado');
    expect(es.body).toContain('<meta name="robots" content="noindex">');

    const legacy = await app.inject({ method: 'GET', url: '/en/nope' });
    expect(legacy.statusCode).toBe(301);
    expect(legacy.headers.location).toBe('/nope');

    for (const url of [
      '/v1/nope',
      '/mcp/nope',
      '/openapi.json/nope',
      '/llms.txt/nope',
      '/robots.txt/nope',
      '/styles.css/nope',
      '/sitemap.xml/nope',
      '/health/nope',
      '/.well-known/nope',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, `${url} status`).toBe(404);
      expect(res.headers['content-type'], `${url} content-type`).toMatch(/^application\/json/);
      expect(res.json().error.code, `${url} code`).toBe('not_found');
    }
    await app.close();
    await db.end();
  });

  it('R3 SEO matrix on /pricing + /es/pricing: canonical, hreflang pair, x-default→/, og:locale + alternate, JSON-LD inLanguage', async () => {
    const { app, db } = await webServer();
    const en = await app.inject({ method: 'GET', url: '/pricing' });
    expect(en.statusCode).toBe(200);
    expect(en.body).toContain('<html lang="en">');
    expect(en.body).toContain('<link rel="canonical" href="/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="en" href="/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="es" href="/es/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="x-default" href="/">');
    expect(en.body).toContain('<meta property="og:locale" content="en_US">');
    expect(en.body).toContain('<meta property="og:locale:alternate" content="es_ES">');
    expect(en.body).toContain('"inLanguage": "en"');

    const es = await app.inject({ method: 'GET', url: '/es/pricing' });
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('<html lang="es">');
    expect(es.body).toContain('<link rel="canonical" href="/es/pricing">');
    expect(es.body).toContain('<link rel="alternate" hreflang="en" href="/pricing">');
    expect(es.body).toContain('<link rel="alternate" hreflang="es" href="/es/pricing">');
    expect(es.body).toContain('<link rel="alternate" hreflang="x-default" href="/">');
    expect(es.body).toContain('<meta property="og:locale" content="es_ES">');
    expect(es.body).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(es.body).toContain('"inLanguage": "es"');
    await app.close();
    await db.end();
  });

  it('R5 switcher reciprocity: path-preserving reciprocal hrefs on both locales', async () => {
    const { app, db } = await webServer();
    const enPricing = await app.inject({ method: 'GET', url: '/pricing' });
    expect(enPricing.body).toContain(
      '<a class="lang-switch" lang="es" hreflang="es" href="/es/pricing">Español</a>',
    );
    const esPricing = await app.inject({ method: 'GET', url: '/es/pricing' });
    expect(esPricing.body).toContain(
      '<a class="lang-switch" lang="en" hreflang="en" href="/pricing">English</a>',
    );
    const homeEn = await app.inject({ method: 'GET', url: '/' });
    expect(homeEn.body).toContain('<a class="lang-switch" lang="es" hreflang="es" href="/es">Español</a>');
    const homeEs = await app.inject({ method: 'GET', url: '/es' });
    expect(homeEs.body).toContain('<a class="lang-switch" lang="en" hreflang="en" href="/">English</a>');
    await app.close();
    await db.end();
  });

  it('R1 no Accept-Language redirect: / serves English with Accept-Language: es, 200, no Location', async () => {
    const { app, db } = await webServer();
    const res = await app.inject({
      method: 'GET',
      url: '/',
      headers: { 'accept-language': 'es-ES,es;q=0.9' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers.location).toBeUndefined();
    expect(res.body).toContain('<html lang="en">');
    await app.close();
    await db.end();
  });

  it('HOME_SCRIPT stays a frozen single constant, byte-identical on / and /es', async () => {
    const { app, db } = await webServer();
    const grabScript = (body: string) => {
      const start = body.indexOf('<script>const sample=');
      expect(start, 'HOME_SCRIPT start').toBeGreaterThanOrEqual(0);
      const end = body.indexOf('</script>', start);
      return body.slice(start, end);
    };
    const esScript = grabScript((await app.inject({ method: 'GET', url: '/' })).body);
    const enScript = grabScript((await app.inject({ method: 'GET', url: '/es' })).body);
    expect(esScript).toContain("fetch('/v1/demo/request?source=homepage");
    expect(enScript).toBe(esScript);
    await app.close();
    await db.end();
  });
});