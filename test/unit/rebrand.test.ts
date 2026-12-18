// EU Tenders AI rebrand contract. English is the default locale at `/`;
// Spanish lives at `/es`. Legacy `/en` URLs 301 to the English equivalents.
// Relicita must not appear on user-facing HTML, emails, or discovery copy.
// Internal ids (licita, licita-agent, Bazaar serviceName Licita) stay.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../../src/config.js';
import { registerWeb } from '../../src/web/pages.js';
import { href, localeFromPath } from '../../src/web/i18n.js';
import { makeTestConfig } from './testconfig.js';
import { customerRadarSubject, renderCustomerRadarEmail } from '../../src/obs/customer-radar.js';

const DISCLAIMER =
  'EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.';
const DISCLAIMER_ES =
  'EU Tenders AI es un servicio independiente y no está afiliado a la Unión Europea ni a sus instituciones.';

async function page(url: string) {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev', baseUrl: 'https://eutendersai.com' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

describe('EU Tenders AI locale routing', () => {
  it('serves English at / and Spanish at /es', async () => {
    const en = await page('/');
    const es = await page('/es');
    expect(en.statusCode).toBe(200);
    expect(es.statusCode).toBe(200);
    expect(en.body).toContain('<html lang="en">');
    expect(es.body).toContain('<html lang="es">');
    expect(en.body).toContain('EU Tenders AI');
    expect(es.body).toContain('EU Tenders AI');
    expect(en.body).not.toContain('Relicita');
    expect(es.body).not.toContain('Relicita');
  });

  it('301s legacy /en paths to the English default, query preserved', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
    const cases: Array<[string, string]> = [
      ['/en', '/'],
      ['/en/', '/'],
      ['/en/pricing', '/pricing'],
      ['/en/radar?cpv=72&window_months=12', '/radar?cpv=72&window_months=12'],
      ['/es/', '/es'],
    ];
    for (const [from, to] of cases) {
      const res = await app.inject({ method: 'GET', url: from });
      expect(res.statusCode, from).toBe(301);
      expect(res.headers.location, from).toBe(to);
    }
    await app.close();
  });

  it('keeps /radar?cpv=72&window_months=12 as a 200 English page', async () => {
    const res = await page('/radar?cpv=72&window_months=12');
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<html lang="en">');
    expect(res.body).toContain('id="radar-filters"');
  });

  it('emits hreflang en at the root path, es at /es, x-default at /', async () => {
    const en = await page('/pricing');
    const es = await page('/es/pricing');
    expect(en.body).toContain('<link rel="canonical" href="https://eutendersai.com/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="en" href="https://eutendersai.com/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="es" href="https://eutendersai.com/es/pricing">');
    expect(en.body).toContain('<link rel="alternate" hreflang="x-default" href="https://eutendersai.com/">');
    expect(es.body).toContain('<link rel="canonical" href="https://eutendersai.com/es/pricing">');
    expect(es.body).toContain('<html lang="es">');
  });

  it('lists English root locs and Spanish /es locs in the sitemap, not /en', async () => {
    const res = await page('/sitemap.xml');
    expect(res.body).toContain('<loc>https://eutendersai.com/</loc>');
    expect(res.body).toContain('<loc>https://eutendersai.com/es</loc>');
    expect(res.body).toContain('<loc>https://eutendersai.com/radar</loc>');
    expect(res.body).toContain('<loc>https://eutendersai.com/es/radar</loc>');
    expect(res.body).toContain('<loc>https://eutendersai.com/about</loc>');
    expect(res.body).not.toContain('/en/');
    expect(res.body).not.toContain('<loc>https://eutendersai.com/en</loc>');
  });

  it('maps href() and localeFromPath to English default and Spanish /es', () => {
    expect(href('en', '/pricing')).toBe('/pricing');
    expect(href('es', '/pricing')).toBe('/es/pricing');
    expect(href('es', '/')).toBe('/es');
    expect(href('en', '/docs')).toBe('/docs');
    expect(localeFromPath('/')).toBe('en');
    expect(localeFromPath('/pricing')).toBe('en');
    expect(localeFromPath('/es')).toBe('es');
    expect(localeFromPath('/es/pricing')).toBe('es');
  });
});

describe('EU Tenders AI brand surfaces', () => {
  it('puts the independence disclaimer in the footer and on About, both locales', async () => {
    const home = await page('/');
    const about = await page('/about');
    const aboutEs = await page('/es/about');
    expect(home.body).toContain(DISCLAIMER);
    expect(about.statusCode).toBe(200);
    expect(about.body).toContain(DISCLAIMER);
    expect(about.body).toContain('About');
    expect(aboutEs.statusCode).toBe(200);
    expect(aboutEs.body).toContain(DISCLAIMER_ES);
  });

  it('does not repeat the brand in About or Terms titles', async () => {
    const about = await page('/about');
    const aboutEs = await page('/es/about');
    const terms = await page('/terms');
    const termsEs = await page('/es/terms');
    expect(about.body).toContain('<title>About this service — EU Tenders AI</title>');
    expect(aboutEs.body).toContain('<title>Acerca del servicio — EU Tenders AI</title>');
    expect(terms.body).toContain('<title>Terms of service — EU Tenders AI</title>');
    expect(termsEs.body).toContain('<title>Términos del servicio — EU Tenders AI</title>');
    expect(about.body).not.toContain('About EU Tenders AI — EU Tenders AI');
    expect(aboutEs.body).not.toContain('Acerca de EU Tenders AI — EU Tenders AI');
  });

  it('labels the home horizon as TED in the EU index, not a live PLACSP feed', async () => {
    const en = await page('/');
    const es = await page('/es');
    expect(en.body).toContain('TED renewal horizon (EU index)');
    expect(en.body).not.toContain('TED + PLACSP renewal horizon');
    expect(en.body).not.toContain('CPV 48</strong> — PLACSP');
    expect(es.body).toContain('Horizonte TED (índice UE)');
    expect(es.body).not.toContain('Horizonte TED + PLACSP');
  });

  it('names EU Tenders AI in titles, OG, JSON-LD, llms, OpenAPI title, and the server card description', async () => {
    const home = await page('/');
    expect(home.body).toMatch(/<title>[^<]* — EU Tenders AI<\/title>/);
    expect(home.body).toContain('<meta property="og:site_name" content="EU Tenders AI">');
    expect(home.body).toContain('"name": "EU Tenders AI"');
    const llms = await page('/llms.txt');
    expect(llms.body.startsWith('# EU Tenders AI')).toBe(true);
    expect(llms.body).not.toContain('Relicita');
    const card = await page('/.well-known/mcp/server-card.json');
    const parsed = JSON.parse(card.body) as { name: string; description: string };
    expect(parsed.name).toBe('licita');
    expect(parsed.description).toContain('EU Tenders AI');
    expect(parsed.description).not.toContain('Relicita');
  });

  it('states EU-wide TED coverage and one-shot all-Europe search on homepage, data overview and llms docs', async () => {
    const home = await page('/');
    const data = await page('/data');
    const blob = `${home.body}\n${data.body}`;
    expect(blob).toMatch(/EU[- ]wide|whole EU/i);
    expect(blob).toMatch(/TED/);
    expect(blob).not.toMatch(/covers TED buyers in Spain|keeps TED buyers in Spain|currently covers Spain/i);
    const llms = (await page('/llms.txt')).body;
    expect(llms).toMatch(/EU-wide|whole EU/i);
    expect(llms).toMatch(/all Europe in one shot/i);
    expect(llms).toMatch(/place-of-performance/i);
    expect(llms).toMatch(/not buyer country/i);
  });

  it('defaults the mail From header to EU Tenders AI on eutendersai.com', () => {
    const previous = process.env.RESEND_FROM;
    delete process.env.RESEND_FROM;
    try {
      expect(loadConfig().resendFrom).toBe('EU Tenders AI <hola@eutendersai.com>');
    } finally {
      if (previous === undefined) delete process.env.RESEND_FROM;
      else process.env.RESEND_FROM = previous;
    }
  });

  it('renders the weekly radar email in English with the new brand', () => {
    expect(customerRadarSubject(1)).toBe('EU Tenders AI: 1 software and IT renewal');
    const html = renderCustomerRadarEmail({
      rows: [],
      total: 0,
      filter: { cpv: '72', region: null },
      radarUrl: 'https://eutendersai.com/radar',
      unsubscribeUrl: 'https://eutendersai.com/radar/baja?token=abc',
    });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<title>Your weekly radar — EU Tenders AI</title>');
    expect(html).toContain('EU Tenders AI');
    expect(html).not.toContain('Relicita');
    expect(html).toContain(DISCLAIMER);
  });

  it('keeps machine ids in registry manifests while display titles use the new brand', () => {
    const server = JSON.parse(readFileSync('server.json', 'utf8')) as { name: string; title: string };
    const glama = JSON.parse(readFileSync('glama.json', 'utf8')) as { name: string; title: string };
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { name: string };
    expect(server.name).toBe('io.github.gastonrey/licita-app');
    expect(server.title).toBe('EU Tenders AI');
    expect(glama.name).toBe('licita');
    expect(glama.title).toContain('EU Tenders AI');
    expect(pkg.name).toBe('licita-agent');
  });
});
