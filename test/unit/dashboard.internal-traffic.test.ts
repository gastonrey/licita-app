// Dashboard controls for internal traffic and background polling:
// - "Show internal traffic" is off by default and, when checked, asks the
//   stats feeds to include successful operator /v1/stats* and /health rows.
// - Auto-refresh pauses while the tab is hidden and refreshes immediately
//   when the tab becomes visible again.

import { afterEach, describe, expect, it } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

const KEY = 'licita_operator_key';

function scriptSource(html: string): string {
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  if (!match) throw new Error('dashboard inline script not found');
  return match[1];
}

async function page(): Promise<string> {
  const app = Fastify({ logger: false });
  registerDashboard(app, makeTestConfig());
  const res = await app.inject({ method: 'GET', url: '/dashboard' });
  await app.close();
  return res.body;
}

function statsBody() {
  return {
    data: {
      payments: { revenue_usd: 0, settled_count: 0, settled_revenue_usd: 0, payers: 0, by_network_provider: [] },
      unique_clients: 0,
      total_requests: 0,
      payment_required_responses: 0,
      failed_requests_rate: { count: 0, rate: 0, total: 0 },
      payment_health: { settled: { count: 0, amount_usd: 0 }, verify_failed: 0, payment_required: 0, facilitator_unavailable: 0, recent_failures: [] },
      growth: {},
      mcp_discovery: {},
      requests_by_endpoint: [],
      daily_traffic: [],
      endpoint_economics: [],
      zero_result_by_endpoint: [],
      zero_result_queries: { count: 0, rate: null, top: [] },
      data_null_rates: { awards_total: 0, award_value_null_rate: null, award_winner_null_rate: null },
      web_traffic: { page_views: 0, page_views_by_path: [], api_requests: 0, mcp_requests: 0, referrers: [], demo_conversion: { page_views: 0, demo_requests: 0, conversion_rate: 0 } },
      caq_by_channel: [],
      revenue_new_vs_repeat: { new_revenue_usd: 0, repeat_revenue_usd: 0, new_payments: 0, repeat_payments: 0 },
    },
  };
}

function responseFor(url: string) {
  const okBody = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
  if (url.startsWith('/v1/stats/recent')) return okBody({ data: [] });
  if (url.startsWith('/v1/stats/demo')) return okBody({ data: { requests: [], by_status: {} } });
  if (url.startsWith('/v1/stats/payments')) return okBody({ data: { attempts: [] } });
  if (url.startsWith('/v1/stats/readiness')) return okBody({ data: {} });
  if (url.startsWith('/v1/stats')) return okBody(statsBody());
  throw new Error('unexpected fetch ' + url);
}

const openWindows: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const w of openWindows) w.close();
  openWindows.length = 0;
});

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

interface Boot {
  window: JSDOM['window'];
  fetches: string[];
  intervalFns: Array<() => void>;
  setHidden(hidden: boolean): void;
}

async function boot(url = 'http://localhost:3000/dashboard?view=overview'): Promise<Boot> {
  const html = await page();
  const vc = new VirtualConsole();
  const errors: string[] = [];
  vc.on('jsdomError', (error: Error) => errors.push(String(error)));
  const dom = new JSDOM(html, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  openWindows.push(dom.window);

  const fetches: string[] = [];
  const intervalFns: Array<() => void> = [];
  let hidden = false;

  Object.defineProperty(dom.window.document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  Object.defineProperty(dom.window.document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  });

  dom.window.setInterval = ((fn: TimerHandler) => {
    intervalFns.push(fn as () => void);
    return intervalFns.length;
  }) as typeof setInterval;
  dom.window.clearInterval = ((id: number) => {
    if (id >= 1 && id <= intervalFns.length) intervalFns[id - 1] = () => undefined;
  }) as typeof clearInterval;
  dom.window.fetch = ((input: RequestInfo | URL) => {
    const u = String(input);
    fetches.push(u);
    return Promise.resolve(responseFor(u));
  }) as typeof fetch;

  dom.window.sessionStorage.setItem(KEY, 'good-key');
  dom.window.addEventListener('error', (event) => errors.push(event.message));
  dom.window.eval(scriptSource(html));
  if (errors.length) throw new Error(errors.join('\n'));
  await wait(40);

  return {
    window: dom.window,
    fetches,
    intervalFns,
    setHidden(next: boolean) {
      hidden = next;
      dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'));
    },
  };
}

describe('operator dashboard internal traffic and visibility', () => {
  it('renders an unchecked Show internal traffic toggle and hides internal polls by default', async () => {
    const html = await page();
    expect(html).toContain('Show internal traffic');
    expect(html).toContain('id="show-internal-traffic"');
    expect(html).toContain('Successful operator polls and health checks are hidden by default.');

    const { window, fetches } = await boot();
    const toggle = window.document.getElementById('show-internal-traffic') as HTMLInputElement | null;
    expect(toggle).toBeTruthy();
    expect(toggle?.checked).toBe(false);
    expect(fetches.some((u) => u.includes('include_internal=1'))).toBe(false);
    expect(fetches.some((u) => u.startsWith('/v1/stats'))).toBe(true);
  });

  it('requests include_internal=1 on stats and recent feeds when the toggle is checked', async () => {
    const { window, fetches } = await boot();
    fetches.length = 0;
    const toggle = window.document.getElementById('show-internal-traffic') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new window.Event('change', { bubbles: true }));
    await wait(40);

    const statsUrl = fetches.find((u) => u.startsWith('/v1/stats?') || u === '/v1/stats' || u.startsWith('/v1/stats&'));
    const recentUrl = fetches.find((u) => u.startsWith('/v1/stats/recent'));
    expect(statsUrl).toBeTruthy();
    expect(recentUrl).toBeTruthy();
    expect(statsUrl).toContain('include_internal=1');
    expect(recentUrl).toContain('include_internal=1');
    expect(window.location.search).toContain('internal=1');
    expect(window.document.getElementById('recent-internal-note')?.textContent).toBe('Showing successful operator polls and health checks.');
  });

  it('pauses auto-refresh while the tab is hidden and refreshes immediately when visible again', async () => {
    const booted = await boot();
    expect(booted.intervalFns.filter((fn) => fn.toString() !== '() => undefined').length).toBeGreaterThan(0);
    const afterBoot = booted.fetches.length;

    booted.setHidden(true);
    await wait(10);
    for (const tick of booted.intervalFns) tick();
    await wait(20);
    expect(booted.fetches.length).toBe(afterBoot);

    booted.setHidden(false);
    await wait(40);
    expect(booted.fetches.length).toBeGreaterThan(afterBoot);
    expect(booted.fetches.slice(afterBoot).some((u) => u.startsWith('/v1/stats'))).toBe(true);
  });
});
