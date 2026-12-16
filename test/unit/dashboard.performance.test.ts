// Operator dashboard performance guards:
// - The initial load defaults to the 30-day preset (the chip the shell shows
//   pressed) instead of an unbounded all-time /v1/stats sweep.
// - "All dates" still clears the range and updates the preset chip.
// - Auto-refresh never stacks a second load while one is still in flight;
//   manual refresh aborts the previous request set.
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

async function page(url = '/dashboard'): Promise<string> {
  const app = Fastify({ logger: false });
  registerDashboard(app, makeTestConfig());
  const res = await app.inject({ method: 'GET', url });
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

interface PendingFetch {
  url: string;
  resolve: () => void;
}

interface Boot {
  window: JSDOM['window'];
  intervalFns: Array<() => void>;
  fetches: string[];
  signals: Array<AbortSignal | undefined>;
  pending: PendingFetch[];
  setDefer(value: boolean): void;
  flushPending(): void;
}

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

async function boot(url: string, key = 'good-key'): Promise<Boot> {
  const html = await page('/dashboard');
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

  const intervalFns: Array<() => void> = [];
  const fetches: string[] = [];
  const signals: Array<AbortSignal | undefined> = [];
  const pending: PendingFetch[] = [];
  let defer = false;

  dom.window.setInterval = ((fn: TimerHandler) => {
    intervalFns.push(fn as () => void);
    return 1;
  }) as typeof setInterval;
  dom.window.clearInterval = (() => undefined) as typeof clearInterval;
  dom.window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    fetches.push(u);
    signals.push(init?.signal ?? undefined);
    const response = responseFor(u);
    if (defer) {
      let resolvePromise: (value: unknown) => void = () => undefined;
      const promise = new Promise((resolve) => { resolvePromise = resolve; });
      pending.push({ url: u, resolve: () => resolvePromise(response) });
      return promise;
    }
    return Promise.resolve(response);
  }) as typeof fetch;

  if (key) dom.window.sessionStorage.setItem(KEY, key);
  dom.window.addEventListener('error', (event) => errors.push(event.message));
  dom.window.eval(scriptSource(html));
  if (errors.length) throw new Error(errors.join('\n'));
  await wait(30);

  return {
    window: dom.window,
    intervalFns,
    fetches,
    signals,
    pending,
    setDefer(value: boolean) { defer = value; },
    flushPending() {
      const batch = pending.splice(0);
      for (const item of batch) item.resolve();
    },
  };
}

describe('operator dashboard load performance', () => {
  it('defaults the initial load to the 30-day preset shown by the shell', async () => {
    const { window, fetches } = await boot('http://localhost:3000/dashboard?view=acquisition');
    const statsUrl = fetches.find((u) => u.startsWith('/v1/stats?'));
    expect(statsUrl).toBeTruthy();
    const params = new URL(statsUrl as string, 'http://localhost').searchParams;
    const from = params.get('from') || '';
    const to = params.get('to') || '';
    expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const spanDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
    expect(spanDays).toBe(29);

    // Every range-aware dashboard feed carries the same window.
    for (const prefix of ['/v1/stats/recent', '/v1/stats/demo', '/v1/stats/payments']) {
      const req = fetches.find((u) => u.startsWith(prefix));
      expect(req, prefix).toBeTruthy();
      expect(req).toContain(`from=${from}`);
      expect(req).toContain(`to=${to}`);
    }
    expect(window.document.querySelector('[data-preset="30"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(window.document.getElementById('period')?.textContent).toBe(`Period: ${from} → ${to}`);
  });

  it('clears the default range and unpressed chip when All dates is chosen', async () => {
    const { window, fetches } = await boot('http://localhost:3000/dashboard?view=acquisition');
    expect(fetches.find((u) => u.startsWith('/v1/stats?'))).toBeTruthy();
    fetches.length = 0;

    window.document.getElementById('clear-filters')?.click();
    await wait(30);

    const statsReq = fetches.find((u) => u.startsWith('/v1/stats'));
    expect(statsReq).toBeTruthy();
    expect(statsReq).toBe('/v1/stats');
    expect(window.document.querySelector('[data-preset="30"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(window.document.getElementById('period')?.textContent).toBe('All available dates');
  });

  it('skips auto-refresh ticks while a load is still in flight', async () => {
    const booted = await boot('http://localhost:3000/dashboard?view=overview');
    expect(booted.intervalFns).toHaveLength(1);
    const before = booted.fetches.length;

    booted.setDefer(true);
    booted.intervalFns[0]();
    await wait(10);
    expect(booted.fetches.length).toBe(before + 5);

    // A second tick while the first refresh is pending must not stack another
    // five requests and another stats sweep on the server.
    booted.intervalFns[0]();
    await wait(10);
    expect(booted.fetches.length).toBe(before + 5);

    booted.flushPending();
    await wait(30);
  });

  it('aborts the previous request set when a manual refresh supersedes it', async () => {
    const booted = await boot('http://localhost:3000/dashboard?view=overview');
    const before = booted.fetches.length;
    booted.setDefer(true);

    booted.window.document.getElementById('refresh')?.click();
    await wait(10);
    const firstRefreshSignals = booted.signals.slice(before);
    expect(firstRefreshSignals).toHaveLength(5);
    expect(firstRefreshSignals[0]).toBeDefined();
    expect(firstRefreshSignals[0]?.aborted).toBe(false);

    booted.window.document.getElementById('refresh')?.click();
    await wait(10);
    expect(firstRefreshSignals[0]?.aborted).toBe(true);
    expect(booted.fetches.length).toBe(before + 10);

    booted.flushPending();
    await wait(30);
  });
});
