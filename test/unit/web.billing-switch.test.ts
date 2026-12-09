// TDD: landing billing interval switch must update displayed plan amounts
// from PUBLIC_PLAN_EUR (monthly ↔ annual), not only CTA query params.

import { afterEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { PUBLIC_PLAN_EUR, formatPublicEur } from '../../src/domain/public-plans.js';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

const openWindows: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const w of openWindows) w.close();
  openWindows.length = 0;
});

async function homeHtml(url: '/' | '/en' = '/') {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig({ paymentsMode: 'dev' }));
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res.body;
}

function homeScript(html: string): string {
  const start = html.indexOf('<script>const sample=document.getElementById');
  if (start < 0) throw new Error('homepage script missing');
  const end = html.indexOf('</script>', start);
  return html.slice(start + '<script>'.length, end);
}

describe('landing billing interval switch — prices from PUBLIC_PLAN_EUR', () => {
  it('embeds monthly and annual amounts from PUBLIC_PLAN_EUR on landing plan cards', async () => {
    for (const [url, locale] of [
      ['/', 'es'],
      ['/en', 'en'],
    ] as const) {
      const html = await homeHtml(url);
      const dom = new JSDOM(html);
      openWindows.push(dom.window);
      const radar = dom.window.document.querySelector('.price-card[data-plan="radar"]');
      const pro = dom.window.document.querySelector('.price-card[data-plan="pro"]');
      const team = dom.window.document.querySelector('.price-card[data-plan="team"]');

      expect(radar?.getAttribute('data-price-monthly')).toBe(formatPublicEur(PUBLIC_PLAN_EUR.radarMonthly, locale));
      expect(radar?.getAttribute('data-price-annual')).toBe(formatPublicEur(PUBLIC_PLAN_EUR.radarAnnual, locale));
      expect(pro?.getAttribute('data-price-monthly')).toBe(formatPublicEur(PUBLIC_PLAN_EUR.proMonthly, locale));
      expect(pro?.getAttribute('data-price-annual')).toBe(formatPublicEur(PUBLIC_PLAN_EUR.proAnnual, locale));
      // Team has no annual SKU — monthly only.
      expect(team?.getAttribute('data-price-monthly')).toBe(formatPublicEur(PUBLIC_PLAN_EUR.teamMonthly, locale));
      expect(team?.getAttribute('data-price-annual') ?? '').toBe('');
    }
  });

  it('updates displayed Radar/Pro amounts and periods when switching to annual', async () => {
    const html = await homeHtml('/');
    const dom = new JSDOM(html, { url: 'http://localhost:3838/', runScripts: 'outside-only', pretendToBeVisual: true });
    openWindows.push(dom.window);
    dom.window.fetch = async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ data: { renewals: { rows: [], shown: 0, total: 0 } } }),
      }) as Response;
    dom.window.eval(homeScript(html));

    const annualBtn = dom.window.document.querySelector(
      '.billing-interval-switch [data-interval="annual"]',
    ) as HTMLButtonElement;
    expect(annualBtn).not.toBeNull();
    annualBtn.click();

    const radarN = dom.window.document.querySelector('.price-card[data-plan="radar"] .amount .n');
    const proN = dom.window.document.querySelector('.price-card[data-plan="pro"] .amount .n');
    const radarPeriod = dom.window.document.querySelector(
      '.price-card[data-plan="radar"] .amount .u[data-period]',
    );
    const teamN = dom.window.document.querySelector('.price-card[data-plan="team"] .amount .n');

    expect(radarN?.textContent).toBe(formatPublicEur(PUBLIC_PLAN_EUR.radarAnnual, 'es'));
    expect(proN?.textContent).toBe(formatPublicEur(PUBLIC_PLAN_EUR.proAnnual, 'es'));
    expect(radarPeriod?.textContent).toMatch(/año|year/i);
    // Team stays monthly.
    expect(teamN?.textContent).toBe(formatPublicEur(PUBLIC_PLAN_EUR.teamMonthly, 'es'));

    const monthlyBtn = dom.window.document.querySelector(
      '.billing-interval-switch [data-interval="monthly"]',
    ) as HTMLButtonElement;
    monthlyBtn.click();
    expect(radarN?.textContent).toBe(formatPublicEur(PUBLIC_PLAN_EUR.radarMonthly, 'es'));
    expect(proN?.textContent).toBe(formatPublicEur(PUBLIC_PLAN_EUR.proMonthly, 'es'));
  });
});
