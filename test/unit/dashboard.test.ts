// GET /dashboard: self-contained operator console — 200 text/html with the
// EU Tenders AI Mineral/Obsidian/Cobalt/Verdigris Ledger/Registry shell, inline
// style/script blocks, and full observability hooks. No DB required.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

function buildApp() {
  const app = Fastify({ logger: false });
  registerDashboard(app, makeTestConfig());
  return app;
}

describe('GET /dashboard', () => {
  it('serves an operator dashboard as text/html', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    await app.close();
  });

  it('uses EU Tenders AI brand tokens and Ledger / Registry architectural chrome', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('<title>Dashboard — EU Tenders AI (operator)</title>');
    expect(html).toContain('#F5F8FC');
    expect(html).toContain('#081224');
    expect(html).toContain('#0B5FFF');
    expect(html).toContain('#047857');
    expect(html).toContain('Bricolage Grotesque');
    expect(html).toContain('Plus Jakarta Sans');
    expect(html).toContain('JetBrains Mono');
    expect(html).toContain('signal-strip');
    expect(html).toContain('anomaly-inspector');
    expect(html).toContain('cmdk-modal');
    expect(html).toContain('freshness-pill');
    expect(html).toContain('prefers-reduced-motion: reduce');
    expect(html).not.toContain('@material-tailwind');
    expect(html).not.toContain('Segoe UI');
    await app.close();
  });

  it('contains self-contained auth + data blocks and operator top-bar controls', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('licita_operator_key');
    expect(html).toContain('x-operator-key');
    expect(html).toContain('/v1/stats/recent?limit=200');
    expect(html).toContain('Auto-refresh 15s');
    expect(html).toContain('data-preset="1"');
    expect(html).toContain('data-preset="7"');
    expect(html).toContain('data-preset="30"');
    expect(html).toContain('data-preset="90"');
    expect(html).toContain('MCP discovery');
    expect(html).toContain('mcp_discovery');
    expect(html).toContain('Growth cohorts');
    expect(html).toContain('Weekly active paying agents');
    expect(html).toContain('growth-funnel');
    expect(html).toContain('growth-rows');
    expect(html).toContain('<style>');
    expect(html).toContain('<script>');
    await app.close();
  });

  it('is not gated by payment or operator auth on the page itself', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    expect(res.statusCode).toBe(200);
    await app.close();
  });

  it('contains interactive chart elements (clickable dots, tooltip, bar chart)', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('chart-tooltip');
    expect(html).toContain('endpoint-bars');
    expect(html).toContain('chart-filter-banner');
    expect(html).toContain('chart-hint');
    expect(html).toContain('endpoint-bars-rest');
    await app.close();
  });

  it('exposes URL state for day and inspector deep links (?day= and ?inspect=)', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('filter recent activity to that day');
    expect(html).toMatch(/params\.set\(.day.|params\.delete\(.day.\)/);
    expect(html).toMatch(/params\.set\(.inspect.|params\.delete\(.inspect.\)/);
    await app.close();
  });

  it('renders the Payment health section on Overview with all four tiles', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('<h2>Payment health</h2>');
    expect(html).toContain('id="payment-health-tiles"');
    expect(html).toContain('id="payment-health-failures"');
    expect(html).toContain('Settled');
    expect(html).toContain('Verify failed');
    expect(html).toContain('Payment required (no proof)');
    expect(html).toContain('Facilitator unavailable');
    expect(html).toContain('Recent payment failures');
    expect(html).toContain('.payment-health-grid');
    expect(html).toContain('.payment-tile');
    expect(html).toContain('.payment-tile.is-ok');
    expect(html).toContain('.payment-tile.is-warn');
    expect(html).toContain('.payment-tile.is-err');
    await app.close();
  });

  it('renders the read-only Fiat revenue readiness block (D1)', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('<h2>Fiat revenue readiness</h2>');
    expect(html).toContain('id="readiness"');
    expect(html).toContain('id="readiness-summary"');
    expect(html).toContain('/v1/stats/readiness');
    expect(html).toContain('x-operator-key');
    await app.close();
  });

  it('wires payment health defensive hooks for older stats envelopes', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).toContain('id="payment-health-summary"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/Settled.*Verify failed.*Payment required \(no proof\).*Facilitator unavailable/s);
    await app.close();
  });

  it('keeps operator chrome strictly in English (U7)', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/dashboard' });
    const html = res.body;
    expect(html).not.toContain('← Volver');
    expect(html).toContain('Operator console');
    await app.close();
  });
});
