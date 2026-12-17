// Behavioral tests for Slice 1 of the EU Tenders AI Operator Dashboard redesign:
// - 4 unlocked hidden datasets (web_traffic, caq_by_channel, revenue_new_vs_repeat, data_null_rates)
// - Anomaly Inspector slide-over drawer (?inspect=, root-cause diagnosis, Esc close)
// - ⌘K command palette (keyboard open, filter, navigate)
// - Inline demo lead PII reveal + status PATCH /v1/demo/requests/:id
// - Guarded weekly radar digest POST /v1/radar/digest
// - Stale-data recovery banner on failed background refresh

import { afterEach, describe, expect, it } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

function scriptSource(html: string): string {
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  if (!match) throw new Error('dashboard inline script not found');
  return match[1];
}

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

function richStatsPayload() {
  return {
    data: {
      unique_clients: 18,
      total_requests: 312,
      payment_required_responses: 4,
      failed_requests_rate: { count: 6, total: 312, rate: 0.0192 },
      requests_by_endpoint: [
        { endpoint: 'GET /v1/search', requests: 180, paid_requests: 22 },
        { endpoint: 'POST /v1/research', requests: 45, paid_requests: 19 },
      ],
      requests_by_source: [
        { source: 'rest', requests: 230 },
        { source: 'mcp', requests: 82 },
      ],
      daily_traffic: [
        { date: '2026-12-01', requests: 90, paid_requests: 11, rest_requests: 65, mcp_requests: 25 },
        { date: '2026-12-02', requests: 108, paid_requests: 14, rest_requests: 80, mcp_requests: 28 },
        { date: '2026-12-03', requests: 114, paid_requests: 16, rest_requests: 85, mcp_requests: 29 },
      ],
      payments: {
        attempts: 41,
        successes: 0,
        revenue_usd: 0,
        settled_count: 41,
        settled_revenue_usd: 28.5,
        payers: 6,
        by_status: { settled: { count: 41, amount_usd: 28.5 } },
        by_network_provider: [{ provider: 'x402', network: 'base', count: 41, amount_usd: 28.5 }],
      },
      payment_health: {
        settled: { count: 41, amount_usd: 28.5 },
        verify_failed: 2,
        payment_required: 2,
        facilitator_unavailable: 0,
        recent_failures: [
          { ts: '2026-12-03T14:20:00.000Z', endpoint: '/v1/research', method: 'POST', status: 402, error: 'verify_failed', paid: false },
        ],
      },
      revenue_new_vs_repeat: {
        new_revenue_usd: 9.5,
        repeat_revenue_usd: 19.0,
        new_payments: 6,
        repeat_payments: 35,
      },
      web_traffic: {
        page_views: 420,
        page_views_by_path: [
          { path: '/', requests: 260 },
          { path: '/radar', requests: 110 },
          { path: '/pricing', requests: 50 },
        ],
        api_requests: 230,
        mcp_requests: 82,
        referrers: [
          { referrer: 'linkedin.com', requests: 140 },
          { referrer: '(direct)', requests: 120 },
        ],
        demo_conversion: { page_views: 420, demo_requests: 12, conversion_rate: 0.03 },
      },
      caq_by_channel: [
        { channel: 'rest', requests: 230, paid_requests: 28, unique_clients: 12 },
        { channel: 'mcp', requests: 82, paid_requests: 13, unique_clients: 6 },
      ],
      data_null_rates: {
        awards_total: 12450,
        award_value_null_rate: 0.042,
        award_winner_null_rate: 0.015,
      },
      growth: {
        weekly_active_paying_agents: 5,
        paid_agents: 6,
        repeat_paid_agents: 4,
        calls_per_agent: 52,
        revenue_per_agent: 4.75,
        free_demo_calls: 34,
        research_calls: 45,
        research_paid_calls: 19,
        research_conversion: 0.4222,
        time_to_second_purchase_days: 1.8,
        first_payment: '2026-11-20T10:00:00.000Z',
        second_payment: '2026-11-22T09:00:00.000Z',
        funnel: { discovered: 24, initialized: 16, queried: 18, demo: 12, paid: 6, repeated: 4, revenue: 28.5, conversions: [] },
        source_labels: ['discovered', 'initialized', 'queried', 'demo', 'paid', 'repeated', 'revenue'],
      },
      mcp_discovery: {
        initialize_count: 16,
        tools_list_count: 14,
        mcp_clients: 6,
        discovered_clients: 11,
        top_handshake_user_agents: [{ user_agent: 'claude-desktop/1.2', requests: 10 }],
      },
      endpoint_economics: [
        { endpoint: 'POST /v1/research', requests: 45, paid_requests: 19, revenue_usd: 19.0, revenue_per_call: 0.4222, paid_ratio: 0.4222 },
      ],
      repeat_clients: { count: 4, paid_requests_total: 35, top: [{ client_key: 'x402_0xabc1234567', paid_requests: 14 }] },
      unique_user_agents: { count: 9, top: [{ user_agent: 'claude-desktop/1.2', requests: 70 }] },
      top_requested: {
        cpvs: [{ cpv: '72200000', requests: 44 }],
        buyers: [{ buyer: 'Ministerio de Hacienda', requests: 19 }],
        companies: [{ company: 'Indra Sistemas', requests: 12 }],
      },
      zero_result_queries: { count: 9, rate: 0.0288, top: [{ q: 'quantum radar cloud', requests: 5 }] },
      zero_result_by_endpoint: [{ endpoint: 'GET /v1/search', zero_result_requests: 9, total_requests: 180 }],
      in_memory_metrics: { checkout_started_total: 3, subscription_activated_total: 1 },
    },
  };
}

const openWindows: Array<{ close: () => void }> = [];
afterEach(() => {
  for (const w of openWindows) w.close();
  openWindows.length = 0;
});

async function bootRich(options: { url?: string; failAfterFirst?: boolean } = {}) {
  const app = Fastify({ logger: false });
  registerDashboard(app, makeTestConfig());
  const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
  await app.close();

  const vc = new VirtualConsole();
  const errors: string[] = [];
  vc.on('jsdomError', (e: Error) => errors.push(String(e)));

  const dom = new JSDOM(html, {
    url: options.url ?? 'http://localhost:3000/dashboard?view=overview',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  openWindows.push(dom.window);

  const calls: Array<{ url: string; method: string; body?: string; key?: string | null }> = [];
  let statsLoads = 0;

  dom.window.setInterval = (() => 1) as unknown as typeof setInterval;
  dom.window.clearInterval = (() => undefined) as typeof clearInterval;

  dom.window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: u, method, body: typeof init?.body === 'string' ? init.body : undefined, key: headers['x-operator-key'] ?? null });

    if (method === 'PATCH' && u.startsWith('/v1/demo/requests/')) {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { status?: string };
      return jsonResponse(200, {
        data: { id: 7, email: 'ciso@acme.es', channel: 'radar', source_url: '/radar?cpv=72', status: parsed.status ?? 'contacted', created_at: '2026-12-03T10:00:00.000Z' },
      });
    }
    if (method === 'POST' && u === '/v1/radar/digest') {
      return jsonResponse(200, {
        data: { week_start: '2026-12-01', recipients: 12, sent: 10, already_sent: 2, failed: 0, blocked: null },
      });
    }
    if (u.startsWith('/v1/stats/recent')) {
      return jsonResponse(200, {
        data: [
          { ts: '2026-12-03T14:20:00.000Z', client_key: 'x402_0xabc1234567', endpoint: 'POST /v1/research', method: 'POST', status: 402, latency_ms: 48, paid: false, source: 'mcp', user_agent: 'claude-desktop/1.2', q: 'cybersecurity', cpv: '72200000', buyer: null, company: null, error: 'verify_failed' },
          { ts: '2026-12-03T14:15:00.000Z', client_key: 'x402_0xabc1234567', endpoint: 'GET /v1/search', method: 'GET', status: 200, latency_ms: 21, paid: true, source: 'mcp', user_agent: 'claude-desktop/1.2', q: 'cloud', cpv: '72200000', buyer: null, company: null, error: null },
        ],
      });
    }
    if (u.startsWith('/v1/stats/demo')) {
      return jsonResponse(200, {
        data: {
          by_status: { new: 1, contacted: 0, used: 0, paid: 0 },
          requests: [
            { id: 7, email: 'ciso@acme.es', channel: 'radar', source_url: '/radar?cpv=72', status: 'new', created_at: '2026-12-03T10:00:00.000Z', converted: false },
          ],
        },
      });
    }
    if (u.startsWith('/v1/stats/payments')) {
      return jsonResponse(200, {
        data: {
          attempts: [
            { ts: '2026-12-03T14:20:00.000Z', kind: 'failure', endpoint: '/v1/research', method: 'POST', status: 402, error: 'verify_failed', paid: false, client_key: 'x402_0xabc1234567', source: 'mcp' },
            { ts: '2026-12-03T14:15:00.000Z', kind: 'payment', endpoint: 'GET /v1/search', provider: 'x402', status: 'settled', amount_usd: 0.25, payer_address: '0xabc1234567', tx_hash: '0xdeadbeef123456', network: 'base' },
          ],
        },
      });
    }
    if (u.startsWith('/v1/stats/readiness')) {
      return jsonResponse(200, {
        data: {
          features: { creem: 'enabled-dry', digest: 'enabled', trial: 'disabled' },
          scheduled_generation_events: true,
          base_url: { set: true, https: true },
          migrations: { all_applied: true, applied: [], pending: [], trial_api_keys: true, webhook_events: true },
        },
      });
    }
    if (u.startsWith('/v1/stats')) {
      statsLoads += 1;
      if (options.failAfterFirst && statsLoads > 1) {
        return jsonResponse(503, { error: { code: 'internal' } });
      }
      return jsonResponse(200, richStatsPayload());
    }
    throw new Error('unexpected fetch: ' + method + ' ' + u);
  }) as typeof fetch;

  dom.window.sessionStorage.setItem('licita_operator_key', 'slice1-secret');
  dom.window.addEventListener('error', (e) => errors.push(e.message));
  dom.window.eval(scriptSource(html));
  await new Promise((r) => setTimeout(r, 30));
  if (errors.length) throw new Error(errors.join('\n'));
  return { window: dom.window, calls };
}

describe('dashboard Slice 1 interactive behaviors', () => {
  it('renders all 4 newly unlocked /v1/stats datasets without fabricating data', async () => {
    const { window: w } = await bootRich();
    const doc = w.document;

    // 1. web_traffic (Acquisition)
    expect(doc.getElementById('web-traffic-paths')?.textContent).toContain('/radar');
    expect(doc.getElementById('web-traffic-referrers')?.textContent).toContain('linkedin.com');
    // 2. caq_by_channel (Acquisition)
    expect(doc.getElementById('caq-by-channel')?.textContent).toContain('mcp');
    // 3. revenue_new_vs_repeat (Revenue)
    expect(doc.getElementById('revenue-split')?.textContent).toContain('$9.5');
    expect(doc.getElementById('revenue-split')?.textContent).toContain('$19');
    // 4. data_null_rates (Data Quality)
    expect(doc.getElementById('data-completeness')?.textContent).toContain('12,450');
    expect(doc.getElementById('data-completeness')?.textContent).toContain('4.20%');
    expect(doc.getElementById('data-completeness')?.textContent).toContain('1.50%');
  });

  it('opens the Anomaly Inspector on row click, shows root cause + correlated events, and closes on Esc', async () => {
    const { window: w } = await bootRich();
    const doc = w.document;

    const failureRow = doc.querySelector<HTMLElement>('#payment-health-failures tr[data-inspect]');
    expect(failureRow).not.toBeNull();
    failureRow?.click();

    const drawer = doc.getElementById('anomaly-inspector');
    expect(drawer?.hidden).toBe(false);
    expect(drawer?.textContent).toContain('Proof rejected');
    expect(drawer?.textContent).toContain('/v1/research');
    expect(w.location.search).toContain('inspect=');

    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(drawer?.hidden).toBe(true);
    expect(w.location.search).not.toContain('inspect=');
  });

  it('opens ⌘K command palette, filters results, and jumps to Revenue domain', async () => {
    const { window: w } = await bootRich();
    const doc = w.document;

    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    const modal = doc.getElementById('cmdk-modal');
    expect(modal?.hidden).toBe(false);

    const input = doc.getElementById('cmdk-input') as HTMLInputElement;
    input.value = 'Revenue';
    input.dispatchEvent(new w.Event('input', { bubbles: true }));

    const item = doc.querySelector<HTMLButtonElement>('#cmdk-list button[data-cmd-action]');
    expect(item?.textContent).toContain('Revenue');
    item?.click();

    expect(modal?.hidden).toBe(true);
    expect(doc.getElementById('panel-revenue')?.hidden).toBe(false);
  });

  it('keeps lead emails hidden until revealed and updates lead status via PATCH /v1/demo/requests/:id', async () => {
    const { window: w, calls } = await bootRich({ url: 'http://localhost:3000/dashboard?view=acquisition' });
    const doc = w.document;

    expect(doc.getElementById('leads')?.hidden).toBe(true);
    doc.getElementById('open-details')?.click();
    expect(doc.getElementById('leads')?.hidden).toBe(false);
    expect(doc.getElementById('leads')?.textContent).toContain('ciso@acme.es');

    const select = doc.querySelector<HTMLSelectElement>('select[data-lead-status="7"]');
    expect(select).not.toBeNull();
    if (select) {
      select.value = 'contacted';
      select.dispatchEvent(new w.Event('change', { bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 25));

    const patchCall = calls.find((c) => c.method === 'PATCH' && c.url === '/v1/demo/requests/7');
    expect(patchCall).toBeDefined();
    expect(patchCall?.key).toBe('slice1-secret');
    expect(patchCall?.body).toContain('"status":"contacted"');
  });

  it('guards the weekly radar digest trigger behind confirmation before calling POST /v1/radar/digest', async () => {
    const { window: w, calls } = await bootRich({ url: 'http://localhost:3000/dashboard?view=usage' });
    const doc = w.document;

    const trigger = doc.getElementById('trigger-radar-digest') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    trigger.click();

    // Must NOT fire immediately before operator confirms
    expect(calls.some((c) => c.url === '/v1/radar/digest')).toBe(false);
    const confirmModal = doc.getElementById('digest-confirm-modal');
    expect(confirmModal?.hidden).toBe(false);

    doc.getElementById('digest-confirm-submit')?.click();
    await new Promise((r) => setTimeout(r, 25));

    const postCall = calls.find((c) => c.method === 'POST' && c.url === '/v1/radar/digest');
    expect(postCall).toBeDefined();
    expect(postCall?.key).toBe('slice1-secret');
    expect(doc.getElementById('digest-run-result')?.textContent).toContain('10 sent');
  });

  it('surfaces stale-data warning banner when a subsequent refresh fails without wiping good data', async () => {
    const { window: w } = await bootRich({ failAfterFirst: true });
    const doc = w.document;

    expect(doc.getElementById('stale-banner')?.hidden).toBe(true);
    doc.getElementById('refresh')?.click();
    await new Promise((r) => setTimeout(r, 30));

    expect(doc.getElementById('stale-banner')?.hidden).toBe(false);
    expect(doc.getElementById('freshness-pill')?.className).toContain('is-err');
    // Existing telemetry must remain visible, not cleared
    expect(doc.getElementById('signal-strip-overview')?.textContent).toContain('$28.5');
  });
});
