// Behavior test for the "Recent activity" charge column on /dashboard.
//
// The operator needs two different numbers (migration 014):
//   - calls to PAID endpoints (price_usd > 0, whether or not they paid), and
//   - calls that were actually CHARGED (payment_provider set).
//
// Runs the dashboard's self-contained inline <script> inside jsdom with a
// stubbed fetch and asserts the ledger badge, the payment filter, the KPI bar
// and the per-endpoint card against that model.
//
// Regression: `request_logs.paid` only meant "the payment gate passed", so a
// free GET /v1/radar/preview call rendered as "paid" and the operator went
// hunting for a Creem payment that never existed.

import { describe, expect, it, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

function recentRow(overrides: Record<string, unknown>) {
  return {
    ts: '2026-12-12T10:24:00.000Z',
    client_key: 'ip_e34ebe785ec985918e785a44',
    method: 'GET',
    status: 200,
    latency_ms: 13048,
    paid: true,
    source: 'rest',
    user_agent: 'Mozilla/5.0',
    ...overrides,
  };
}

// Free endpoint: the gate passed at $0.00 — nothing was for sale.
const FREE_ROW = recentRow({ endpoint: 'GET /v1/radar/preview', price_usd: '0.00', payment_provider: null });
// Paid endpoint that was charged.
const CHARGED_ROW = recentRow({
  endpoint: 'GET /v1/renewals',
  price_usd: '0.25',
  payment_provider: 'creem',
  client_key: 'lct_paid',
});
// Paid endpoint that was NOT charged (402, no proof).
const UNPAID_ROW = recentRow({
  endpoint: 'GET /v1/search',
  price_usd: '0.02',
  payment_provider: null,
  paid: false,
  status: 402,
  error: 'payment_required',
  client_key: 'ip_probe',
});
// Charged, then refunded because the handler failed: still a paid-endpoint
// call, but the money came back.
const REFUNDED_ROW = recentRow({
  endpoint: 'GET /v1/companies/:id',
  price_usd: '0.05',
  payment_provider: 'credit',
  refunded: true,
  status: 500,
  client_key: 'acct_refund',
});
// Legacy row written before the migration: only the paid flag exists.
const LEGACY_ROW = recentRow({ endpoint: 'GET /v1/search', client_key: 'lct_legacy' });

function jsonResponse(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

function statsEnvelope() {
  return {
    data: {
      payments: { revenue_usd: 0 },
      unique_clients: 4,
      total_requests: 4,
      payment_required_responses: 1,
      failed_requests_rate: { rate: 0, total: 4 },
      payment_health: { settled: 0, verify_failed: 0, payment_required: 1, facilitator_unavailable: 0, recent_failures: [] },
      growth: {
        weekly_active_paying_agents: 0,
        funnel: {},
        source_labels: ['discovered'],
        free_demo_calls: 0,
        research_calls: 0,
        research_paid_calls: 0,
        research_conversion: 0,
        paid_agents: 0,
        repeat_paid_agents: 0,
        calls_per_agent: 0,
        revenue_per_agent: 0,
        time_to_second_purchase_days: 0,
      },
      mcp_discovery: { handshakes: 0, tools_list: 0, clients: 0, discovered_clients: 0 },
      // 3 calls to paid endpoints, 2 of them charged.
      requests_by_endpoint: [
        { endpoint: 'GET /v1/renewals', requests: 4, paid_requests: 4, paid_endpoint_requests: 3, charged_requests: 2 },
        { endpoint: 'GET /v1/radar/preview', requests: 2, paid_requests: 2, paid_endpoint_requests: 0, charged_requests: 0 },
      ],
      daily_traffic: [],
      endpoint_economics: [],
      zero_result_by_endpoint: [],
    },
  };
}

function scriptSource(html: string): string {
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  if (!match) throw new Error('dashboard inline script not found in served HTML');
  return match[1];
}

async function waitFor(fn: () => boolean, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (fn()) return;
    } catch {
      // retry — the element/handler from the previous render is gone
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

const openWindows: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const w of openWindows) w.close();
  openWindows.length = 0;
});

async function bootDashboard(rows: unknown[]) {
  const app = Fastify({ logger: false });
  registerDashboard(app, makeTestConfig());
  const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
  await app.close();

  const dom = new JSDOM(html, {
    url: 'http://localhost:3000/dashboard',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  openWindows.push(dom.window);

  dom.window.fetch = async (url: string | URL) => {
    const u = String(url);
    if (u.startsWith('/v1/stats/recent')) return jsonResponse({ data: rows });
    if (u.startsWith('/v1/stats/demo')) return jsonResponse({ data: { requests: [], by_status: {} } });
    if (u.startsWith('/v1/stats')) return jsonResponse(statsEnvelope());
    throw new Error('unexpected fetch: ' + u);
  };

  dom.window.sessionStorage.setItem('licita_operator_key', 'charge-test-key');
  dom.window.eval(scriptSource(html));

  await waitFor(() => (dom.window.document.querySelector('#recent')?.textContent ?? '').includes('/v1/radar/preview'));
  return dom.window;
}

function dataRows(window: JSDOM['window']) {
  return Array.from(window.document.querySelectorAll<HTMLTableRowElement>('#recent tbody tr'));
}

function chargeCell(row: HTMLTableRowElement): string {
  return (row.children[4]?.textContent ?? '').trim();
}

function kpiValue(window: JSDOM['window'], label: string): string {
  const cards = Array.from(window.document.querySelectorAll<HTMLElement>('#kpis .kpi'));
  const card = cards.find((c) => c.querySelector('.kpi-label')?.textContent === label);
  return (card?.querySelector('.kpi-val')?.textContent ?? '').trim();
}

describe('dashboard paid-endpoint vs charged accounting', () => {
  it('labels the column as the charge and separates free, charged, unpaid and legacy rows', async () => {
    const window = await bootDashboard([FREE_ROW, CHARGED_ROW, UNPAID_ROW, REFUNDED_ROW, LEGACY_ROW]);
    const head = window.document.querySelector('#recent thead')?.textContent ?? '';
    expect(head).toContain('Charge');

    const rows = dataRows(window);
    expect(rows).toHaveLength(5);

    // Free endpoint: nothing was for sale.
    expect(chargeCell(rows[0])).toBe('free');
    // Paid endpoint, money collected: amount plus the rail.
    expect(chargeCell(rows[1])).toContain('$0.25');
    expect(chargeCell(rows[1])).toContain('creem');
    // Paid endpoint, no money collected: the price is still shown, flagged.
    expect(chargeCell(rows[2])).toContain('$0.02');
    expect(chargeCell(rows[2])).toContain('not charged');
    // Charged then refunded: the row must not read as collected money.
    expect(chargeCell(rows[3])).toContain('$0.05');
    expect(chargeCell(rows[3])).toContain('refunded');
    // Legacy row without a recorded price keeps the old badge.
    expect(chargeCell(rows[4])).toBe('paid');
  });

  it('counts paid-endpoint calls and charged calls separately in the KPI bar', async () => {
    const window = await bootDashboard([FREE_ROW, CHARGED_ROW, UNPAID_ROW, LEGACY_ROW]);
    await waitFor(() => kpiValue(window, 'Charged') !== '');

    expect(kpiValue(window, 'Paid endpoint calls')).toBe('3');
    expect(kpiValue(window, 'Charged')).toBe('2');
  });

  it('shows the charged share of paid-endpoint calls per endpoint', async () => {
    const window = await bootDashboard([FREE_ROW, CHARGED_ROW, UNPAID_ROW, LEGACY_ROW]);
    const bars = window.document.querySelector('#by-endpoint')?.textContent ?? '';
    expect(bars).toContain('/v1/renewals');
    expect(bars).toContain('67% charged');
    expect(bars).toContain('free');
  });

  it('filters by paid-endpoint calls, by charged, and by not charged', async () => {
    const window = await bootDashboard([FREE_ROW, CHARGED_ROW, UNPAID_ROW, REFUNDED_ROW, LEGACY_ROW]);
    const select = window.document.querySelector<HTMLSelectElement>('#recent-paid')!;
    const count = () => window.document.querySelector('#recent-result-count')?.textContent ?? '';
    const visible = () => dataRows(window).map((row) => row.textContent ?? '').join(' ');

    select.value = 'priced';
    select.dispatchEvent(new window.Event('input', { bubbles: true }));
    await waitFor(() => count().includes('4 matching requests'));
    expect(visible()).not.toContain('/v1/radar/preview');

    select.value = 'paid';
    select.dispatchEvent(new window.Event('input', { bubbles: true }));
    await waitFor(() => count().includes('2 matching requests'));
    expect(visible()).not.toContain('/v1/radar/preview');

    select.value = 'unpaid';
    select.dispatchEvent(new window.Event('input', { bubbles: true }));
    await waitFor(() => count().includes('3 matching requests'));
    expect(visible()).toContain('/v1/radar/preview');
    expect(visible()).toContain('/v1/companies/:id');
  });
});
