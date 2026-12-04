import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { registerDashboard } from '../../src/web/dashboard.js';
import { makeTestConfig } from './testconfig.js';

describe('dashboard 5-domain navigation & contracts', () => {
  it('renders the 5 consolidated operator domains and date-filter data URLs', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;

    for (const label of ['Overview', 'Acquisition', 'Usage & Radar', 'Revenue', 'Data Quality']) {
      expect(html).toContain(label);
    }
    for (const tab of ['overview', 'acquisition', 'usage', 'revenue', 'data-quality']) {
      expect(html).toContain(`data-tab="${tab}"`);
      expect(html).toContain(`data-tab-button="${tab}"`);
      expect(html).toContain(`id="panel-${tab}"`);
      expect(html).toContain(`aria-controls="panel-${tab}"`);
    }

    expect(html).toContain("'/v1/stats' + range");
    expect(html).toContain("fetch('/v1/stats/demo");
    expect(html).toContain("fetch('/v1/stats/payments");
    expect(html).toContain('encodeURIComponent(from)');
    expect(html).toContain('section[hidden]');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('URLSearchParams');
    expect(html).toContain('history.pushState');
    expect(html).toContain('popstate');
    expect(html).toContain('Intl.NumberFormat');
    expect(html).toContain("params.set('from', $('from').value)");
    expect(html).toContain('filter-chip');
    expect(html).toContain('Retry');
    expect(html).toContain('stale');
    expect(html).toContain('table-wrap');
    expect(html).toContain('Not available');
    expect(html).toContain('Loading…');
    expect(html).toContain('Review now');
    expect(html).toContain('href="/dashboard?view=revenue"');
    await app.close();
  });

  it('unlocks web_traffic, caq_by_channel, revenue_new_vs_repeat, and data_null_rates regions', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;

    expect(html).toContain('web_traffic');
    expect(html).toContain('caq_by_channel');
    expect(html).toContain('revenue_new_vs_repeat');
    expect(html).toContain('data_null_rates');
    expect(html).toContain('id="web-traffic-paths"');
    expect(html).toContain('id="web-traffic-referrers"');
    expect(html).toContain('id="caq-by-channel"');
    expect(html).toContain('id="revenue-split"');
    expect(html).toContain('id="data-completeness"');
    await app.close();
  });

  it('documents safe state, accessible live regions, and legacy view aliases', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Reveal emails');
    expect(html).toContain('Clear filters');
    expect(html).toContain("addEventListener('click'");
    expect(html).toContain('id="panel-overview"');
    expect(html).toContain('data-view="data-quality"');
    expect(html).toContain('normalizeView');
    await app.close();
  });

  it('serves the lead review page without gating the HTML response and keeps leadSourceCell safe', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const res = await app.inject({ method: 'GET', url: '/dashboard/demo' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.body).toContain('Demo pipeline');
    for (const field of ['Source URL', 'Created', 'Converted', 'Status: new']) {
      expect(res.body).toContain(field);
    }
    expect(res.body).toContain("fetch('/v1/stats/demo?limit=200'");
    expect(res.body).toContain('id="leads"');
    const start = res.body.indexOf('function leadSourceCell');
    const end = res.body.indexOf('function renderLeads');
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const sandbox: Record<string, unknown> = {
      URL,
      esc(value: unknown) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
      },
    };
    vm.createContext(sandbox);
    vm.runInContext(`${res.body.slice(start, end)}\nthis.leadSourceCell = leadSourceCell;`, sandbox);
    const cell = sandbox.leadSourceCell as (value: unknown) => string;
    expect(cell(null)).toBe('—');
    expect(cell('null')).toBe('—');
    expect(cell('https://eutendersai.com/dashboard/null')).toBe('—');
    expect(cell('/v1/demo/request?source=radar')).toBe('/v1/demo/request?source=radar');
    expect(cell('/v1/demo/request?source=radar')).not.toContain('href=');
    expect(cell('https://example.com/about')).toContain('href="https://example.com/about"');
    await app.close();
  });

  it('exposes each consolidated domain with its expected data regions', async () => {
    const app = Fastify({ logger: false });
    registerDashboard(app, makeTestConfig());
    const html = (await app.inject({ method: 'GET', url: '/dashboard' })).body;
    for (const [tab, marker] of [
      ['overview', 'Recent activity'],
      ['acquisition', 'Demo pipeline'],
      ['acquisition', 'Growth cohorts'],
      ['usage', 'Weekly customer radar digest'],
      ['revenue', 'Endpoint economics'],
      ['revenue', 'Payment attempts'],
      ['data-quality', 'Data gaps'],
    ]) {
      expect(html).toContain(`data-tab="${tab}"`);
      expect(html).toContain(marker);
    }
    await app.close();
  });
});
