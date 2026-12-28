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
  'skip-link',
  'action="/v1/demo/request?source=early-access"',
  'type="email"',
  'autocomplete="email"',
  'aria-live="polite"',
  'site-footer',
  '<link rel="stylesheet" href="/styles.css?v=',
  'TED',
  'id="alta"',
  'early-access-landing',
  'id="early-access-form"',
];

describe('human homepage (English at /, Spanish at /es)', () => {
  it('serves EN at / and ES at /es with correct lang, text, contract and switcher needles', async () => {
    const locales = [
      {
        url: '/es',
        lang: 'es',
        hero: 'Los contratos públicos de IT de tu competencia en la UE están venciendo',
        builtOn: 'Radar determinista de renovaciones',
        lastIngestion: 'Adjudicatario actual',
        notReported: 'Empezar trial gratis de 14 días',
        days: 'Sin tarjeta de crédito',
        evidenceRef: 'Ver con audio · 0:46',
        footer: ['Privacidad', 'Términos', 'MCP Docs'],
        research: 'Empezar trial gratis de 14 días',
        switchTo: 'en',
        switchLabel: 'English',
      },
      {
        url: '/',
        lang: 'en',
        hero: 'Your competitors&rsquo; EU public IT contracts are expiring',
        builtOn: 'Deterministic renewal radar',
        lastIngestion: 'Current incumbent',
        notReported: 'Start 14-day free trial',
        days: 'No credit card required',
        evidenceRef: 'Watch with sound · 0:46',
        footer: ['Privacy', 'Terms', 'MCP Docs'],
        research: 'Start 14-day free trial',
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
    expect(es.body).toContain('Solicitud recibida');
    expect(es.body).toContain('Revisa tu email');
    const en = await page('/?demo=success');
    expect(en.body).toContain('Request received');
    expect(en.body).toContain('Check your email');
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
    expect(es.body).toContain('early-access-landing');
    expect(es.body).toContain('Empezar trial gratis de 14 días');
    expect(es.body).not.toContain('TODO(owner)');
    expect(es.body).not.toContain('CREEM_PRODUCT_ID_RADAR');
    expect(es.body).not.toContain('x-client-key');
    expect(es.body).not.toContain('USDC');

    const en = await page('/', CREEM_ON);
    expect(en.body).toContain('early-access-landing');
    expect(en.body).toContain('Start 14-day free trial');
    expect(en.body).not.toContain('CREEM_PRODUCT_ID_PRO');
    expect(en.body).not.toContain('TODO(owner)');
    expect(en.body).not.toContain('x-client-key');
  });

  it('redirects retired pricing checkout pages to the matching language landing', async () => {
    const interest = await page('/es/pricing?plan=radar&interval=annual');
    expect(interest.statusCode).toBe(200);
    expect(interest.body).toContain('pricing-page');
    const team = await page('/pricing?plan=team&interval=monthly');
    expect(team.statusCode).toBe(200);
    expect(team.body).toContain('pricing-page');
  });
  it('redirects retired developers and radar pages to the early-access landing', async () => {
    const es = await page('/es/developers');
    const en = await page('/developers');
    const radar = await page('/radar');
    expect(es.statusCode).toBe(302);
    expect(es.headers.location).toBe('/es');
    expect(en.statusCode).toBe(302);
    expect(en.headers.location).toBe('/');
    expect(radar.statusCode).toBe(302);
    expect(radar.headers.location).toBe('/');
  });
  it('serves the early-access form script on both / and /es', async () => {
    const es = await page('/es');
    const en = await page('/');
    expect(es.body).toContain('early-access-form');
    expect(en.body).toContain('early-access-form');
    expect(es.body).toContain('/v1/demo/request?source=early-access');
    expect(en.body).toContain('/v1/demo/request?source=early-access');
    expect(es.body).toContain('data-locale="es"');
  });
});