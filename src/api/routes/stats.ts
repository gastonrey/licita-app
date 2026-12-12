// GET /v1/stats — operator-only observability aggregates (SPEC §5/§9, P0.7).
// One JSON document answering the agent-native experiment questions:
// requests, unique clients/agents, endpoint + source usage, queries, zero-result
// queries, payment-required responses, payments, revenue, repeat clients,
// top-searched CPVs/buyers/companies, failed requests, data gaps.

import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { envelope, HttpError, type RouteCtx } from './common.js';
import { validate } from './common.js';
import { z } from 'zod';

export function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.getUTCFullYear() === Number(value.slice(0, 4))
    && date.getUTCMonth() + 1 === Number(value.slice(5, 7))
    && date.getUTCDate() === Number(value.slice(8, 10));
}

const calendarDate = z.string().refine(isValidCalendarDate, 'invalid calendar date');
export const statsQuerySchema = z.object({
  from: calendarDate.optional(),
  to: calendarDate.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, { message: 'from must be on or before to', path: ['to'] });
export const statsQueryValidation = validate(statsQuerySchema, 'query');

/**
 * Constant-time key comparison: both sides are SHA-256 hashed first (which
 * normalizes length, so timingSafeEqual never early-exits on length mismatch
 * and the digest comparison does not leak key length or content timing).
 */
function operatorKeyMatches(presented: string, expected: string): boolean {
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Requires header x-operator-key === config.operatorKey, else 401 error envelope.
 * This stays a JSON 401 with no Location header. The dashboard fetch follows
 * redirects, and a bounce to /stats or /dashboard would cycle with the HTML
 * alias. Browser entry is GET /stats → /dashboard, not this middleware.
 */
export function statsAuth(operatorKey: string): preHandlerHookHandler {
  return async (req) => {
    const key = req.headers['x-operator-key'];
    if (typeof key !== 'string' || !operatorKeyMatches(key, operatorKey)) {
      throw new HttpError(
        401,
        'invalid_query',
        'Missing or invalid x-operator-key header',
        'Operator only: set header x-operator-key to the OPERATOR_KEY value.',
      );
    }
  };
}

const UNIQUE_CLIENTS_SQL = `SELECT count(DISTINCT client_key)::int AS n FROM request_logs WHERE client_key IS NOT NULL`;
// Charge facts (migration 014): a row carries the route's list price
// (price_usd) and the rail that charged it (payment_provider). Legacy rows
// written before 014 have both NULL; for them the paid flag is the only
// signal, so it is used as the fallback in both counters.
// SUM(CASE ...) rather than FILTER (WHERE a OR b): pg-mem mis-evaluates a
// mixed OR predicate inside FILTER, and both shapes run on real PostgreSQL.
// A refunded charge is money we gave back: it never counts as collected.
const CHARGED_CASE = `CASE WHEN refunded THEN 0 WHEN payment_provider IS NOT NULL THEN 1 WHEN price_usd IS NULL AND paid THEN 1 ELSE 0 END`;
const PRICED_CASE = `CASE WHEN price_usd > 0 THEN 1 WHEN price_usd IS NULL AND paid THEN 1 ELSE 0 END`;
const BY_ENDPOINT_SQL = `
SELECT endpoint, count(*)::int AS requests,
       count(*) FILTER (WHERE paid)::int AS paid_requests,
       sum(${PRICED_CASE})::int AS paid_endpoint_requests,
       sum(${CHARGED_CASE})::int AS charged_requests
FROM request_logs
GROUP BY endpoint ORDER BY requests DESC, endpoint
`;
const BY_SOURCE_SQL = `
SELECT source, count(*)::int AS requests
FROM request_logs GROUP BY source ORDER BY requests DESC, source
`;
const DAILY_TRAFFIC_SQL = `
SELECT ts, paid, source, price_usd, payment_provider, refunded
FROM request_logs ORDER BY ts
`;
const ZERO_RESULT_SQL = `
SELECT sum(CASE WHEN zero_result THEN 1 ELSE 0 END)::int AS zero_result_count,
       count(*)::int AS total
FROM request_logs
`;
const PAYMENT_REQUIRED_SQL = `
SELECT count(*)::int AS n FROM request_logs WHERE status = 402 OR error = 'payment_required'
`;
const PAYMENTS_SQL = `
SELECT status, count(*)::int AS n, coalesce(sum(amount_usd), 0) AS amount
FROM payments GROUP BY status ORDER BY status
`;
// Payment health: granular failure reasons from request_logs.error.
// These values are set by pay/middleware.ts via paymentFailureKind.
// 'verify_failed'       — proof rejected by x402 verify (bad sig, expired, replay)
// 'facilitator_unavailable' — x402 facilitator/RPC unreachable/timeout
// 'payment_required'    — no proof header sent at all
// The requests table is authoritative for 402/error counts; payments.settled
// is authoritative for on-chain settlement revenue.
const PAYMENT_HEALTH_ERROR_SQL = `
SELECT error, count(*)::int AS n
FROM request_logs
WHERE error IN ('verify_failed','facilitator_unavailable','payment_required')
GROUP BY error ORDER BY n DESC
`;
const PAYMENT_HEALTH_RECENT_FAILURES_SQL = `
SELECT ts, endpoint, method, status, error, paid
FROM request_logs
WHERE error IN ('verify_failed','facilitator_unavailable','payment_required')
ORDER BY ts DESC LIMIT 10
`;
// Distinct payers: settled x402 rows carry payer_address; dev/credit rows
// never set it, so payers counts real money agents only.
const PAYMENTS_PAYERS_SQL = `
SELECT count(DISTINCT payer_address)::int AS n
FROM payments WHERE payer_address IS NOT NULL
`;
const PAYMENTS_BY_NETWORK_SQL = `
SELECT provider, coalesce(network, provider) AS network,
       count(*)::int AS n, coalesce(sum(amount_usd), 0) AS amount
FROM payments GROUP BY provider, network
`;
// A repeat client is one that was actually charged on >= 2 calls. Legacy rows
// (price_usd/payment_provider NULL) fall back to the paid flag.
const REPEAT_CLIENTS_SQL = `
SELECT client_key, count(*)::int AS charged_requests
FROM request_logs WHERE refunded = false AND (payment_provider IS NOT NULL OR (price_usd IS NULL AND paid))
GROUP BY client_key HAVING count(*) >= 2
ORDER BY charged_requests DESC, client_key LIMIT 10
`;
const TOP_FIELD_SQL = (col: 'cpv' | 'buyer' | 'company') => `
SELECT ${col} AS value, count(*)::int AS n
FROM request_logs WHERE ${col} IS NOT NULL
GROUP BY ${col} ORDER BY n DESC, ${col} LIMIT 10
`;
const TOP_SEARCHES_SQL = `
SELECT q, count(*)::int AS n
FROM request_logs WHERE q IS NOT NULL
GROUP BY q ORDER BY n DESC, q LIMIT 10
`;
// Zero-result queries: what clients search that the index cannot answer. These
// are the concrete data gaps the crawler should fill next, surfaced operator-side.
const TOP_ZERO_RESULT_SQL = `
SELECT q, count(*)::int AS n
FROM request_logs WHERE q IS NOT NULL AND zero_result
GROUP BY q ORDER BY n DESC, q LIMIT 10
`;
const UNIQUE_USER_AGENTS_SQL = `
SELECT count(DISTINCT user_agent)::int AS n FROM request_logs WHERE user_agent IS NOT NULL
`;
const TOP_USER_AGENTS_SQL = `
SELECT user_agent, count(*)::int AS n
FROM request_logs WHERE user_agent IS NOT NULL
GROUP BY user_agent ORDER BY n DESC, user_agent LIMIT 10
`;
// MCP discovery: handshake rows (mcp:initialize / mcp:tools/list) written by
// logMcpHandshake, plus tool-call rows (mcp:<tool>). Distinct client_key per
// source answers "how many agents discovered the server" vs "how many paid".
// CASE WHEN (not FILTER) keeps the query pg-mem-compatible in tests.
const MCP_DISCOVERY_SQL = `
SELECT
  sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:initialize' THEN 1 ELSE 0 END)::int AS initialize_count,
  sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:tools/list' THEN 1 ELSE 0 END)::int AS tools_list_count,
  count(DISTINCT CASE WHEN source = 'mcp' THEN client_key END)::int AS mcp_clients,
  count(DISTINCT CASE WHEN source = 'mcp' AND endpoint IN ('mcp:initialize', 'mcp:tools/list')
                      AND status = 200 AND paid = false THEN client_key END)::int AS discovered_clients
FROM request_logs
`;
const MCP_HANDSHAKES_BY_UA_SQL = `
SELECT user_agent, count(*)::int AS n
FROM request_logs
WHERE source = 'mcp' AND (endpoint = 'mcp:initialize' OR endpoint = 'mcp:tools/list')
GROUP BY user_agent ORDER BY n DESC, user_agent LIMIT 10
`;
const FAILED_SQL = `SELECT count(*)::int AS n FROM request_logs WHERE status >= 400 OR error IS NOT NULL`;
const FAILED_RATE_SQL = `
SELECT sum(CASE WHEN status >= 400 OR error IS NOT NULL THEN 1 ELSE 0 END)::int AS failed,
       count(*)::int AS total
FROM request_logs
`;
const NULL_RATES_SQL = `
SELECT
  count(*)::int AS awards_total,
  count(*) FILTER (WHERE value IS NULL)::int AS value_null,
  count(*) FILTER (WHERE winner_company_id IS NULL)::int AS winner_null
FROM awards
`;

// --- growth (P0.8): agent-funnel + North Star metric ---------------------------
// x402 payments are the only rows with payer_address (status 'settled'); dev rows
// carry status 'success' and no payer, so every payer metric is scoped to x402.
// CASE WHEN (not FILTER) keeps the queries pg-mem-portable in tests, and "last 7
// days" uses now() - interval '7 days' because pg-mem cannot cast `date` to
// `timestamptz` (CURRENT_DATE - 7 would throw there). LIKE avoids backslash
// escapes (pg-mem does not honor `\_`).
const GROWTH_PAYERS_SQL = `
SELECT
  count(DISTINCT payer_address)::int AS paid_agents,
  count(DISTINCT CASE WHEN created_at >= (now() - interval '7 days') THEN payer_address END)::int AS weekly_active,
  coalesce(sum(CASE WHEN status = 'settled' THEN amount_usd ELSE 0 END), 0) AS settled_revenue
FROM payments
WHERE payer_address IS NOT NULL
`;
// Per-payer payment timestamps (ascending). First/second-payment milestones,
// repeat detection (>=2 payments) and the 1st->2nd gap are derived from this
// grouped fetch in TS: pg-mem ignores `HAVING count(*) >= 2`, and the pure-SQL
// "min over payments after the payer's first" self-join adds portability risk
// for no gain. The aggregates above stay in SQL.
const GROWTH_PAYER_TIMELINE_SQL = `
SELECT payer_address, created_at
FROM payments
WHERE payer_address IS NOT NULL
ORDER BY payer_address, created_at
`;
// Paid-agent call volume: match request_logs.client_key = 'x402_' || payer_address.
// An IN subquery (not a join) so a payer with N payments never multiplies the
// call count, and no outer-alias reference (pg-mem cannot see correlated
// EXISTS/join aliases). CASE WHEN (not FILTER) keeps it pg-mem-portable.
const GROWTH_CALLS_SQL = `
SELECT
  count(*)::int AS calls,
  count(DISTINCT client_key)::int AS agents
FROM request_logs
WHERE client_key IN (
  SELECT 'x402_' || payer_address
  FROM payments
  WHERE payer_address IS NOT NULL
)
`;
// REST endpoints are logged with a method prefix ('GET /v1/demo',
// 'POST /v1/research'); the suffix match also covers the bare '/v1/demo'
// spelling. discovered/queried are both distinct client_key per the spec's own
// definitions; the funnel stages are kept as numbers only (the dashboard
// renders them via source_labels).
const GROWTH_FUNNEL_SQL = `
SELECT
  count(DISTINCT client_key)::int AS discovered,
  count(DISTINCT client_key)::int AS queried,
  sum(CASE WHEN endpoint LIKE '%/v1/demo' AND source = 'rest' THEN 1 ELSE 0 END)::int AS demo,
  sum(CASE WHEN endpoint LIKE '%/v1/research' THEN 1 ELSE 0 END)::int AS research_calls,
  sum(CASE WHEN endpoint LIKE '%/v1/research' AND payment_provider IS NOT NULL THEN 1
           WHEN endpoint LIKE '%/v1/research' AND price_usd IS NULL AND paid THEN 1
           ELSE 0 END)::int AS research_charged
FROM request_logs
`;
const GROWTH_FUNNEL_LABELS = ['discovered', 'initialized', 'queried', 'demo', 'paid', 'repeated', 'revenue'] as const;

// GET /v1/stats/recent — operator-only raw request-log feed for the operator
// dashboard. Returns the newest rows first; the dashboard re-polls it on a timer.
const RECENT_SQL = `
SELECT ts, client_key, endpoint, method, status, latency_ms, paid, source,
       user_agent, q, cpv, buyer, company, error, price_usd, payment_provider, refunded
FROM request_logs
ORDER BY ts DESC
LIMIT $1
`;

const EMPTY_DEMO = { rows: [] as Record<string, unknown>[] };

// GET /v1/stats/payments — operator-only payment-attempt feed. Successes live in
// `payments` (inserted only on settlement/debit: amount, provider, status,
// payer, tx, network) and failures live in `request_logs` (error IN the three
// payment_failure_kind values set by pay/middleware.ts). The handler merges both
// newest-first so the operator sees EVERY attempt, not just health aggregates.
const PAYMENT_ATTEMPTS_SUCCESS_SQL = `
SELECT created_at AS ts, endpoint, amount_usd, provider, status, payer_address, tx_hash, network
FROM payments
ORDER BY created_at DESC
LIMIT $1
`;
const PAYMENT_ATTEMPTS_FAILURE_SQL = `
SELECT ts, endpoint, method, status, error, paid, client_key, source
FROM request_logs
WHERE error IN ('verify_failed','facilitator_unavailable','payment_required')
ORDER BY ts DESC
LIMIT $1
`;
async function optionalQuery(db: RouteCtx['db'], sql: string, values: unknown[] = []) {
  try { const result = await db.query(sql, values); return { rows: result.rows, missing: false }; }
  catch { return { ...EMPTY_DEMO, missing: true }; }
}

function rate(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 10000) / 10000 : null;
}

/** Host of a Referer header value; '(direct)' for missing/unparseable values.
 *  PII-safe: only the hostname is kept, never the full URL or query string. */
export function refererHost(referer: unknown): string {
  if (referer === null || referer === undefined) return '(direct)';
  const s = String(referer).trim();
  if (s.length === 0) return '(direct)';
  try {
    const host = new URL(s).hostname;
    return host.length > 0 ? host : '(direct)';
  } catch {
    return '(direct)';
  }
}

/** ?limit= — default 50, clamped to [1, 200]; anything invalid falls back to 50. */
export function parseRecentLimit(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) return 50;
  return Math.min(n, 200);
}

export function statsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const db = ctx.db;
    const query = (req.query ?? {}) as { from?: string; to?: string };
    const rangeValues: Date[] = [];
    let range = '';
    if (query.from || query.to) {
      const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : new Date(0);
      const to = query.to ? new Date(`${query.to}T00:00:00.000Z`) : new Date('9999-12-31T00:00:00.000Z');
      to.setUTCDate(to.getUTCDate() + 1);
      rangeValues.push(from, to);
      range = ' WHERE created_at >= $1 AND created_at < $2';
    }
    const scope = (sql: string, table: 'request_logs' | 'payments', column: 'ts' | 'created_at') => {
      if (!range) return sql;
      const condition = `${column} >= $1 AND ${column} < $2`;
      return sql.includes(`FROM ${table} WHERE`)
        ? sql.replace(`FROM ${table} WHERE`, `FROM ${table} WHERE ${condition} AND`)
        : sql.replace(`FROM ${table}`, `FROM ${table} WHERE ${condition}`);
    };
    const requestSql = (sql: string) => scope(sql, 'request_logs', 'ts');
    const paymentSql = (sql: string) => scope(sql, 'payments', 'created_at');
    const growthPayersSql = range ? `${GROWTH_PAYERS_SQL} AND created_at >= $1 AND created_at < $2` : GROWTH_PAYERS_SQL;
    const growthTimelineSql = range ? `${GROWTH_PAYER_TIMELINE_SQL.replace('WHERE payer_address IS NOT NULL', 'WHERE payer_address IS NOT NULL AND created_at >= $1 AND created_at < $2')}` : GROWTH_PAYER_TIMELINE_SQL;
    const growthCallsSql = range ? `${GROWTH_CALLS_SQL.replace('WHERE client_key IN', 'WHERE ts >= $1 AND ts < $2 AND client_key IN').replace('WHERE payer_address IS NOT NULL', 'WHERE payer_address IS NOT NULL AND created_at >= $1 AND created_at < $2')}` : GROWTH_CALLS_SQL;
    const growthFunnelSql = range ? `${GROWTH_FUNNEL_SQL.replace('FROM request_logs', 'FROM request_logs WHERE ts >= $1 AND ts < $2')}` : GROWTH_FUNNEL_SQL;
    const mcpDiscoverySql = range ? `${MCP_DISCOVERY_SQL} WHERE ts >= $1 AND ts < $2` : MCP_DISCOVERY_SQL;
    const mcpHandshakesSql = range ? `${MCP_HANDSHAKES_BY_UA_SQL.replace('GROUP BY user_agent', 'AND ts >= $1 AND ts < $2 GROUP BY user_agent')}` : MCP_HANDSHAKES_BY_UA_SQL;
    const growthArgs = rangeValues;
    const [
      clients,
      byEndpoint,
      bySource,
      dailyTraffic,
      zeroResult,
      paymentRequired,
      payments,
      paymentsPayers,
      paymentsByNetwork,
      repeatClients,
      topCpv,
      topBuyer,
      topCompany,
      topSearches,
      topZeroQueries,
      uniqueUserAgents,
      topUserAgents,
      mcpDiscovery,
      mcpHandshakesByUa,
      failed,
      failedRate,
      nullRates,
      growthPayers,
      growthTimeline,
      growthCalls,
      growthFunnel,
    ] = await Promise.all([
       db.query(requestSql(UNIQUE_CLIENTS_SQL), rangeValues),
       db.query(requestSql(BY_ENDPOINT_SQL), rangeValues),
       db.query(requestSql(BY_SOURCE_SQL), rangeValues),
       db.query(requestSql(DAILY_TRAFFIC_SQL), rangeValues),
       db.query(requestSql(ZERO_RESULT_SQL), rangeValues),
       db.query(requestSql(PAYMENT_REQUIRED_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_PAYERS_SQL), rangeValues),
       db.query(paymentSql(PAYMENTS_BY_NETWORK_SQL), rangeValues),
       db.query(requestSql(REPEAT_CLIENTS_SQL), rangeValues),
       db.query(requestSql(TOP_FIELD_SQL('cpv')), rangeValues),
       db.query(requestSql(TOP_FIELD_SQL('buyer')), rangeValues),
       db.query(requestSql(TOP_FIELD_SQL('company')), rangeValues),
       db.query(requestSql(TOP_SEARCHES_SQL), rangeValues),
       db.query(requestSql(TOP_ZERO_RESULT_SQL), rangeValues),
       db.query(requestSql(UNIQUE_USER_AGENTS_SQL), rangeValues),
       db.query(requestSql(TOP_USER_AGENTS_SQL), rangeValues),
       db.query(mcpDiscoverySql, range ? growthArgs : []),
       db.query(mcpHandshakesSql, range ? growthArgs : []),
       db.query(requestSql(FAILED_SQL), rangeValues),
       db.query(requestSql(FAILED_RATE_SQL), rangeValues),
      db.query(NULL_RATES_SQL),
       db.query(growthPayersSql, range ? growthArgs : []),
       db.query(growthTimelineSql, range ? growthArgs : []),
       db.query(growthCallsSql, range ? growthArgs : []),
       db.query(growthFunnelSql, range ? growthArgs : []),
    ]);

    const paymentsByStatus: Record<string, { count: number; amount_usd: number }> = {};
    let attempts = 0;
    let successes = 0;
    let revenue = 0;
    for (const r of payments.rows) {
      const status = String(r.status);
      const n = Number(r.n);
      const amount = Number(r.amount);
      paymentsByStatus[status] = { count: n, amount_usd: amount };
      // A refund is audit trail, not a new payment attempt: counting it would
      // double the attempted volume for every charge we had to give back.
      if (status !== 'refunded') attempts += n;
      if (status === 'success') {
        successes += n;
        revenue += amount;
      }
    }

    // Dashboard-facing settled metrics: by_status alone hid real revenue
    // (prod 2026-09-22: 38 settled / $2.81 while successes=0, revenue_usd=0).
    // settled* counts real money ('settled' on-chain rows); successes keeps
    // its legacy dev-mode meaning and is unchanged.
    const settledStatus = paymentsByStatus.settled ?? { count: 0, amount_usd: 0 };

    const revenueByNetwork = paymentsByNetwork.rows.map((r) => ({
      provider: String(r.provider),
      network: String(r.network),
      count: Number(r.n),
      amount_usd: Math.round(Number(r.amount) * 100) / 100,
    }));

    const paymentsBlock = {
      attempts,
      successes,
      revenue_usd: Math.round(revenue * 100) / 100,
      settled_count: settledStatus.count,
      settled_revenue_usd: Math.round(settledStatus.amount_usd * 100) / 100,
      payers: Number(paymentsPayers.rows[0]?.n ?? 0),
      by_status: paymentsByStatus,
      by_network_provider: revenueByNetwork,
    };

    const repeatRows = repeatClients.rows;
    const repeatTotal = repeatRows.reduce((s, r) => s + Number(r.charged_requests), 0);

    const nr = nullRates.rows[0] ?? { awards_total: 0, value_null: 0, winner_null: 0 };
    const awardsTotal = Number(nr.awards_total);

    const zr = zeroResult.rows[0] ?? { zero_result_count: 0, total: 0 };
    const zeroCount = Number(zr.zero_result_count);
    const zeroTotal = Number(zr.total);

    const fr = failedRate.rows[0] ?? { failed: 0, total: 0 };
    const failedCount = Number(fr.failed);
    const requestTotal = Number(fr.total);

    // Charge facts are derived in JS from the daily row fetch so pg-mem and
    // PostgreSQL agree without another FILTER-capable aggregate.
    const isChargedRow = (row: Record<string, unknown>): boolean =>
      row.refunded !== true && (row.payment_provider != null || (row.price_usd == null && Boolean(row.paid)));
    const isPricedRow = (row: Record<string, unknown>): boolean =>
      row.price_usd == null ? Boolean(row.paid) : Number(row.price_usd) > 0;
    const dailyTrafficByDate = new Map<string, { requests: number; paid_requests: number; paid_endpoint_requests: number; charged_requests: number; rest_requests: number; mcp_requests: number }>();
    for (const row of dailyTraffic.rows) {
      const date = (row.ts instanceof Date ? row.ts : new Date(String(row.ts))).toISOString().slice(0, 10);
      const current = dailyTrafficByDate.get(date) ?? { requests: 0, paid_requests: 0, paid_endpoint_requests: 0, charged_requests: 0, rest_requests: 0, mcp_requests: 0 };
      current.requests += 1;
      if (row.paid) current.paid_requests += 1;
      if (isPricedRow(row)) current.paid_endpoint_requests += 1;
      if (isChargedRow(row)) current.charged_requests += 1;
      if (row.source === 'rest') current.rest_requests += 1;
      if (row.source === 'mcp') current.mcp_requests += 1;
      dailyTrafficByDate.set(date, current);
    }

    // --- growth (P0.8): derive the agent funnel + North Star --------------------
    const gp = growthPayers.rows[0] ?? { paid_agents: 0, weekly_active: 0, settled_revenue: 0 };
    const paidAgents = Number(gp.paid_agents);
    const weeklyActivePayingAgents = Number(gp.weekly_active);
    const settledRevenue = Math.round(Number(gp.settled_revenue) * 100) / 100;

    // First/second payment milestones, repeat detection and the average 1st->2nd
    // gap, from the grouped timeline fetch (rows arrive sorted by payer,
    // created_at ascending). Repeat needs >=2 payments per payer — derived here
    // because pg-mem ignores `HAVING count(*) >= 2`.
    const timeline = new Map<string, Date[]>();
    for (const r of growthTimeline.rows) {
      const times = timeline.get(String(r.payer_address)) ?? [];
      times.push(r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at)));
      timeline.set(String(r.payer_address), times);
    }
    let repeatAgents = 0;
    let firstPayment: string | null = null;
    let secondPayment: string | null = null;
    let secondGapSum = 0;
    let secondGapCount = 0;
    for (const times of timeline.values()) {
      if (times.length === 0) continue;
      const firstMs = times[0].getTime();
      if (firstPayment === null || firstMs < Date.parse(firstPayment)) firstPayment = times[0].toISOString();
      if (times.length >= 2) {
        repeatAgents += 1;
        const secondMs = times[1].getTime();
        if (secondPayment === null || secondMs < Date.parse(secondPayment)) secondPayment = times[1].toISOString();
        secondGapSum += (secondMs - firstMs) / 86400000;
        secondGapCount += 1;
      }
    }
    const timeToSecondPurchaseDays = secondGapCount > 0 ? Math.round((secondGapSum / secondGapCount) * 10) / 10 : 0;

    const gfc = growthFunnel.rows[0] ?? { discovered: 0, queried: 0, demo: 0, research_calls: 0, research_charged: 0 };
    const researchCalls = Number(gfc.research_calls);
    const researchChargedCalls = Number(gfc.research_charged);
    const freeDemoCalls = Number(gfc.demo);
    const gc = growthCalls.rows[0] ?? { calls: 0, agents: 0 };

    const growth = {
      weekly_active_paying_agents: weeklyActivePayingAgents,
      paid_agents: paidAgents,
      repeat_paid_agents: repeatAgents,
      first_payment: firstPayment,
      second_payment: secondPayment,
      time_to_second_purchase_days: timeToSecondPurchaseDays,
      revenue_per_agent: paidAgents > 0 ? Math.round((settledRevenue / paidAgents) * 100) / 100 : 0,
      calls_per_agent: paidAgents > 0 ? Math.round((Number(gc.calls) / paidAgents) * 10) / 10 : 0,
      free_demo_calls: freeDemoCalls,
      research_calls: researchCalls,
      research_charged_calls: researchChargedCalls,
      research_conversion: researchCalls > 0 ? Math.round((researchChargedCalls / researchCalls) * 10000) / 10000 : 0,
      funnel: {
        discovered: Number(gfc.discovered),
        initialized: Number(mcpDiscovery.rows[0]?.initialize_count ?? 0),
        queried: Number(gfc.queried),
        demo: freeDemoCalls,
        paid: paidAgents,
        repeated: repeatAgents,
        revenue: settledRevenue,
      },
      source_labels: [...GROWTH_FUNNEL_LABELS],
    };

    const data = {
      unique_clients: Number(clients.rows[0]?.n ?? 0),
      total_requests: requestTotal,
      requests_by_endpoint: byEndpoint.rows.map((r) => ({
        endpoint: String(r.endpoint),
        requests: Number(r.requests),
        paid_requests: Number(r.paid_requests),
        paid_endpoint_requests: Number(r.paid_endpoint_requests),
        charged_requests: Number(r.charged_requests),
      })),
      requests_by_source: bySource.rows.map((r) => ({
        source: String(r.source),
        requests: Number(r.requests),
      })),
      daily_traffic: [...dailyTrafficByDate.entries()].map(([date, values]) => ({ date, ...values })),
      zero_result_queries: {
        count: zeroCount,
        rate: rate(zeroCount, zeroTotal),
        top: topZeroQueries.rows.map((r) => ({ q: String(r.q), requests: Number(r.n) })),
      },
      payment_required_responses: Number(paymentRequired.rows[0]?.n ?? 0),
      payments: paymentsBlock,
      repeat_clients: {
        count: repeatRows.length,
        charged_requests_total: repeatTotal,
        top: repeatRows.map((r) => ({
          client_key: String(r.client_key),
          charged_requests: Number(r.charged_requests),
        })),
      },
      top_searches: topSearches.rows.map((r) => ({ q: String(r.q), requests: Number(r.n) })),
      unique_user_agents: {
        count: Number(uniqueUserAgents.rows[0]?.n ?? 0),
        top: topUserAgents.rows.map((r) => ({
          user_agent: String(r.user_agent),
          requests: Number(r.n),
        })),
      },
      mcp_discovery: {
        initialize_count: Number(mcpDiscovery.rows[0]?.initialize_count ?? 0),
        tools_list_count: Number(mcpDiscovery.rows[0]?.tools_list_count ?? 0),
        mcp_clients: Number(mcpDiscovery.rows[0]?.mcp_clients ?? 0),
        discovered_clients: Number(mcpDiscovery.rows[0]?.discovered_clients ?? 0),
        top_handshake_user_agents: mcpHandshakesByUa.rows.map((r) => ({
          user_agent: String(r.user_agent),
          requests: Number(r.n),
        })),
      },
      top_requested: {
        cpvs: topCpv.rows.map((r) => ({ cpv: String(r.value), requests: Number(r.n) })),
        buyers: topBuyer.rows.map((r) => ({ buyer: String(r.value), requests: Number(r.n) })),
        companies: topCompany.rows.map((r) => ({ company: String(r.value), requests: Number(r.n) })),
      },
      failed_queries: Number(failed.rows[0]?.n ?? 0),
      failed_requests_rate: {
        count: failedCount,
        total: requestTotal,
        rate: rate(failedCount, requestTotal),
      },
      data_null_rates: {
        awards_total: awardsTotal,
        award_value_null_rate: rate(Number(nr.value_null), awardsTotal),
        award_winner_null_rate: rate(Number(nr.winner_null), awardsTotal),
      },
      growth,
      in_memory_metrics: ctx.metrics.snapshot(),
    };

    // New product-quality pillars deliberately live beside the legacy document.
    // Queries are optional for old test fixtures and pre-007 databases.
    const reqRange = range ? ' WHERE ts >= $1 AND ts < $2' : '';
    const reqArgs = rangeValues;
    const paymentHealthFilter = `error IN ('verify_failed','facilitator_unavailable','payment_required')`;
    const reqHealthRange = range ? ` WHERE ${paymentHealthFilter} AND ts >= $1 AND ts < $2` : ` WHERE ${paymentHealthFilter}`;
    const [caq, demos, statuses, economics, gaps, paymentTimeline, paidByEndpoint,
           paymentHealthErrors, paymentHealthRecent] = await Promise.all([
      optionalQuery(db, `SELECT source AS channel, count(*)::int AS requests,
        sum(CASE WHEN refunded THEN 0 WHEN payment_provider IS NOT NULL THEN 1 WHEN price_usd IS NULL AND paid THEN 1 ELSE 0 END)::int AS charged_requests,
        count(DISTINCT client_key)::int AS unique_clients FROM request_logs${reqRange} GROUP BY source ORDER BY source`, reqArgs),
      optionalQuery(db, `SELECT id,email,channel,source_url,status,created_at FROM demo_requests${range} ORDER BY id DESC LIMIT 50`, rangeValues),
      optionalQuery(db, `SELECT status,count(*)::int AS n FROM demo_requests${range} GROUP BY status`, rangeValues),
      optionalQuery(db, `SELECT endpoint,count(*)::int AS requests,
        sum(CASE WHEN paid THEN 1 ELSE 0 END)::int AS paid_requests,
        sum(${PRICED_CASE})::int AS paid_endpoint_requests,
        sum(${CHARGED_CASE})::int AS charged_requests
        FROM request_logs${reqRange} GROUP BY endpoint ORDER BY requests DESC`, reqArgs),
      optionalQuery(db, `SELECT endpoint,
        sum(CASE WHEN zero_result THEN 1 ELSE 0 END)::int AS zero_result_requests,
        count(*)::int AS total_requests FROM request_logs${reqRange}
        GROUP BY endpoint HAVING sum(CASE WHEN zero_result THEN 1 ELSE 0 END) > 0 ORDER BY endpoint`, reqArgs),
      optionalQuery(db, `SELECT payer_address,amount_usd,created_at FROM payments
        WHERE payer_address IS NOT NULL AND status = 'settled'${range ? ' AND created_at >= $1 AND created_at < $2' : ''}
        ORDER BY payer_address,created_at`, rangeValues),
       optionalQuery(db, `SELECT endpoint, sum(amount_usd) AS revenue
         FROM payments WHERE status = 'settled'${range ? ' AND created_at >= $1 AND created_at < $2' : ''} GROUP BY endpoint`, rangeValues),
       // Payment health queries — granular 402/facilitator/verify counters
       // and the newest failure rows. Scoped to the same date range as
       // request_logs when ?from/?to are present.
       optionalQuery(db, `SELECT error, count(*)::int AS n FROM request_logs${reqHealthRange} GROUP BY error ORDER BY n DESC`, reqArgs),
       optionalQuery(db, `SELECT ts, endpoint, method, status, error, paid FROM request_logs${reqHealthRange} ORDER BY ts DESC LIMIT 10`, reqArgs),
    ]);
    const byStatus: Record<string, number> = { new: 0, contacted: 0, used: 0, paid: 0 };
    for (const row of statuses.rows) if (row.status in byStatus) byStatus[String(row.status)] = Number(row.n);
    const timelineByPayer = new Map<string, Record<string, unknown>[]>();
    for (const row of paymentTimeline.rows) {
      const list = timelineByPayer.get(String(row.payer_address)) ?? [];
      list.push(row); timelineByPayer.set(String(row.payer_address), list);
    }
    let newRevenue = 0, repeatRevenue = 0, newPayments = 0, repeatPayments = 0;
    for (const rows of timelineByPayer.values()) rows.forEach((row, i) => {
      const amount = Number(row.amount_usd);
      if (i === 0) { newRevenue += amount; newPayments++; } else { repeatRevenue += amount; repeatPayments++; }
    });
    const stage = [Number((data.growth as { funnel: Record<string, unknown> }).funnel.discovered),
      Number((data.growth as { funnel: Record<string, unknown> }).funnel.initialized), Number(growthFunnel.rows[0]?.queried ?? 0),
       Object.values(byStatus).reduce((sum, count) => sum + count, 0), paidAgents, repeatAgents, settledRevenue];
    const names = GROWTH_FUNNEL_LABELS;
    const conversions = names.slice(0, -1).map((from, i) => {
      const value = rate(stage[i + 1], stage[i]);
      return { from, to: names[i + 1], rate: value, ...(value !== null && value > 1 ? { note: 'initialized counts MCP handshake rows, queried counts distinct clients — rate may exceed 1.0' } : {}) };
    });
    const demoRows = demos.rows.map((row) => ({ ...row, converted: row.status === 'paid' }));
    (data as Record<string, unknown>).caq_by_channel = caq.rows.map((r) => ({ channel: String(r.channel), requests: Number(r.requests), charged_requests: Number(r.charged_requests), unique_clients: Number(r.unique_clients) }));
    const growthObject = data.growth as unknown as Record<string, unknown>;
    // Keep the legacy funnel enumerable shape for pre-007 fixtures; once the
    // demo table exists the richer conversion series is exposed as specified.
    (data as Record<string, unknown>).growth = demos.missing
      ? growthObject
      : { ...growthObject, funnel: { ...(growthObject.funnel as Record<string, unknown>), conversions } };
    (data as Record<string, unknown>).revenue_new_vs_repeat = { new_revenue_usd: Math.round(newRevenue * 100) / 100, repeat_revenue_usd: Math.round(repeatRevenue * 100) / 100, new_payments: newPayments, repeat_payments: repeatPayments };
    (data as Record<string, unknown>).demo_pipeline = { by_status: byStatus, requests: demoRows };
    const usageByEndpoint = new Map(economics.rows.map((r) => [String(r.endpoint), {
      requests: Number(r.requests),
      paid_requests: Number(r.paid_requests),
      paid_endpoint_requests: Number(r.paid_endpoint_requests),
      charged_requests: Number(r.charged_requests),
    }]));
    const revenueByEndpoint = new Map(paidByEndpoint.rows.map((r) => [String(r.endpoint), Number(r.revenue)]));
    // Payments are authoritative for revenue. Keep payment-only endpoints so an
    // accounting event cannot disappear merely because its request log was lost;
    // with no usage, revenue_per_call is explicitly zero rather than fabricated.
    for (const endpoint of revenueByEndpoint.keys()) if (!usageByEndpoint.has(endpoint)) usageByEndpoint.set(endpoint, { requests: 0, paid_requests: 0, paid_endpoint_requests: 0, charged_requests: 0 });
    (data as Record<string, unknown>).endpoint_economics = [...usageByEndpoint.entries()].map(([endpoint, usage]) => {
      const revenue = revenueByEndpoint.get(endpoint) ?? 0;
      return {
        endpoint,
        requests: usage.requests,
        paid_requests: usage.paid_requests,
        paid_endpoint_requests: usage.paid_endpoint_requests,
        charged_requests: usage.charged_requests,
        revenue_usd: Math.round(revenue * 100) / 100,
        revenue_per_call: usage.requests ? Math.round((revenue / usage.requests) * 10000) / 10000 : 0,
        // Ratio of calls that actually took money among calls to this endpoint.
        paid_ratio: rate(usage.charged_requests, usage.requests),
        charge_ratio: rate(usage.charged_requests, usage.paid_endpoint_requests),
      };
    });
    (data as Record<string, unknown>).zero_result_by_endpoint = gaps.rows.map((r) => ({ endpoint: String(r.endpoint), zero_result_requests: Number(r.zero_result_requests), total_requests: Number(r.total_requests) }));
    // Payment health: surfaces the granular 402 / verify_failed / facilitator
    // counts alongside the on-chain settled revenue, so the operator can tell
    // "clients tried to pay and the proof was rejected" apart from "no proof
    // sent" and from "facilitator down" without reading the JSON log stream.
    const paymentHealthByError: Record<'verify_failed' | 'facilitator_unavailable' | 'payment_required', number> = {
      verify_failed: 0, facilitator_unavailable: 0, payment_required: 0,
    };
    for (const r of paymentHealthErrors.rows) {
      const key = String(r.error) as keyof typeof paymentHealthByError;
      if (key in paymentHealthByError) paymentHealthByError[key] = Number(r.n);
    }
    const settled = paymentsByStatus.settled ?? { count: 0, amount_usd: 0 };
    (data as Record<string, unknown>).payment_health = {
      settled: {
        count: settled.count,
        amount_usd: Math.round(settled.amount_usd * 100) / 100,
      },
      verify_failed: paymentHealthByError.verify_failed,
      payment_required: paymentHealthByError.payment_required,
      facilitator_unavailable: paymentHealthByError.facilitator_unavailable,
      recent_failures: paymentHealthRecent.rows.map((r) => ({
        ts: r.ts instanceof Date ? r.ts.toISOString() : String(r.ts),
        endpoint: String(r.endpoint),
        method: String(r.method),
        status: Number(r.status),
        error: String(r.error),
        paid: r.paid === true,
      })),
    };
    // Web traffic: human page views vs API vs MCP, referrers by host, and
    // demo conversion (011_web_traffic.sql). Queries use optionalQuery so
    // old test fixtures and pre-011 databases get zeroed defaults.
    const pageWhere = range ? 'ts >= $1 AND ts < $2 AND kind = \'page\'' : 'kind = \'page\'';
    const apiWhere = range ? 'ts >= $1 AND ts < $2 AND kind = \'api\'' : 'kind = \'api\'';
    const mcpWhere = range ? 'ts >= $1 AND ts < $2 AND source = \'mcp\'' : 'source = \'mcp\'';
    const demoWhere = range ? 'created_at >= $1 AND created_at < $2' : 'true';
    const [wtPageViews, wtPaths, wtApi, wtMcp, wtReferrers, wtDemos] = await Promise.all([
      optionalQuery(db, `SELECT count(*)::int AS n FROM request_logs WHERE ${pageWhere}`, rangeValues),
      optionalQuery(db, `SELECT endpoint, count(*)::int AS n FROM request_logs WHERE ${pageWhere} GROUP BY endpoint ORDER BY n DESC, endpoint LIMIT 10`, rangeValues),
      optionalQuery(db, `SELECT count(*)::int AS n FROM request_logs WHERE ${apiWhere}`, rangeValues),
      optionalQuery(db, `SELECT count(*)::int AS n FROM request_logs WHERE ${mcpWhere}`, rangeValues),
      optionalQuery(db, `SELECT referer, count(*)::int AS n FROM request_logs WHERE ${pageWhere} GROUP BY referer ORDER BY n DESC, referer`, rangeValues),
      optionalQuery(db, `SELECT count(*)::int AS n FROM demo_requests WHERE ${demoWhere}`, rangeValues),
    ]);
    const pageViewsTotal = Number(wtPageViews.rows[0]?.n ?? 0);
    const demoRequestsTotal = Number(wtDemos.rows[0]?.n ?? 0);
    const refererHostCounts = new Map<string, number>();
    for (const r of wtReferrers.rows) {
      const host = refererHost(r.referer);
      refererHostCounts.set(host, (refererHostCounts.get(host) ?? 0) + Number(r.n));
    }
    (data as Record<string, unknown>).web_traffic = {
      page_views: pageViewsTotal,
      page_views_by_path: wtPaths.rows.map((r) => ({
        path: String(r.endpoint).replace(/^GET /, ''),
        requests: Number(r.n),
      })),
      api_requests: Number(wtApi.rows[0]?.n ?? 0),
      mcp_requests: Number(wtMcp.rows[0]?.n ?? 0),
      referrers: [...refererHostCounts.entries()]
        .map(([referrer, requests]) => ({ referrer, requests }))
        .sort((a, b) => b.requests - a.requests || a.referrer.localeCompare(b.referrer))
        .slice(0, 10),
      demo_conversion: {
        page_views: pageViewsTotal,
        demo_requests: demoRequestsTotal,
        conversion_rate: pageViewsTotal > 0 ? Math.round((demoRequestsTotal / pageViewsTotal) * 100) / 100 : 0,
      },
    };

    return reply.send(envelope(req, data));
  };
}

export function demoStatsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const query = (req.query as { limit?: unknown; from?: string; to?: string } | undefined) ?? {};
    const limit = parseRecentLimit(query.limit);
    const values: unknown[] = [limit];
    const range = query.from || query.to
      ? { from: query.from ? new Date(`${query.from}T00:00:00.000Z`) : new Date(0), to: query.to ? new Date(`${query.to}T00:00:00.000Z`) : new Date('9999-12-31T00:00:00.000Z') }
      : null;
    if (range) range.to.setUTCDate(range.to.getUTCDate() + 1);
    const requestSql = range ? 'SELECT id,email,channel,source_url,status,created_at FROM demo_requests WHERE created_at >= $2 AND created_at < $3 ORDER BY id DESC LIMIT $1' : 'SELECT id,email,channel,source_url,status,created_at FROM demo_requests ORDER BY id DESC LIMIT $1';
    if (range) values.push(range.from, range.to);
    const [requests, statuses] = await Promise.all([
      ctx.db.query(requestSql, values),
      ctx.db.query(range ? 'SELECT status,count(*)::int AS n FROM demo_requests WHERE created_at >= $1 AND created_at < $2 GROUP BY status' : 'SELECT status,count(*)::int AS n FROM demo_requests GROUP BY status', range ? [range.from, range.to] : []),
    ]);
    const by_status: Record<string, number> = { new: 0, contacted: 0, used: 0, paid: 0 };
    for (const row of statuses.rows) if (row.status in by_status) by_status[String(row.status)] = Number(row.n);
    return reply.send(envelope(req, { requests: requests.rows, by_status }));
  };
}

/** GET /v1/stats/recent — newest request_logs rows (free, operator-only auth). */
export function recentStatsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const query = (req.query as { limit?: unknown; from?: string; to?: string } | undefined) ?? {};
    const limit = parseRecentLimit(query.limit);
    const values: unknown[] = [limit];
    let sql = RECENT_SQL;
    if (query.from || query.to) {
      const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : new Date(0);
      const to = query.to ? new Date(`${query.to}T00:00:00.000Z`) : new Date('9999-12-31T00:00:00.000Z');
      to.setUTCDate(to.getUTCDate() + 1);
      sql = RECENT_SQL.replace('ORDER BY', 'WHERE ts >= $2 AND ts < $3 ORDER BY');
      values.push(from, to);
    }
    const { rows } = await ctx.db.query(sql, values);
    return reply.send(envelope(req, rows));
  };
}

/** GET /v1/stats/payments — newest payment attempts (free, operator-only auth). */
export function paymentsStatsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const query = (req.query as { limit?: unknown; from?: string; to?: string } | undefined) ?? {};
    const limit = parseRecentLimit(query.limit);
    const values: unknown[] = [limit];
    let successSql = PAYMENT_ATTEMPTS_SUCCESS_SQL;
    let failureSql = PAYMENT_ATTEMPTS_FAILURE_SQL;
    if (query.from || query.to) {
      const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : new Date(0);
      const to = query.to ? new Date(`${query.to}T00:00:00.000Z`) : new Date('9999-12-31T00:00:00.000Z');
      to.setUTCDate(to.getUTCDate() + 1);
      successSql = successSql.replace('ORDER BY', 'WHERE created_at >= $2 AND created_at < $3 ORDER BY');
      failureSql = failureSql.replace('ORDER BY', 'AND ts >= $2 AND ts < $3 ORDER BY');
      values.push(from, to);
    }
    const [payments, failures] = await Promise.all([
      ctx.db.query(successSql, values),
      ctx.db.query(failureSql, values),
    ]);
    const attempts = [
      ...payments.rows.map((r) => ({
        ts: r.ts instanceof Date ? r.ts.toISOString() : String(r.ts),
        kind: 'payment' as const,
        endpoint: String(r.endpoint),
        provider: String(r.provider),
        status: String(r.status),
        amount_usd: Number(r.amount_usd),
        payer_address: r.payer_address == null ? null : String(r.payer_address),
        tx_hash: r.tx_hash == null ? null : String(r.tx_hash),
        network: r.network == null ? null : String(r.network),
      })),
      ...failures.rows.map((r) => ({
        ts: r.ts instanceof Date ? r.ts.toISOString() : String(r.ts),
        kind: 'failure' as const,
        endpoint: String(r.endpoint),
        method: r.method == null ? null : String(r.method),
        status: Number(r.status),
        error: String(r.error),
        paid: r.paid === true,
        client_key: r.client_key == null ? null : String(r.client_key),
        source: r.source == null ? null : String(r.source),
      })),
    ].sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0)).slice(0, limit);
    return reply.send(envelope(req, { attempts }));
  };
}
