// Behavior test for the "Recent activity" pagination on /dashboard.
//
// Runs the dashboard's self-contained inline <script> inside jsdom with a
// stubbed fetch, then clicks the pager repeatedly and asserts that the page
// counter advances AND the row list changes on EVERY click (page 1 -> 2 -> 3),
// and that the disabled state of Prev/Next follows the current page.
//
// Regression: clicking the pager used to update the rows once but never
// re-rendered the pager itself, so the counter stayed on "Page 1 of N" and the
// next click re-applied the same page (pagination then appeared stuck).

import { describe, expect, it, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

// PAGE_SIZE in the dashboard script is 10 rows per page.
const RECENT_COUNT = 25; // => 3 pages exactly (10 + 10 + 5).

function recentRow(i: number) {
  return {
    ts: '2026-09-07T10:00:00.000Z',
    client_key: 'client_' + String(i).padStart(2, '0'),
    endpoint: 'GET /v1/search?q=' + i,
    status: 200,
    paid: false,
    source: 'rest',
    user_agent: 'pager-test',
    latency_ms: 12,
  };
}

function jsonResponse(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

function statsEnvelope() {
  return {
    data: {
      payments: { revenue_usd: 0 },
      unique_clients: RECENT_COUNT,
      total_requests: RECENT_COUNT,
      payment_required_responses: 0,
      failed_requests_rate: { rate: 0, total: RECENT_COUNT },
      payment_health: { settled: 0, verify_failed: 0, payment_required: 0, facilitator_unavailable: 0, recent_failures: [] },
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
      requests_by_endpoint: [{ endpoint: 'GET /v1/search', requests: RECENT_COUNT, paid_requests: 0 }],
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

async function bootDashboard() {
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
    if (u.startsWith('/v1/stats/recent')) {
      return jsonResponse({ data: Array.from({ length: RECENT_COUNT }, (_, i) => recentRow(i)) });
    }
    if (u.startsWith('/v1/stats/demo')) {
      return jsonResponse({ data: { requests: [], by_status: {} } });
    }
    if (u.startsWith('/v1/stats')) {
      return jsonResponse(statsEnvelope());
    }
    throw new Error('unexpected fetch: ' + u);
  };

  dom.window.sessionStorage.setItem('licita_operator_key', 'pager-test-key');
  dom.window.eval(scriptSource(html));

  // Boot fires load() asynchronously; wait until the pager rendered once.
  await waitFor(() => dom.window.document.querySelector('#pager-recent')?.textContent.includes('Page 1 of 3'));
  return dom.window;
}

describe('dashboard Recent activity pagination', () => {
  it('advances the page counter and changes the list on every Next click', async () => {
    const window = await bootDashboard();
    const document = window.document;
    const pager = () => document.querySelector<HTMLElement>('#pager-recent');
    const recentText = () => document.querySelector('#recent')?.textContent ?? '';
    const next = () => pager()?.querySelector<HTMLButtonElement>('button[aria-label="Next page"]');
    const prev = () => pager()?.querySelector<HTMLButtonElement>('button[aria-label="Previous page"]');

    // Page 1 of 3: first slice visible, Prev disabled.
    expect(pager()?.textContent).toContain('Page 1 of 3');
    expect(recentText()).toContain('client_00');
    expect(recentText()).not.toContain('client_10');
    expect(prev()?.disabled).toBe(true);
    expect(next()?.disabled).toBe(false);

    // First click -> page 2.
    next()?.click();
    await waitFor(() => pager()?.textContent.includes('Page 2 of 3'));
    expect(recentText()).toContain('client_10');
    expect(recentText()).not.toContain('client_00');
    expect(prev()?.disabled).toBe(false);

    // Second click -> page 3 (must NOT stay stuck on page 2).
    next()?.click();
    await waitFor(() => pager()?.textContent.includes('Page 3 of 3'));
    expect(recentText()).toContain('client_20');
    expect(recentText()).not.toContain('client_10');
    expect(next()?.disabled).toBe(true);

    // Going back works page by page too.
    prev()?.click();
    await waitFor(() => pager()?.textContent.includes('Page 2 of 3'));
    expect(recentText()).toContain('client_10');
    expect(next()?.disabled).toBe(false);
  });

  it('uses full available width on wide screens without a tight 1520px cap on .content-area', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
    await app.close();

    const contentAreaRule = html.match(/\.content-area\s*\{[^}]*\}/)?.[0] ?? '';
    expect(contentAreaRule).not.toContain('max-width: 1520px');
    expect(contentAreaRule).toMatch(/width:\s*100%/);
  });

  it('paginates long lists independently across Acquisition, Usage, Revenue, and Data Quality with page-size controls', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
    await app.close();

    const dom = new JSDOM(html, {
      url: 'http://localhost:3838/dashboard?view=data-quality',
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    });
    openWindows.push(dom.window);

    const longUrl = (prefix: string, i: number) =>
      `${prefix}/licitaciones/expediente-2026-cpv-72200000-lote-${String(i).padStart(2, '0')}/detalle?buyer=ministerio-hacienda&page=${i}`;

    const denseStats = {
      data: {
        ...statsEnvelope().data,
        requests_by_endpoint: Array.from({ length: 24 }, (_, i) => ({
          endpoint: `GET ${longUrl('/v1/search', i)}`,
          requests: 100 - i,
          paid_requests: i % 2 === 0 ? 5 : 0,
        })),
        web_traffic: {
          page_views: 500,
          page_views_by_path: Array.from({ length: 26 }, (_, i) => ({
            path: longUrl('/es/radar', i),
            requests: 50 - i,
          })),
          api_requests: 200,
          mcp_requests: 50,
          referrers: Array.from({ length: 18 }, (_, i) => ({
            referrer: `https://subdomain-${String(i).padStart(2, '0')}.procurement-directory.example.org/listings/spain/tenders`,
            requests: 30 - i,
          })),
          demo_conversion: { page_views: 500, demo_requests: 15, conversion_rate: 0.03 },
        },
        endpoint_economics: Array.from({ length: 22 }, (_, i) => ({
          endpoint: `POST ${longUrl('/v1/research', i)}`,
          requests: 40 - i,
          paid_requests: 10,
          paid_ratio: 0.25,
          revenue_usd: 5,
          revenue_per_call: 0.2,
        })),
        zero_result_queries: {
          count: 45,
          rate: 0.15,
          top: Array.from({ length: 23 }, (_, i) => ({
            q: `servicio-integral-ciberseguridad-administracion-publica-lote-${String(i).padStart(2, '0')}-expediente-completo`,
            requests: 25 - i,
          })),
        },
        zero_result_by_endpoint: Array.from({ length: 17 }, (_, i) => ({
          endpoint: `GET ${longUrl('/v1/awards', i)}`,
          zero_result_requests: 20 - i,
          total_requests: 50,
        })),
        repeat_clients: {
          count: 15,
          paid_requests_total: 90,
          top: Array.from({ length: 15 }, (_, i) => ({
            client_key: `x402_0x${String(i).padStart(2, '0')}abcdef1234567890abcdef1234567890abcdef`,
            paid_requests: 20 - i,
          })),
        },
        unique_user_agents: {
          count: 16,
          top: Array.from({ length: 16 }, (_, i) => ({
            user_agent: `Mozilla/5.0 (compatible; RelicitaCrawler-${String(i).padStart(2, '0')}/2.4; +https://relicita.example/bot-info)`,
            requests: 25 - i,
          })),
        },
        top_requested: {
          cpvs: Array.from({ length: 14 }, (_, i) => ({ cpv: `722000${String(i).padStart(2, '0')}`, requests: 30 - i })),
          buyers: Array.from({ length: 14 }, (_, i) => ({ buyer: `Ayuntamiento de Ejemplo Largo Numero ${String(i).padStart(2, '0')} Contratacion Publica`, requests: 30 - i })),
          companies: Array.from({ length: 14 }, (_, i) => ({ company: `Consultora Tecnologica Iberica de Servicios Publicos SL ${String(i).padStart(2, '0')}`, requests: 30 - i })),
        },
      },
    };

    dom.window.fetch = (async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith('/v1/stats/recent')) {
        return jsonResponse({ data: Array.from({ length: 25 }, (_, i) => recentRow(i)) });
      }
      if (u.startsWith('/v1/stats/demo')) {
        return jsonResponse({
          data: {
            by_status: { new: 16, contacted: 0, used: 0, paid: 0 },
            requests: Array.from({ length: 16 }, (_, i) => ({
              id: i + 1,
              email: `lead${String(i).padStart(2, '0')}@company.es`,
              channel: 'radar',
              source_url: longUrl('https://relicita.com', i),
              status: 'new',
              created_at: '2026-12-03T10:00:00.000Z',
              converted: false,
            })),
          },
        });
      }
      if (u.startsWith('/v1/stats/payments')) {
        return jsonResponse({
          data: {
            attempts: Array.from({ length: 22 }, (_, i) => ({
              ts: '2026-12-03T14:20:00.000Z',
              kind: 'failure',
              endpoint: longUrl('/v1/research', i),
              method: 'POST',
              status: 402,
              error: 'verify_failed',
              paid: false,
              client_key: `client_${String(i).padStart(2, '0')}`,
              source: 'mcp',
            })),
          },
        });
      }
      if (u.startsWith('/v1/stats/readiness')) {
        return jsonResponse({ data: { features: { creem: 'disabled', digest: 'disabled', trial: 'disabled' }, migrations: { all_applied: true, pending: [] } } });
      }
      if (u.startsWith('/v1/stats')) {
        return jsonResponse(denseStats);
      }
      throw new Error('unexpected fetch: ' + u);
    }) as typeof fetch;

    dom.window.sessionStorage.setItem('licita_operator_key', 'pager-test-key');
    dom.window.eval(scriptSource(html));

    const doc = dom.window.document;
    await waitFor(() => (doc.getElementById('pager-zero-result-ep')?.textContent ?? '').includes('Page 1 of 2'));

    // 1. Data Quality: zero-result endpoints & crawler backlog are paginated
    expect(doc.querySelectorAll('#zero-result-by-endpoint tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-zero-result-ep')?.textContent).toContain('Showing 1');
    expect(doc.getElementById('pager-zero-result-ep')?.textContent).toContain('of 17');
    expect(doc.querySelectorAll('#zero-result tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-zero-result')?.textContent).toContain('Page 1 of 3');

    // Advance zero-result-by-endpoint to page 2 -> shows remaining 7 rows, does NOT affect recent activity page!
    doc.querySelector<HTMLButtonElement>('#pager-zero-result-ep button[aria-label="Next page"]')?.click();
    await waitFor(() => (doc.getElementById('pager-zero-result-ep')?.textContent ?? '').includes('Page 2 of 2'));
    expect(doc.querySelectorAll('#zero-result-by-endpoint tbody tr').length).toBe(7);
    expect(doc.getElementById('pager-recent')?.textContent).toContain('Page 1 of 3');

    // 2. Page-size selector on zero-result crawler backlog: switch 10 -> 25 shows all 23 rows and keeps selector visible
    const sizeSelect = doc.querySelector<HTMLSelectElement>('#pager-zero-result select[data-page-size-target="zero-result"]');
    expect(sizeSelect).not.toBeNull();
    if (sizeSelect) {
      sizeSelect.value = '25';
      sizeSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    }
    await waitFor(() => doc.querySelectorAll('#zero-result tbody tr').length === 23);
    expect(doc.querySelector('#pager-zero-result select[data-page-size-target="zero-result"]')).not.toBeNull();

    // 3. Acquisition: web traffic paths, referrers, and leads all paginated independently
    expect(doc.querySelectorAll('#web-traffic-paths tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-web-paths')?.textContent).toContain('Page 1 of 3');
    expect(doc.querySelectorAll('#web-traffic-referrers tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-web-referrers')?.textContent).toContain('Page 1 of 2');
    expect(doc.querySelectorAll('#leads tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-leads')?.textContent).toContain('Page 1 of 2');

    // 4. Overview endpoints & Revenue economics + attempts paginated independently
    expect(doc.querySelectorAll('#by-endpoint .endpoint-bar').length).toBe(10);
    expect(doc.getElementById('pager-endpoints')?.textContent).toContain('Page 1 of 3');
    expect(doc.querySelectorAll('#endpoint-economics tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-economics')?.textContent).toContain('Page 1 of 3');
    expect(doc.querySelectorAll('#payment-attempts tbody tr').length).toBe(10);
    expect(doc.getElementById('pager-attempts')?.textContent).toContain('Page 1 of 3');

    // Advancing payment attempts to page 2 does NOT change recent activity page
    doc.querySelector<HTMLButtonElement>('#pager-attempts button[aria-label="Next page"]')?.click();
    await waitFor(() => (doc.getElementById('pager-attempts')?.textContent ?? '').includes('Page 2 of 3'));
    expect(doc.getElementById('pager-recent')?.textContent).toContain('Page 1 of 3');

    // 5. Usage & Radar tables paginated
    expect(doc.querySelectorAll('#repeat-clients tbody tr').length).toBe(10);
    expect(doc.querySelectorAll('#user-agents tbody tr').length).toBe(10);
    expect(doc.querySelectorAll('#top-cpvs tbody tr').length).toBe(10);
    expect(doc.querySelectorAll('#top-buyers tbody tr').length).toBe(10);
    expect(doc.querySelectorAll('#top-companies tbody tr').length).toBe(10);

    // 6. Long URL cell has full title attribute + keyboard-accessible expand toggle that does NOT open inspector
    const longCellWrap = doc.querySelector<HTMLElement>('#zero-result-by-endpoint .cell-url-wrap');
    expect(longCellWrap).not.toBeNull();
    const codeEl = longCellWrap?.querySelector('.cell-url-text');
    expect(codeEl?.getAttribute('title')).toContain('/v1/awards/licitaciones/expediente-2026-cpv-72200000-lote-');
    const expandBtn = longCellWrap?.querySelector<HTMLButtonElement>('button[data-expand-cell]');
    expect(expandBtn).not.toBeNull();
    expect(expandBtn?.getAttribute('aria-expanded')).toBe('false');
    expandBtn?.click();
    expect(longCellWrap?.classList.contains('is-expanded')).toBe(true);
    expect(expandBtn?.getAttribute('aria-expanded')).toBe('true');
    // Expanding the URL cell must NOT open the Anomaly Inspector drawer
    expect(doc.getElementById('anomaly-inspector')?.hidden).toBe(true);

    // 7. Reveal emails toggles both #leads and #pager-leads together
    const leadsEl = doc.getElementById('leads');
    const pagerLeadsEl = doc.getElementById('pager-leads');
    expect(leadsEl?.hidden).toBe(true);
    expect(pagerLeadsEl?.hidden).toBe(true);
    doc.getElementById('open-details')?.click();
    expect(leadsEl?.hidden).toBe(false);
    expect(pagerLeadsEl?.hidden).toBe(false);
    doc.getElementById('open-details')?.click();
    expect(leadsEl?.hidden).toBe(true);
    expect(pagerLeadsEl?.hidden).toBe(true);
  });

  it('hides pagination controls cleanly on empty and short (<=10) lists', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
    await app.close();

    const dom = new JSDOM(html, {
      url: 'http://localhost:3838/dashboard?view=data-quality',
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    });
    openWindows.push(dom.window);

    dom.window.fetch = (async (url: string | URL) => {
      const u = String(url);
      if (u.startsWith('/v1/stats/recent')) return jsonResponse({ data: [] });
      if (u.startsWith('/v1/stats/demo')) return jsonResponse({ data: { requests: [], by_status: {} } });
      if (u.startsWith('/v1/stats/payments')) return jsonResponse({ data: { attempts: [] } });
      if (u.startsWith('/v1/stats/readiness')) {
        return jsonResponse({ data: { features: { creem: 'disabled', digest: 'disabled', trial: 'disabled' }, migrations: { all_applied: true, pending: [] } } });
      }
      if (u.startsWith('/v1/stats')) {
        return jsonResponse({
          data: {
            ...statsEnvelope().data,
            requests_by_endpoint: [{ endpoint: 'GET /v1/search', requests: 3, paid_requests: 0 }],
            zero_result_queries: { count: 0, rate: 0, top: [] },
            zero_result_by_endpoint: [],
            web_traffic: { page_views: 0, page_views_by_path: [], api_requests: 0, mcp_requests: 0, referrers: [] },
          },
        });
      }
      throw new Error('unexpected fetch: ' + u);
    }) as typeof fetch;

    dom.window.sessionStorage.setItem('licita_operator_key', 'pager-test-key');
    dom.window.eval(scriptSource(html));

    const doc = dom.window.document;
    await waitFor(() => (doc.getElementById('load-state')?.textContent ?? '') === 'Data loaded');

    for (const pagerId of [
      'pager-endpoints',
      'pager-recent',
      'pager-attempts',
      'pager-failures',
      'pager-web-paths',
      'pager-web-referrers',
      'pager-leads',
      'pager-zero-result',
      'pager-zero-result-ep',
      'pager-economics',
    ]) {
      expect(doc.getElementById(pagerId)?.textContent?.trim()).toBe('');
    }
    expect(doc.getElementById('zero-result')?.textContent).toContain('None.');
    expect(doc.getElementById('recent')?.textContent).toContain('No requests match');
  });
});