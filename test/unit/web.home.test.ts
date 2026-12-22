// S2.1 — dual-locale homepage contract tests (bilingual-es-en-ux-refresh).
//
// Root (/) serves English; /es serves Spanish. Contract and attribute needles
// (markup classes, form attributes, endpoint strings, CSS link) assert on BOTH
// locales; human text needles assert EN at root and ES at /es. The language
// switcher and the <html lang> attribute are first-class assertions.
//
// Tests are written RED (pass only after S2.2 implements the content flip).

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type { AppConfig } from '../../src/config.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

async function page(url: string, overrides: Partial<AppConfig> = {}): Promise<ReturnType<Fastify['inject']>> {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev', ...overrides }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

const CREEM_ON: Partial<AppConfig> = {
  creem: { enabled: true, apiKey: 'creem_test_x', webhookSecret: 'whsec_x', productId: 'prod_x', priceCents: 4950 },
};

// Needles shared by both locales: deterministic markup, form contract,
// endpoint references — never translated, never changed by the content flip.
const CONTRACT_NEEDLES = [
  'evidence-rail',
  'skip-link',
  'action="/v1/demo/request"',
  "fetch('/v1/demo/request?source=homepage",
  'type="email"',
  'autocomplete="email"',
  'inputmode="email"',
  'spellcheck="false"',
  'aria-live="polite"',
  'site-footer',
  'source_metadata',
  'evidence-lines',
  '<link rel="stylesheet" href="/styles.css">',
  'TED',
  'PLACSP',
  'id="renewal-table"',
  'id="alta"',
  '/v1/radar/preview?cpv=72&window_months=12',
];

describe('human homepage (English at /, Spanish at /es)', () => {
  it('serves EN at / and ES at /es with correct lang, text, contract and switcher needles', async () => {
    const locales = [
      {
        url: '/es',
        lang: 'es',
        hero: 'Prepara la relicitación antes de que salga el anuncio',
        builtOn: 'Construido sobre fuentes primarias',
        lastIngestion: 'última ingesta con éxito',
        notReported: 'No consta',
        days: '180 días',
        evidenceRef: 'enlace al origen',
        footer: ['Metodología', 'Seguridad', 'Términos', 'Estado'],
        research: 'Empieza gratis',
        switchTo: 'en',
        switchLabel: 'English',
      },
      {
        url: '/',
        lang: 'en',
        hero: 'Prepare for re\u2011tender before the notice is published',
        builtOn: 'Built on primary sources',
        lastIngestion: 'last successful ingestion',
        notReported: 'Not reported',
        days: '180 days',
        evidenceRef: 'upstream',
        footer: ['Methodology', 'Security', 'Terms', 'Status'],
        research: 'Start free',
        switchTo: 'es',
        switchLabel: 'Español',
      },
    ] as const;

    for (const l of locales) {
      const res = await page(l.url);
      expect(res.statusCode, `${l.url} status`).toBe(200);
      expect(res.body, `${l.url} lang`).toContain(`<html lang="${l.lang}">`);
      // Human text needles (locale-specific).
      expect(res.body, `${l.url} hero`).toContain(l.hero);
      expect(res.body, `${l.url} builtOn`).toContain(l.builtOn);
      expect(res.body, `${l.url} lastIngestion`).toContain(l.lastIngestion);
      expect(res.body, `${l.url} notReported`).toContain(l.notReported);
      expect(res.body, `${l.url} days`).toContain(l.days);
      expect(res.body, `${l.url} evidenceRef`).toContain(l.evidenceRef);
      for (const f of l.footer) expect(res.body, `${l.url} footer ${f}`).toContain(f);
      expect(res.body, `${l.url} research`).toContain(l.research);
      // Language switcher marks the OTHER locale.
      expect(res.body, `${l.url} switcher`).toContain('class="lang-switch"');
      expect(res.body, `${l.url} switcher lang`).toContain(`lang="${l.switchTo}"`);
      expect(res.body, `${l.url} switcher hreflang`).toContain(`hreflang="${l.switchTo}"`);
      expect(res.body, `${l.url} switcher label`).toContain(`>${l.switchLabel}</a>`);
      // Contract needles on both locales.
      for (const needle of CONTRACT_NEEDLES) {
        expect(res.body, `${l.url} missing "${needle}"`).toContain(needle);
      }
      // No cross-locale hero leak.
      if (l.lang === 'es') {
        expect(res.body).not.toContain('Prepare for re\u2011tender before the notice is published');
      } else {
        expect(res.body).not.toContain('Prepara la relicitación antes de que salga el anuncio');
      }
    }
  });

  it('renders a truthful no-JS success state from the redirect query on both locales', async () => {
    const es = await page('/es?demo=success');
    expect(es.body).toContain('Alta recibida');
    expect(es.body).toContain('no se ha reservado ninguna reunión');
    const en = await page('/?demo=success');
    expect(en.body).toContain('Signup received');
    expect(en.body).toContain('no meeting was booked');
  });

  it('states the real demo-retention rule on the privacy page in both locales', async () => {
    const esPrivacy = await page('/es/privacy');
    expect(esPrivacy.statusCode).toBe(200);
    expect(esPrivacy.body).toContain('180 días');
    expect(esPrivacy.body).not.toContain('for 30 days');
    expect(esPrivacy.body).toContain('contactado, usado, pagado o perdido');
    expect(esPrivacy.body).toContain('al menos hasta 30 días después de su fin; luego se aplica la purga de 180 días');

    const enPrivacy = await page('/privacy');
    expect(enPrivacy.statusCode).toBe(200);
    expect(enPrivacy.body).toContain('180 days');
    expect(enPrivacy.body).not.toContain('for 30 days');
    expect(enPrivacy.body).toContain('contacted, used, paid or lost');
    expect(enPrivacy.body).toContain('for at least 30 days after it ends; the 180-day purge then applies');
  });

  it('homepage leads with the SME plans and keeps pay-per-call off the hero, on both locales', async () => {
    const es = await page('/es', CREEM_ON);
    expect(es.body).toContain('39 €');
    expect(es.body).toContain('99 €');
    expect(es.body).toContain('199 €');
    expect(es.body).toContain('billing-interval-switch');
    expect(es.body).toContain('data-interval="monthly"');
    expect(es.body).toContain('data-interval="annual"');
    expect(es.body).not.toContain('plan=team&amp;interval=annual');
    expect(es.body).not.toContain('TODO(owner)');
    expect(es.body).not.toContain('CREEM_PRODUCT_ID_RADAR');
    expect(es.body).not.toContain('x-client-key');
    expect(es.body).not.toContain('USDC');

    const en = await page('/', CREEM_ON);
    expect(en.body).toContain('€39');
    expect(en.body).toContain('€99');
    expect(en.body).toContain('€199');
    expect(en.body).toContain('billing-interval-switch');
    expect(en.body).not.toContain('CREEM_PRODUCT_ID_PRO');
    expect(en.body).not.toContain('TODO(owner)');
    expect(en.body).not.toContain('x-client-key');
    expect(en.body).not.toContain('pay-per-call');
  });

  it('opens Creem checkout for a configured plan and records interest when the product id is missing', async () => {
    const plans = {
      radarMonthly: 'prod_DQLeAZkGLgSWSBe79doNr',
      radarAnnual: 'prod_39q3c29aWwXvkE4pqU4YUT',
      proMonthly: 'prod_4Iyrui9hjVwSeftMImc9Yg',
      proAnnual: 'prod_3vkS91sGzp4aueHBuRCNEH',
      teamMonthly: 'prod_5z4JBpuINvsVJNU0avrcy0',
    };
    const interest = await page('/es/pricing?plan=radar&interval=annual', CREEM_ON);
    expect(interest.statusCode).toBe(200);
    expect(interest.body).not.toContain('data-checkout="1"');
    expect(interest.body).toContain('Avisarme cuando se abra');
    expect(interest.body).toContain('El pago todavía no está activo en este entorno');
    expect(interest.body).toContain('te avisaremos cuando se abra el checkout de Radar');
    expect(interest.body).toContain('data-success="Listo. Guardamos tu interés en Radar. Te escribiremos a {email} cuando se abra el pago. No se ha pedido tarjeta."');
    expect(interest.body).toContain('España — comunidades');
    expect(interest.body).toContain('Resto de la UE — países');
    expect(interest.body).toContain('value="FR"');
    expect(interest.body).toContain('Francia');
    expect(interest.body).toContain('data-success-outside=""');
    expect(interest.body).toContain('plan=radar&amp;interval=annual');
    expect(interest.body).toContain('href="/pricing?plan=radar&amp;interval=annual#alta"');
    expect(interest.body).toContain('aria-current="true"');
    expect(interest.body).not.toContain('TODO(owner)');

    const paying = await page('/es/pricing?plan=radar&interval=annual', {
      creem: { ...CREEM_ON.creem!, plans },
    });
    expect(paying.body).toContain('data-checkout="1"');
    expect(paying.body).toContain('Continuar al pago');
    expect(paying.body).toContain('El pago continúa en Creem');
    expect(paying.body).toContain("fetch('/v1/creem/checkout'");
    expect(paying.body).toContain('r.status === 409');
    expect(paying.body).not.toContain(plans.radarAnnual);
    expect(paying.body).not.toContain('TODO(owner)');

    const teamOff = await page('/pricing?plan=team&interval=monthly', {
      creem: { ...CREEM_ON.creem!, plans: { ...plans, teamMonthly: '' } },
    });
    expect(teamOff.body).not.toContain('data-checkout="1"');
    expect(teamOff.body).toContain('href="/es/pricing?plan=team&amp;interval=monthly#alta"');
    expect(teamOff.body).toContain('Notify me when it opens');
    expect(teamOff.body).toContain('Paid checkout is not enabled on this deployment yet');
    expect(teamOff.body).toContain('Rest of the EU — countries');
    expect(teamOff.body).toContain('value="DE"');
    expect(teamOff.body).toContain('Germany');
    expect(teamOff.body).toContain('Renewal radar for software and IT (CPV 48 and 72)');
    expect(teamOff.body).toContain('TED covers EU-wide notices above threshold');

    const creemOff = await page('/es/pricing?plan=pro&interval=monthly', {
      creem: { enabled: false, apiKey: '', webhookSecret: '', productId: '', priceCents: 2900, plans },
    });
    expect(creemOff.body).not.toContain('data-checkout="1"');
    expect(creemOff.body).toContain('Avisarme cuando se abra');
  });

  it('moves pay-per-call and the research brief onto /developers', async () => {
    const es = await page('/es/developers');
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('POST /v1/research');
    expect(es.body).toContain('x-client-key');
    expect(es.body).toContain('Informe de investigación');
    const en = await page('/developers');
    expect(en.body).toContain('Research brief');
    expect(en.body).toContain('x-client-key');
    const radar = await page('/radar');
    expect(radar.statusCode).toBe(200);
    expect(radar.body).toContain('id="radar-filters"');
    expect(radar.body).toContain('id="radar-renewals"');
    expect(radar.body).toContain('window_months');
  });

  it('serves the demo sample script byte-identical on both locales', async () => {
    const es = await page('/es');
    const en = await page('/');
    const extract = (body: string): string => {
      const start = body.indexOf('<script>const sample=document.getElementById');
      expect(start, 'demo sample script start').toBeGreaterThan(-1);
      const end = body.indexOf('</script>', start);
      expect(end, 'demo sample script end').toBeGreaterThan(start);
      return body.slice(start, end);
    };
    const esScript = extract(es.body);
    const enScript = extract(en.body);
    expect(esScript.length).toBeGreaterThan(1000); // non-trivial, real content
    expect(enScript).toBe(esScript); // byte-identical in both locales
  });
});