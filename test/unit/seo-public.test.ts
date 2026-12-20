// Public SEO contract: sitemap line in robots.txt, social cards, unique
// titles and descriptions, and schema that does not name the operator.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { loadConfig } from '../../src/config.js';
import { PUBLIC_PLAN_EUR } from '../../src/domain/public-plans.js';
import { registerWeb } from '../../src/web/pages.js';
import { t } from '../../src/web/i18n.js';
import { makeTestConfig } from './testconfig.js';

const BASE = 'https://licita.example';

const ES_PATHS = [
  '/',
  '/pricing',
  '/radar',
  '/developers',
  '/use-cases',
  '/use-cases/tender-intelligence',
  '/use-cases/company-research',
  '/use-cases/buyer-intelligence',
  '/use-cases/renewals-forecasting',
  '/data',
  '/data/spain',
  '/data/eu',
  '/glossary',
  '/guides/prioritize-public-it-renewals',
  '/methodology',
  '/security',
  '/privacy',
  '/terms',
  '/status',
];

function esPath(path: string): string {
  return path === '/' ? '/es' : `/es${path}`;
}

async function webApp(baseUrl = BASE) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev', baseUrl }));
  await app.ready();
  return app;
}

function headOf(html: string): string {
  return html.slice(0, html.indexOf('</head>'));
}

function titleOf(html: string): string {
  const match = html.match(/<title>([^<]*)<\/title>/);
  return match?.[1] ?? '';
}

function descriptionOf(html: string): string {
  const match = html.match(/<meta name="description" content="([^"]*)">/);
  return match?.[1] ?? '';
}

function jsonLd(html: string): { '@graph': Array<Record<string, unknown>> } {
  const match = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/);
  if (!match) throw new Error('missing JSON-LD');
  return JSON.parse(match[1]) as { '@graph': Array<Record<string, unknown>> };
}

describe('robots.txt Sitemap', () => {
  it('declares the sitemap on the deployment origin and disallows the operator dashboard', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/robots.txt' });
    expect(res.body).toContain('User-agent: *');
    expect(res.body).toContain('Disallow: /dashboard');
    expect(res.body).toContain('Allow: /');
    expect(res.body).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    await app.close();
  });

  it('falls back to a root-relative sitemap when BASE_URL is unset', async () => {
    const app = await webApp('');
    const res = await app.inject({ method: 'GET', url: '/robots.txt' });
    expect(res.body).toContain('Sitemap: /sitemap.xml');
    expect(res.body).toContain('Disallow: /dashboard');
    expect(res.body).not.toMatch(/eutendersai\.com/);
    await app.close();
  });
});

describe('P0 meta description length', () => {
  it('keeps home and ES pricing meta descriptions in the ~150–160 SERP range', async () => {
    const app = await webApp();
    const cases = [
      ['/', 150, 160],
      ['/es', 150, 160],
      ['/pricing', 150, 160],
    ] as const;
    for (const [path, min, max] of cases) {
      const description = descriptionOf((await app.inject({ method: 'GET', url: path })).body);
      expect(description.length, `${path} len=${description.length}`).toBeGreaterThanOrEqual(min);
      expect(description.length, `${path} len=${description.length}`).toBeLessThanOrEqual(max);
    }
    // EN pricing was already healthy; keep it unique and within a sane SERP budget.
    const enPricing = descriptionOf((await app.inject({ method: 'GET', url: '/pricing' })).body);
    expect(enPricing.length).toBeGreaterThan(40);
    expect(enPricing.length).toBeLessThanOrEqual(160);
    await app.close();
  });
});

describe('P0 homepage FAQPage breadth', () => {
  it('exposes 4–6 decision/honesty FAQs in visible markup and matching FAQPage schema', async () => {
    const app = await webApp();
    for (const path of ['/', '/es']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      const details = [...html.matchAll(/<details class="faq-item"/g)];
      expect(details.length, path).toBeGreaterThanOrEqual(4);
      expect(details.length, path).toBeLessThanOrEqual(6);

      const graph = jsonLd(html);
      const faq = graph['@graph'].find((node) => {
        const type = node['@type'];
        return type === 'FAQPage' || (Array.isArray(type) && type.includes('FAQPage'));
      });
      expect(faq, path).toBeDefined();
      const entities = faq?.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>;
      expect(entities.length, path).toBe(details.length);
      expect(entities.length, path).toBeGreaterThanOrEqual(4);
      expect(entities.length, path).toBeLessThanOrEqual(6);

      const blob = JSON.stringify(entities).toLowerCase();
      expect(blob, path).toMatch(/renewal|renovaci/);
      expect(blob, path).toMatch(/ted|placsp/);
      expect(blob, path).toMatch(/confidence|confianza|probabilit|probabilidad/);
      expect(blob, path).not.toMatch(/gaston|gmail|founder|telephone/i);
      // Retention may remain, but must not be the only FAQ.
      expect(entities.some((e) => /180/.test(e.acceptedAnswer.text) || /demo|email/i.test(e.name))).toBe(true);
    }
    await app.close();
  });
});

describe('P0 human MCP links', () => {
  it('points footer, developers CTA, and home discovery humans at HTML docs — not raw GET /mcp', async () => {
    const app = await webApp();
    for (const path of ['/', '/es', '/developers', '/es/developers']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      // Footer MCP label must not deep-link humans into the protocol endpoint.
      expect(html).not.toMatch(/<a href="\/mcp">/);
      expect(html).not.toMatch(/<a href="\/es\/mcp">/);
    }
    const home = (await app.inject({ method: 'GET', url: '/' })).body;
    expect(home).toMatch(/POST \/mcp/);
    expect(home).toContain('href="/developers"');
    expect(home).toContain('href="/docs"');

    const developers = (await app.inject({ method: 'GET', url: '/developers' })).body;
    expect(developers).toContain('href="/docs"');
    expect(developers).toContain('href="/developers"');

    const llms = (await app.inject({ method: 'GET', url: '/llms.txt' })).body;
    expect(llms).toContain('POST /mcp');
    await app.close();
  });
});

describe('P0 MCP server card transport', () => {
  it('aligns the live card transport label with streamable-HTTP / server.json', async () => {
    const app = await webApp();
    const card = (await app.inject({ method: 'GET', url: '/.well-known/mcp/server-card.json' })).json() as {
      transports: string[];
      url: string;
      name: string;
    };
    expect(card.name).toBe('licita');
    expect(card.url).toMatch(/\/mcp$/);
    expect(card.transports).toContain('streamable-http');
    expect(card.transports).not.toEqual(['sse']);

    const docs = (await app.inject({ method: 'GET', url: '/docs' })).body;
    expect(docs.toLowerCase()).toMatch(/streamable-http/);
    // Docs must not claim the card is an SSE-only surface when the registry says streamable-http.
    expect(docs).not.toMatch(/identity, SSE\b/);
    expect(docs).not.toMatch(/identity, SSE URL/);

    const server = JSON.parse(readFileSync('server.json', 'utf8')) as {
      remotes: Array<{ type: string; url: string }>;
    };
    expect(server.remotes[0]?.type).toBe('streamable-http');
    expect(server.remotes[0]?.url).toMatch(/\/mcp$/);
    await app.close();
  });
});

describe('Open Graph image', () => {
  it('serves a PNG at /og.png and keeps social card meta on public pages', async () => {
    const app = await webApp();
    const image = await app.inject({ method: 'GET', url: '/og.png' });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toMatch(/^image\/png/);
    expect(image.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    const home = await app.inject({ method: 'GET', url: '/' });
    const head = headOf(home.body);
    expect(head).toMatch(/property="og:image" content="[^"]+\/og(?:-home)?\.png"/);
    expect(head).toContain('<meta property="og:description" content="');
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(head).toContain('<meta name="twitter:title" content="');
    expect(head).toMatch(/name="twitter:image" content="[^"]+\/og(?:-home)?\.png"/);
    await app.close();
  });
});

describe('unique titles and descriptions', () => {
  it('gives every Spanish and English public page its own title and description', async () => {
    const app = await webApp();
    const esTitles = new Set<string>();
    const enTitles = new Set<string>();
    const esDescriptions = new Set<string>();
    const enDescriptions = new Set<string>();
    for (const path of ES_PATHS) {
      const en = await app.inject({ method: 'GET', url: path });
      const es = await app.inject({ method: 'GET', url: esPath(path) });
      const esTitle = titleOf(es.body);
      const enTitle = titleOf(en.body);
      const esDescription = descriptionOf(es.body);
      const enDescription = descriptionOf(en.body);
      expect(esTitle, esPath(path)).toMatch(/ — EU Tenders AI$/);
      expect(enTitle, path).toMatch(/ — EU Tenders AI$/);
      expect(esTitle.length, esPath(path)).toBeLessThanOrEqual(70);
      expect(enTitle.length, path).toBeLessThanOrEqual(70);
      expect(esDescription.length, esPath(path)).toBeGreaterThan(40);
      expect(enDescription.length, path).toBeGreaterThan(40);
      expect(esTitles.has(esTitle), esTitle).toBe(false);
      expect(enTitles.has(enTitle), enTitle).toBe(false);
      expect(esDescriptions.has(esDescription), esDescription).toBe(false);
      expect(enDescriptions.has(enDescription), enDescription).toBe(false);
      esTitles.add(esTitle);
      enTitles.add(enTitle);
      esDescriptions.add(esDescription);
      enDescriptions.add(enDescription);
      expect(es.body, path).not.toContain('Use case:');
    }
    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(titleOf(docs.body)).toBe('Tender API docs: prepaid credits, MCP and discovery — EU Tenders AI');
    expect(enTitles.has(titleOf(docs.body))).toBe(false);
    await app.close();
  });
});

describe('JSON-LD', () => {
  it('adds Organization without personal data, FAQPage on FAQ pages, and Offers on pricing', async () => {
    const app = await webApp();
    const home = jsonLd((await app.inject({ method: 'GET', url: '/' })).body);
    const types = (node: Record<string, unknown>) => (Array.isArray(node['@type']) ? node['@type'] : [node['@type']]);
    expect(home['@graph'].some((node) => types(node).includes('Organization'))).toBe(true);
    expect(home['@graph'].some((node) => types(node).includes('FAQPage'))).toBe(true);
    const org = home['@graph'].find((node) => types(node).includes('Organization'));
    // Public sameAs profiles may include the GitHub org path; block personal contact fields only.
    expect(JSON.stringify(org)).not.toMatch(/"email"|"founder"|"address"|"telephone"|"@type":\s*"Person"|gmail\.com/i);

    const developers = jsonLd((await app.inject({ method: 'GET', url: '/developers' })).body);
    expect(developers['@graph'].some((node) => types(node).includes('FAQPage'))).toBe(true);
    const pricing = jsonLd((await app.inject({ method: 'GET', url: '/pricing' })).body);
    const product = pricing['@graph'].find((node) => types(node).includes('Product'));
    expect(product).toBeDefined();
    const offers = product?.offers as Array<{ '@type': string; price: string; priceCurrency: string }>;
    expect(offers.map((offer) => offer.price)).toEqual(['0', '39', '99', '199']);
    expect(offers.every((offer) => offer['@type'] === 'Offer' && offer.priceCurrency === 'EUR')).toBe(true);
    expect(pricing['@graph'].some((node) => types(node).includes('FAQPage'))).toBe(false);

    const data = jsonLd((await app.inject({ method: 'GET', url: '/data' })).body);
    expect(data['@graph'].some((node) => types(node).includes('FAQPage'))).toBe(false);
    await app.close();
  });
});

describe('public price coherence', () => {
  it('shows 39 € on /pricing and hides the legacy cents variable, matching the catalog', async () => {
    const app = Fastify({ logger: false });
    registerWeb(
      app,
      makeTestConfig({
        creem: { enabled: true, apiKey: 'creem_test_x', webhookSecret: 'whsec_x', productId: 'prod_x', priceCents: 2900 },
      }),
    );
    const es = await app.inject({ method: 'GET', url: '/es/pricing' });
    const en = await app.inject({ method: 'GET', url: '/pricing' });
    expect(es.body).toContain('39 €');
    expect(es.body).toContain('39 €/mes');
    expect(en.body).toContain('€39');
    expect(en.body).toContain('€39/month');
    for (const body of [es.body, en.body]) {
      expect(body).not.toContain('CREEM_PRICE_CENTS');
      expect(body).not.toContain('€29.00');
      expect(body).not.toContain('29.00/mes');
    }
    expect(t('es', 'plans.radar.price')).toBe(`${PUBLIC_PLAN_EUR.radarMonthly} €`);
    expect(t('en', 'plans.radar.price')).toBe(`€${PUBLIC_PLAN_EUR.radarMonthly}`);
    await app.close();
  });

  it('defaults CREEM_PRICE_CENTS to the public Radar price', () => {
    const previous = process.env.CREEM_PRICE_CENTS;
    delete process.env.CREEM_PRICE_CENTS;
    try {
      expect(loadConfig().creem.priceCents).toBe(PUBLIC_PLAN_EUR.radarMonthly * 100);
    } finally {
      if (previous === undefined) delete process.env.CREEM_PRICE_CENTS;
      else process.env.CREEM_PRICE_CENTS = previous;
    }
  });
});

describe('public brand versus technical ids', () => {
  it('renames display titles to EU Tenders AI and keeps registry and package ids', () => {
    const server = JSON.parse(readFileSync('server.json', 'utf8')) as { name: string; title: string };
    const glama = JSON.parse(readFileSync('glama.json', 'utf8')) as { name: string; title: string };
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { name: string };
    expect(server.title).toBe('EU Tenders AI');
    expect(server.name).toBe('io.github.gastonrey/licita-app');
    expect(glama.title).toContain('EU Tenders AI');
    expect(glama.name).toBe('licita');
    expect(pkg.name).toBe('licita-agent');
    const readme = readFileSync('README.md', 'utf8');
    expect(readme).toContain('EU Tenders AI');
    expect(readme).not.toMatch(/\bLicita is listed\b/);
  });
});

describe('P1 BreadcrumbList + HowTo schema', () => {
  it('emits BreadcrumbList on nested human routes', async () => {
    const app = await webApp();
    const nested = [
      '/use-cases/renewals-forecasting',
      '/es/use-cases/tender-intelligence',
      '/data/spain',
      '/es/data/eu',
      '/methodology',
      '/es/security',
    ];
    for (const path of nested) {
      const graph = jsonLd((await app.inject({ method: 'GET', url: path })).body);
      const crumb = graph['@graph'].find((node) => node['@type'] === 'BreadcrumbList');
      expect(crumb, path).toBeDefined();
      const items = crumb?.itemListElement as Array<{
        '@type': string;
        position: number;
        name: string;
        item: string;
      }>;
      expect(items.length, path).toBeGreaterThanOrEqual(2);
      expect(items[0]?.position).toBe(1);
      expect(items.every((entry) => entry['@type'] === 'ListItem')).toBe(true);
      expect(items.every((entry) => typeof entry.name === 'string' && entry.name.length > 0)).toBe(true);
      expect(items.every((entry) => typeof entry.item === 'string' && entry.item.includes('http'))).toBe(true);
    }
    // Home stays shallow — BreadcrumbList optional, not required.
    const home = jsonLd((await app.inject({ method: 'GET', url: '/' })).body);
    expect(home['@graph'].some((node) => node['@type'] === 'BreadcrumbList')).toBe(false);
    await app.close();
  });

  it('emits HowTo for the home three-step workflow matching visible copy', async () => {
    const app = await webApp();
    for (const path of ['/', '/es']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      const graph = jsonLd(html);
      const howTo = graph['@graph'].find((node) => node['@type'] === 'HowTo');
      expect(howTo, path).toBeDefined();
      const steps = howTo?.step as Array<{ '@type': string; name: string; text: string; position: number }>;
      expect(steps.length, path).toBe(3);
      expect(steps.every((step) => step['@type'] === 'HowToStep')).toBe(true);
      for (const step of steps) {
        expect(html).toContain(step.name);
        expect(step.text.length).toBeGreaterThan(20);
        expect(step.text).not.toMatch(/<[^>]+>/);
      }
    }
    await app.close();
  });
});

describe('P1 Organization logo + sameAs', () => {
  it('serves a dedicated square logo distinct from /og.png and wires it into Organization', async () => {
    const app = await webApp();
    const logo = await app.inject({ method: 'GET', url: '/logo.png' });
    expect(logo.statusCode).toBe(200);
    expect(logo.headers['content-type']).toMatch(/^image\/png/);
    expect(logo.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    const og = await app.inject({ method: 'GET', url: '/og.png' });
    expect(Buffer.compare(logo.rawPayload, og.rawPayload)).not.toBe(0);
    expect(logo.rawPayload.length).toBeLessThan(og.rawPayload.length);

    const home = jsonLd((await app.inject({ method: 'GET', url: '/' })).body);
    const org = home['@graph'].find((node) => {
      const type = node['@type'];
      return type === 'Organization' || (Array.isArray(type) && type.includes('Organization'));
    });
    expect(org?.logo).toBe(`${BASE}/logo.png`);
    expect(org?.logo).not.toBe(`${BASE}/og.png`);
    const sameAs = org?.sameAs as string[];
    expect(Array.isArray(sameAs)).toBe(true);
    expect(sameAs).not.toContain('https://github.com/gastonrey/licita-app');
    expect(sameAs).toContain('https://glama.ai/mcp/servers/gastonrey/licita-app');
    expect(JSON.stringify(org)).not.toMatch(/"email"|"founder"|"telephone"|"@type":\s*"Person"|gmail\.com/i);
    await app.close();
  });
});

describe('P1 sitemap lastmod', () => {
  it('puts a W3C lastmod on every url entry including docs and EN locs', async () => {
    const app = await webApp();
    const body = (await app.inject({ method: 'GET', url: '/sitemap.xml' })).body;
    const urls = [...body.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);
    expect(urls.length).toBeGreaterThan(18);
    for (const entry of urls) {
      expect(entry).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
      expect(entry).toMatch(/<loc>/);
    }
    expect(body).toContain(`<loc>${BASE}/es</loc>`);
    expect(body).toContain(`<loc>${BASE}/es/pricing</loc>`);
    expect(body).toContain(`<loc>${BASE}/docs</loc>`);
    // Machine channels stay out.
    expect(body).not.toContain('/llms.txt');
    expect(body).not.toContain('/openapi.json');
    expect(body).not.toContain(`<loc>${BASE}/mcp</loc>`);
    await app.close();
  });
});

describe('P1 Cache-Control + font CWV hygiene', () => {
  it('sends Cache-Control on static assets while keeping HTML fresh', async () => {
    const app = await webApp();
    for (const path of ['/styles.css', '/og.png', '/logo.png']) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode, path).toBe(200);
      const cache = String(res.headers['cache-control'] ?? '');
      expect(cache, path).toMatch(/public/i);
      expect(cache, path).toMatch(/max-age=\d+/i);
    }
    const html = await app.inject({ method: 'GET', url: '/' });
    const htmlCache = String(html.headers['cache-control'] ?? '');
    expect(htmlCache).not.toMatch(/max-age=[1-9]/i);
    await app.close();
  });

  it('loads fonts with font-display optional and avoids triple render-blocking swap', async () => {
    const app = await webApp();
    const head = headOf((await app.inject({ method: 'GET', url: '/' })).body);
    expect(head).toMatch(/fonts\.googleapis\.com/);
    expect(head).toMatch(/display=optional/);
    expect(head).not.toMatch(/display=swap/);
    // Critical display face may be preloaded; mono must not force a third blocking family request.
    expect(head).toMatch(/rel="preload"[^>]+fonts\.googleapis|family=Newsreader/);
    await app.close();
  });
});

describe('P1 SSR citation-friendly evidence sample', () => {
  it('includes a static evidence row shape or empty-state sentence without fabricating live values', async () => {
    const app = await webApp();
    for (const path of ['/', '/es']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      expect(html).toMatch(/ssr-evidence|citation-sample|empty-note|Loading the index sample|Cargando la muestra del índice|No data was invented|No se ha inventado/i);
      // Crawlers see a concrete provenance URL pattern or an explicit empty-state.
      const hasShape =
        /ted\.europa\.eu|contrataciondelestado\.es|source_ref|Not reported|No consta/i.test(html) &&
        (/<table[\s\S]*ssr-evidence|ssr-evidence[\s\S]*<table|citation-sample/i.test(html) ||
          /empty-note|no sample row|sin fila de muestra|No data was invented|No se ha inventado/i.test(html));
      expect(hasShape, path).toBe(true);
      // Must not invent a fake live monetary claim as a "current index" fact.
      expect(html).not.toMatch(/€9[,.]999[,.]999/);
    }
    await app.close();
  });
});

describe('P1 citation-grade methodology and data pages', () => {
  it('deepens methodology and data pages with quotable definitions and provenance patterns', async () => {
    const app = await webApp();
    for (const path of ['/methodology', '/es/methodology']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ');
      const words = text.split(/\s+/).filter(Boolean).length;
      expect(words, path).toBeGreaterThan(250);
      expect(html).toMatch(/deterministic|determinista/i);
      expect(html).toMatch(/confidence|confianza/i);
      expect(html).toMatch(/Not reported|No consta/i);
      expect(html).toMatch(/low|medium|high|baja|media|alta/i);
      expect(html).toMatch(/provenance|procedencia|source_ref/i);
      expect(html).toMatch(/TED|PLACSP/);
    }
    for (const path of ['/data', '/es/data', '/data/spain', '/es/data/eu']) {
      const html = (await app.inject({ method: 'GET', url: path })).body;
      const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ');
      const words = text.split(/\s+/).filter(Boolean).length;
      expect(words, path).toBeGreaterThan(180);
      expect(html).toMatch(/provenance|procedencia|source_ref|TED|PLACSP/i);
      expect(html).not.toMatch(/we index 12 million|1[,.]000[,.]000 tenders indexed/i);
    }
    await app.close();
  });
});

describe('P2 Use cases in primary nav', () => {
  it('links Use cases from the header on every locale home', async () => {
    const app = await webApp();
    const en = (await app.inject({ method: 'GET', url: '/' })).body;
    const es = (await app.inject({ method: 'GET', url: '/es' })).body;
    expect(es).toMatch(/id="primary-nav"[^>]*>[\s\S]*href="\/es\/use-cases"/);
    expect(en).toMatch(/id="primary-nav"[^>]*>[\s\S]*href="\/use-cases"/);
    await app.close();
  });
});

describe('P2 content cluster (glossary + pillar)', () => {
  it('ships glossary and pillar pages with unique meta, sitemap locs, and internal links', async () => {
    const app = await webApp();
    for (const path of [
      '/glossary',
      '/es/glossary',
      '/guides/prioritize-public-it-renewals',
      '/es/guides/prioritize-public-it-renewals',
    ]) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode, path).toBe(200);
      expect(titleOf(res.body)).toMatch(/ — EU Tenders AI$/);
      expect(descriptionOf(res.body).length, path).toBeGreaterThan(40);
      expect(res.body).toMatch(/<h1>/);
    }

    const glossary = (await app.inject({ method: 'GET', url: '/glossary' })).body;
    expect(glossary).toMatch(/CPV\s*48|CPV\s*72/i);
    expect(glossary).toMatch(/NUTS/i);
    expect(glossary).toMatch(/framework|acuerdo marco/i);
    expect(glossary).toMatch(/duration_expiry|framework_expiry|recurrence|renovaci/i);
    expect(glossary).toMatch(/href="\/guides\/prioritize-public-it-renewals"/);
    expect(glossary).not.toMatch(/1[,.]000[,.]000 tenders|we guarantee coverage/i);

    const pillar = (await app.inject({ method: 'GET', url: '/guides/prioritize-public-it-renewals' })).body;
    expect(pillar).toMatch(/href="\/radar"|href="\/use-cases/);
    expect(pillar).toMatch(/href="\/glossary"/);
    expect(pillar).toMatch(/deterministic|determinista|Not reported|No consta/i);
    const text = pillar.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ');
    expect(text.split(/\s+/).filter(Boolean).length).toBeGreaterThan(400);

    const sitemap = (await app.inject({ method: 'GET', url: '/sitemap.xml' })).body;
    expect(sitemap).toContain(`<loc>${BASE}/glossary</loc>`);
    expect(sitemap).toContain(`<loc>${BASE}/es/glossary</loc>`);
    expect(sitemap).toContain(`<loc>${BASE}/guides/prioritize-public-it-renewals</loc>`);
    expect(sitemap).toContain(`<loc>${BASE}/es/guides/prioritize-public-it-renewals</loc>`);
    expect(sitemap).not.toContain('/llms-full.txt');

    const home = (await app.inject({ method: 'GET', url: '/' })).body;
    expect(home).toMatch(/href="\/glossary"/);
    expect(home).toMatch(/href="\/guides\/prioritize-public-it-renewals"/);
    await app.close();
  });
});

describe('P2 per-page OG images', () => {
  it('serves distinct 1200×630 cards for home, pricing, and radar', async () => {
    const app = await webApp();
    const paths = ['/og-home.png', '/og-pricing.png', '/og-radar.png', '/og.png'] as const;
    const payloads = new Map<string, Buffer>();
    for (const path of paths) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode, path).toBe(200);
      expect(res.headers['content-type']).toMatch(/^image\/png/);
      expect(String(res.headers['cache-control'] ?? '')).toMatch(/public/i);
      expect(res.rawPayload.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      payloads.set(path, Buffer.from(res.rawPayload));
    }
    expect(payloads.get('/og-home.png')!.equals(payloads.get('/og-pricing.png')!)).toBe(false);
    expect(payloads.get('/og-pricing.png')!.equals(payloads.get('/og-radar.png')!)).toBe(false);
    expect(payloads.get('/og-home.png')!.equals(payloads.get('/og.png')!)).toBe(false);

    const cases: Array<[string, string]> = [
      ['/', `${BASE}/og-home.png`],
      ['/es', `${BASE}/og-home.png`],
      ['/pricing', `${BASE}/og-pricing.png`],
      ['/es/pricing', `${BASE}/og-pricing.png`],
      ['/radar', `${BASE}/og-radar.png`],
      ['/es/radar', `${BASE}/og-radar.png`],
      ['/developers', `${BASE}/og.png`],
    ];
    for (const [path, image] of cases) {
      const head = headOf((await app.inject({ method: 'GET', url: path })).body);
      expect(head, path).toContain(`<meta property="og:image" content="${image}">`);
      expect(head, path).toContain(`<meta property="og:image:width" content="1200">`);
      expect(head, path).toContain(`<meta property="og:image:height" content="630">`);
      expect(head, path).toContain(`<meta name="twitter:image" content="${image}">`);
      expect(head, path).toMatch(/twitter:image:alt/);
    }
    await app.close();
  });
});

describe('P2 llms-full.txt additive discovery', () => {
  it('serves llms-full.txt and links it from Discovery without rewriting the llms.txt contract body', async () => {
    const app = await webApp();
    const full = await app.inject({ method: 'GET', url: '/llms-full.txt' });
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toMatch(/^text\/plain/);
    expect(full.body).toMatch(/\/docs/);
    expect(full.body).toMatch(/\/use-cases/);
    expect(full.body).toMatch(/\/data/);
    expect(full.body).toMatch(/\/methodology/);
    expect(full.body).toMatch(/\/glossary/);
    expect(full.body).toMatch(/\/guides\/prioritize-public-it-renewals/);

    const llms = (await app.inject({ method: 'GET', url: '/llms.txt' })).body;
    expect(llms).toContain('GET /v1/demo is a free labeled sample');
    expect(llms).toContain('/llms-full.txt');
    // Core payment needles stay present (contract preservation).
    expect(llms).toContain('POST /v1/creem/checkout');
    expect(llms).toContain('x-client-key');
    await app.close();
  });
});

describe('P2 security.txt', () => {
  it('exposes RFC 9116 security.txt under .well-known with contact and policy', async () => {
    const app = await webApp();
    const res = await app.inject({ method: 'GET', url: '/.well-known/security.txt' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.body).toMatch(/^Contact:\s*mailto:/m);
    expect(res.body).toMatch(/Policy:\s*.*\/security/m);
    expect(res.body).toMatch(/^Expires:\s*\d{4}-\d{2}-\d{2}/m);
    expect(res.body).toMatch(/Preferred-Languages:\s*en,\s*es/m);
    await app.close();
  });
});

describe('P2 AI crawler robots policy comment', () => {
  it('keeps open-by-default Allow semantics and documents AI crawler intent without Restrict', async () => {
    const app = await webApp();
    const body = (await app.inject({ method: 'GET', url: '/robots.txt' })).body;
    expect(body).toMatch(/AI crawler|GPTBot|Google-Extended|ClaudeBot/i);
    expect(body).toMatch(/open by default|Allow by default|open-by-default/i);
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Allow: /');
    expect(body).toContain('Disallow: /dashboard');
    expect(body).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    expect(body).not.toMatch(/Disallow:\s*\/$/m);
    expect(body).not.toMatch(/User-agent:\s*GPTBot[\s\S]*Disallow:\s*\//i);
    await app.close();
  });
});

describe('P2 brand entity naming (no domain migration)', () => {
  it('keeps Organization name EU Tenders AI and does not retarget canonicals off the configured host', async () => {
    const app = await webApp();
    const home = jsonLd((await app.inject({ method: 'GET', url: '/' })).body);
    const org = home['@graph'].find((node) => {
      const type = node['@type'];
      return type === 'Organization' || (Array.isArray(type) && type.includes('Organization'));
    });
    expect(org?.name).toBe('EU Tenders AI');
    expect(String(org?.url)).toBe(`${BASE}/`);
    // No speculative relicita. TLD migration in code.
    expect(JSON.stringify(org)).not.toMatch(/relicita\.(com|ai|eu|io)/i);
    const head = headOf((await app.inject({ method: 'GET', url: '/' })).body);
    expect(head).toContain(`<link rel="canonical" href="${BASE}/">`);
    expect(head).not.toMatch(/relicita\.(com|ai|eu|io)/i);
    await app.close();
  });
});
