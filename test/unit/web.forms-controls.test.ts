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

  it('structures radar filter fields and signup forms cleanly across /, /radar, and /pricing in both locales', async () => {
    for (const url of ['/radar', '/es/radar']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;

      const form = doc.querySelector('form#radar-filters.radar-filters');
      expect(form, `${url} radar filters form`).not.toBeNull();
      expect((form!.querySelector('select[name="cpv"]') as HTMLSelectElement).value, `${url} default CPV`).toBe('72');
      const fields = form!.querySelectorAll(':scope > label.filter-field');
      expect(fields.length, `${url} 4 labeled filter fields`).toBe(4);
      expect(form!.querySelector(':scope > button.btn[type="submit"]'), `${url} submit button`).not.toBeNull();

      // Signup section on /radar uses the same polished split-cta + cta-form-shell layout.
      expect(doc.querySelector('#alta .split-cta .cta-form-shell form#radar-signup'), `${url} framed signup`).not.toBeNull();
      dom.window.close();
    }

    for (const url of ['/', '/es', '/pricing', '/es/pricing', '/radar', '/es/radar']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      const dom = new JSDOM(res.body);
      const doc = dom.window.document;

      const signup = doc.querySelector('form.signup-form');
      expect(signup, `${url} signup form`).not.toBeNull();
      expect(signup!.querySelector('.form-field input[type="email"]'), `${url} email field`).not.toBeNull();
      expect(signup!.querySelector('.form-row-split select[name="cpv"]'), `${url} split CPV select`).not.toBeNull();
      expect((signup!.querySelector('.form-row-split select[name="cpv"]') as HTMLSelectElement).value, `${url} default CPV`).toBe('72');
      expect(signup!.querySelector('.form-row-split select[name="region"]'), `${url} split region select`).not.toBeNull();
      expect(doc.querySelector('#alta .cta-form-shell'), `${url} cta-form-shell`).not.toBeNull();
      dom.window.close();
    }
  });

  it('gives secondary signup forms (pricing and radar) the same aria-busy, aria-invalid, and status tone states', async () => {
    for (const url of ['/pricing', '/radar']) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, `${url} sets pending tone`).toContain("m.dataset.tone = 'pending'");
      expect(res.body, `${url} sets ok tone`).toContain("m.dataset.tone = 'ok'");
      expect(res.body, `${url} sets error tone`).toContain("m.dataset.tone = 'error'");
      expect(res.body, `${url} sets aria-busy`).toContain("f.setAttribute('aria-busy', 'true')");
      expect(res.body, `${url} sets aria-invalid`).toContain("f.email.setAttribute('aria-invalid', 'true')");
    }
  });

  it('formats plan-interest and weekly radar success messages with real values and EU coverage interest', async () => {
    const makeDom = (html: string, url: string) =>
      new JSDOM(html, {
        url,
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        beforeParse(window) {
          (window as unknown as { fetch: unknown }).fetch = async () => ({
            ok: true,
            status: 201,
            json: async () => ({ ok: true }),
          });
        },
      });

    const planPage = await get('/es/pricing?plan=radar&interval=annual');
    const planDom = makeDom(planPage.body, 'http://localhost/es/pricing?plan=radar&interval=annual');
    const planForm = planDom.window.document.getElementById('plan-signup') as HTMLFormElement;
    const planEmail = planForm.querySelector('input[name="email"]') as HTMLInputElement;
    planEmail.value = 'buyer@example.com';
    Object.defineProperty(planForm, 'email', { value: planEmail, configurable: true });
    planForm.dispatchEvent(new planDom.window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    const planMsg = planDom.window.document.getElementById('plan-message')?.textContent ?? '';
    expect(planMsg).toContain('buyer@example.com');
    expect(planMsg).toContain('Radar');
    expect(planMsg).not.toContain('{');
    planDom.window.close();

    const homePage = await get('/es');
    const homeDom = makeDom(homePage.body, 'http://localhost/es');
    const homeForm = homeDom.window.document.getElementById('demo-request') as HTMLFormElement;
    const homeEmail = homeForm.querySelector('input[name="email"]') as HTMLInputElement;
    const homeRegion = homeForm.querySelector('select[name="region"]') as HTMLSelectElement;
    const homeCpv = homeForm.querySelector('select[name="cpv"]') as HTMLSelectElement;
    homeEmail.value = 'home@example.com';
    homeRegion.value = 'FR';
    Object.defineProperty(homeForm, 'email', { value: homeEmail, configurable: true });
    Object.defineProperty(homeForm, 'region', { value: homeRegion, configurable: true });
    Object.defineProperty(homeForm, 'cpv', { value: homeCpv, configurable: true });
    homeForm.dispatchEvent(new homeDom.window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    const homeSuccess = homeDom.window.document.querySelector('.signup-success')?.textContent ?? '';
    expect(homeSuccess).toContain('home@example.com');
    expect(homeSuccess).toContain('Francia');
    expect(homeSuccess).not.toContain('{');
    homeDom.window.close();
  });

  it('loads the radar preview with CPV 72 by default when no query is present', async () => {
    const radar = await get('/radar');
    let requested = '';
    const dom = new JSDOM(radar.body, {
      url: 'http://localhost/radar',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        (window as unknown as { fetch: unknown }).fetch = async (url: string) => {
          requested = String(url);
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data: { renewals: { rows: [], shown: 0, total: 0 }, opportunities: { rows: [], shown: 0, total: 0 } },
            }),
          };
        };
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(requested).toContain('/v1/radar/preview?');
    expect(requested).toContain('cpv=72');
    expect(requested).toContain('window_months=12');
    expect((dom.window.document.querySelector('#radar-filters select[name="cpv"]') as HTMLSelectElement).value).toBe('72');
    dom.window.close();
  });

  it('styles pricing interval toggles as a non-wrapping structured segmented control and prevents numeric table wrap', async () => {
    const css = (await get('/styles.css')).body;
    expect(css).toMatch(/\.plan-intervals\s*\{[^}]*display:\s*grid;/s);
    expect(css).toMatch(/\.plan-intervals\s*\{[^}]*grid-template-columns:\s*1fr;/s);
    expect(css).toMatch(/\.plan-intervals\s+a[^{]*\{[^}]*white-space:\s*nowrap;/s);
    expect(css).toMatch(/\.plan-intervals\s+a[^{]*\{[^}]*text-decoration:\s*none;/s);
    expect(css).toMatch(/td\.num,\s*th\.num\s*\{[^}]*white-space:\s*nowrap;/s);

    const radar = await get('/radar');
    expect(radar.body).toContain("relicitaCell(heads.value, amount, 'num')");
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
