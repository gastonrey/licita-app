// registerDashboard(app) — EU Tenders AI operator console at GET /dashboard.
// GET /stats and GET /operator are same-origin 302 aliases. The page
// authenticates with OPERATOR_KEY (stored in sessionStorage only) and polls
// /v1/stats*, never linked from the public NAV or /llms.txt.

import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import { renderDashboardHtml } from './dashboard/shell.js';

const PAGE = renderDashboardHtml('Dashboard — EU Tenders AI (operator)');
const DEMO_PAGE = renderDashboardHtml('Demo pipeline — EU Tenders AI (operator)');

const CONSOLE_QUERY_KEYS = [
  'from',
  'to',
  'day',
  'page',
  'detail',
  'inspect',
  'recent_endpoint',
  'recent_source',
  'recent_paid',
  'recent_status',
  'internal',
] as const;

function consoleQueryValue(value: string | null): string {
  if (!value) return '';
  // Control characters would split a Location header. The operator key is
  // never copied: it lives in sessionStorage, which a same-origin redirect keeps.
  return value.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 200);
}

/** One same-origin hop to the dashboard document. `defaultView` fills a missing view. */
function consoleRedirectTarget(rawUrl: string, defaultView: 'overview' | null): string {
  const query = rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '';
  const incoming = new URLSearchParams(query);
  const params = new URLSearchParams();
  const view = consoleQueryValue(incoming.get('view'));
  const tab = consoleQueryValue(incoming.get('tab'));
  if (view) params.set('view', view);
  else if (tab) params.set('tab', tab);
  else if (defaultView) params.set('view', defaultView);
  for (const key of CONSOLE_QUERY_KEYS) {
    const value = consoleQueryValue(incoming.get(key));
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `/dashboard?${qs}` : '/dashboard';
}

/** Register the operator traffic dashboard at GET /dashboard. Not in the public NAV. */
export function registerDashboard(app: FastifyInstance, _config: AppConfig): void {
  // 302, not 301: a cached permanent redirect is how a bad target becomes a loop.
  // The document itself never redirects, so this hop cannot cycle.
  app.get('/stats', async (req, reply) => reply.redirect(consoleRedirectTarget(req.url, 'overview'), 302));
  app.get('/stats/', async (req, reply) => reply.redirect(consoleRedirectTarget(req.url, 'overview'), 302));
  app.get('/operator', async (req, reply) => reply.redirect(consoleRedirectTarget(req.url, null), 302));
  app.get('/operator/', async (req, reply) => reply.redirect(consoleRedirectTarget(req.url, null), 302));
  app.get('/dashboard', async (_req, reply) => reply.type('text/html; charset=utf-8').send(PAGE));
  app.get('/dashboard/demo', async (_req, reply) => reply.type('text/html; charset=utf-8').send(DEMO_PAGE));
}
