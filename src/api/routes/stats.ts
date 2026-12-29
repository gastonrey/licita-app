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
  include_internal: z.enum(['0', '1', 'true', 'false']).optional(),
}).refine(({ from, to }) => !from || !to || from <= to, { message: 'from must be on or before to', path: ['to'] });
export const statsQueryValidation = validate(statsQuerySchema, 'query');

/** True when the operator asked to include successful /v1/stats* polls and /health probes. */
export function parseIncludeInternal(value: unknown): boolean {
  return value === true || value === '1' || value === 'true';
}

/**
 * Successful operator dashboard polls and Docker/Cloudflare health probes.
 * Failed or unauthorized attempts stay visible: they are a security signal.
 * Applied in SQL before LIMIT so a poll flood cannot hide real client rows.
 */
export const INTERNAL_TRAFFIC_EXCLUDE_SQL = `NOT (
  status >= 200 AND status < 300
  AND (
    endpoint LIKE '%/v1/stats%'
    OR endpoint LIKE '%/health'
  )
)`;

export function applyInternalTrafficFilter(sql: string, includeInternal: boolean): string {
  if (includeInternal || !/FROM request_logs\b/.test(sql)) return sql;
  if (/FROM request_logs\s+WHERE\b/.test(sql)) {
    return sql.replace(/FROM request_logs\s+WHERE\b/, `FROM request_logs WHERE ${INTERNAL_TRAFFIC_EXCLUDE_SQL} AND `);
  }
  return sql.replace(/FROM request_logs\b/, `FROM request_logs WHERE ${INTERNAL_TRAFFIC_EXCLUDE_SQL}`);
}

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

// Charge facts (migration 014): a row carries the route's list price
// (price_usd) and the rail that charged it (payment_provider). Legacy rows
// written before 014 have both NULL; for them the paid flag is the only
// signal, so it is used as the fallback in both counters.
// SUM(CASE ...) rather than FILTER (WHERE a OR b): pg-mem mis-evaluates a
// mixed OR predicate inside FILTER, and both shapes run on real PostgreSQL.
// A refunded charge is money we gave back: it never counts as collected.
const CHARGED_CASE = `CASE WHEN refunded THEN 0 WHEN payment_provider IS NOT NULL THEN 1 WHEN price_usd IS NULL AND paid THEN 1 ELSE 0 END`;
const PRICED_CASE = `CASE WHEN price_usd > 0 THEN 1 WHEN price_usd IS NULL AND paid THEN 1 ELSE 0 END`;
// One grouped pass by UTC calendar day returns daily_traffic plus every scalar
// count for the selected range (total, zero-result, payment-health, MCP,
// demo/research funnel). The old handler ran a separate scalar scan plus a raw
// all-rows daily fetch; this is one scan and a handful of result rows.
const DAILY_SCALARS_SQL = `
SELECT EXTRACT(YEAR FROM ts)::int AS y,
       EXTRACT(MONTH FROM ts)::int AS m,
       EXTRACT(DAY FROM ts)::int AS d,
       count(*)::int AS requests,
       sum(CASE WHEN paid THEN 1 ELSE 0 END)::int AS paid_requests,
       sum(${PRICED_CASE})::int AS paid_endpoint_requests,
       sum(${CHARGED_CASE})::int AS charged_requests,
       sum(CASE WHEN source = 'rest' THEN 1 ELSE 0 END)::int AS rest_requests,
       sum(CASE WHEN source = 'mcp' THEN 1 ELSE 0 END)::int AS mcp_requests,
       sum(CASE WHEN zero_result THEN 1 ELSE 0 END)::int AS zero_result_count,
       sum(CASE WHEN status = 402 OR error = 'payment_required' THEN 1 ELSE 0 END)::int AS payment_required,
       sum(CASE WHEN status >= 400 OR error IS NOT NULL THEN 1 ELSE 0 END)::int AS failed,
       sum(CASE WHEN error = 'verify_failed' THEN 1 ELSE 0 END)::int AS verify_failed,
       sum(CASE WHEN error = 'facilitator_unavailable' THEN 1 ELSE 0 END)::int AS facilitator_unavailable,
       sum(CASE WHEN error = 'payment_required' THEN 1 ELSE 0 END)::int AS error_payment_required,
       sum(CASE WHEN endpoint LIKE '%/v1/demo' AND source = 'rest' THEN 1 ELSE 0 END)::int AS demo,
       sum(CASE WHEN endpoint LIKE '%/v1/research' THEN 1 ELSE 0 END)::int AS research_calls,
       sum(CASE WHEN endpoint LIKE '%/v1/research' AND payment_provider IS NOT NULL THEN 1
                WHEN endpoint LIKE '%/v1/research' AND price_usd IS NULL AND paid THEN 1
                ELSE 0 END)::int AS research_charged
FROM request_logs
GROUP BY EXTRACT(YEAR FROM ts), EXTRACT(MONTH FROM ts), EXTRACT(DAY FROM ts)
ORDER BY EXTRACT(YEAR FROM ts), EXTRACT(MONTH FROM ts), EXTRACT(DAY FROM ts)
`;
// PostgreSQL fast path: all low-to-medium cardinality dimensions in one scan
// with GROUPING SETS + hash aggregation (measured ~4-5x cheaper than separate
// scans on large request_logs). pg-mem does not parse GROUPING SETS, so the
// handler falls back to the portable per-dimension queries below.
const MEGA_GROUPS_SQL = `
SELECT
  CASE
    WHEN GROUPING(endpoint) = 0 THEN 'endpoint'
    WHEN GROUPING(client_key) = 0 THEN 'client'
    WHEN GROUPING(user_agent) = 0 THEN 'ua'
    WHEN GROUPING(cpv) = 0 THEN 'cpv'
    WHEN GROUPING(buyer) = 0 THEN 'buyer'
    ELSE 'company'
  END AS dim,
  endpoint, source, client_key, user_agent, cpv, buyer, company, kind,
  count(*)::int AS requests,
  sum(CASE WHEN paid THEN 1 ELSE 0 END)::int AS paid_requests,
  sum(${PRICED_CASE})::int AS paid_endpoint_requests,
  sum(${CHARGED_CASE})::int AS charged_requests,
  sum(CASE WHEN zero_result THEN 1 ELSE 0 END)::int AS zero_results,
  sum(CASE WHEN status = 402 OR error = 'payment_required' THEN 1 ELSE 0 END)::int AS payment_required,
  sum(CASE WHEN status >= 400 OR error IS NOT NULL THEN 1 ELSE 0 END)::int AS failed,
  sum(CASE WHEN error = 'verify_failed' THEN 1 ELSE 0 END)::int AS verify_failed,
  sum(CASE WHEN error = 'facilitator_unavailable' THEN 1 ELSE 0 END)::int AS facilitator_unavailable,
  sum(CASE WHEN error = 'payment_required' THEN 1 ELSE 0 END)::int AS error_payment_required,
  sum(CASE WHEN endpoint LIKE '%/v1/demo' AND source = 'rest' THEN 1 ELSE 0 END)::int AS demo,
  sum(CASE WHEN endpoint LIKE '%/v1/research' THEN 1 ELSE 0 END)::int AS research_calls,
  sum(CASE WHEN endpoint LIKE '%/v1/research' AND payment_provider IS NOT NULL THEN 1
           WHEN endpoint LIKE '%/v1/research' AND price_usd IS NULL AND paid THEN 1
           ELSE 0 END)::int AS research_charged,
  sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:initialize' THEN 1 ELSE 0 END)::int AS mcp_initialize,
  sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:tools/list' THEN 1 ELSE 0 END)::int AS mcp_tools_list,
  sum(CASE WHEN source = 'mcp' AND endpoint IN ('mcp:initialize', 'mcp:tools/list')
            AND status = 200 AND paid = false THEN 1 ELSE 0 END)::int AS discovered_hits
FROM request_logs
GROUP BY GROUPING SETS (
  (kind, endpoint),
  (source, client_key),
  (source, user_agent),
  (cpv),
  (buyer),
  (company)
)
`;
const DAILY_TRAFFIC_FAST_SQL = `
SELECT EXTRACT(YEAR FROM ts)::int AS y,
       EXTRACT(MONTH FROM ts)::int AS m,
       EXTRACT(DAY FROM ts)::int AS d,
       count(*)::int AS requests,
       sum(CASE WHEN paid THEN 1 ELSE 0 END)::int AS paid_requests,
       sum(${PRICED_CASE})::int AS paid_endpoint_requests,
       sum(${CHARGED_CASE})::int AS charged_requests,
       sum(CASE WHEN source = 'rest' THEN 1 ELSE 0 END)::int AS rest_requests,
       sum(CASE WHEN source = 'mcp' THEN 1 ELSE 0 END)::int AS mcp_requests
FROM request_logs
GROUP BY EXTRACT(YEAR FROM ts), EXTRACT(MONTH FROM ts), EXTRACT(DAY FROM ts)
ORDER BY EXTRACT(YEAR FROM ts), EXTRACT(MONTH FROM ts), EXTRACT(DAY FROM ts)
`;
const PAYMENTS_SQL = `
SELECT status, count(*)::int AS n, coalesce(sum(amount_usd), 0) AS amount
FROM payments GROUP BY status ORDER BY status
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
const BY_ENDPOINT_SQL = `
SELECT endpoint, count(*)::int AS requests,
       count(*) FILTER (WHERE paid)::int AS paid_requests,
       sum(${PRICED_CASE})::int AS paid_endpoint_requests,
       sum(${CHARGED_CASE})::int AS charged_requests,
       sum(CASE WHEN zero_result THEN 1 ELSE 0 END)::int AS zero_result_count
FROM request_logs
GROUP BY endpoint ORDER BY requests DESC, endpoint
`;
// Per (source, client_key) aggregate: derives unique clients overall and per
// channel, MCP client discovery, repeat charged clients and paid-agent call
// volume in one grouped scan instead of five separate DISTINCT/GROUP queries.
const CLIENT_GROUPS_SQL = `
SELECT source, client_key,
       count(*)::int AS requests,
       sum(${CHARGED_CASE})::int AS charged_requests,
       sum(CASE WHEN source = 'mcp' AND endpoint IN ('mcp:initialize', 'mcp:tools/list')
                 AND status = 200 AND paid = false THEN 1 ELSE 0 END)::int AS discovered_hits
FROM request_logs
GROUP BY source, client_key
`;
// Per (source, user_agent) aggregate: derives unique UA count, top user agents,
// MCP handshake top UAs and initialize/tools-list counts in one scan.
const USER_AGENT_GROUPS_SQL = `
SELECT source, user_agent,
       count(*)::int AS requests,
       sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:initialize' THEN 1 ELSE 0 END)::int AS mcp_initialize,
       sum(CASE WHEN source = 'mcp' AND endpoint = 'mcp:tools/list' THEN 1 ELSE 0 END)::int AS mcp_tools_list
FROM request_logs
GROUP BY source, user_agent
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
// CASE WHEN (not FILTER) keeps the queries pg-mem-portable in tests. LIKE avoids
// backslash escapes (pg-mem does not honor `\_`).
// Per-payer payment rows (ascending) also carry amount_usd/status so the
// paid-agent aggregates, first/second-payment milestones, repeat detection and
// new-vs-repeat revenue derive from one fetch instead of three payments scans.
const GROWTH_PAYER_TIMELINE_SQL = `
SELECT payer_address, created_at, amount_usd, status
FROM payments
WHERE payer_address IS NOT NULL
ORDER BY payer_address, created_at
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

export const STATS_CACHE_TTL_MS = 30_000;
export const STATS_QUERY_CONCURRENCY = 4;

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Postgres default ASC ordering: NULLS LAST.
function compareNullableText(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compareText(a, b);
}

/** Bound how many pool connections the operator stats sweep can hold at once.
 *  Without this, 40+ concurrent queries queue ahead of tiny endpoints
 *  (/v1/stats/readiness, /v1/stats/recent, /v1/stats/demo) in the pg pool FIFO
 *  and make every dashboard fetch wait ~10s for a connection. */
function limitStatsDb(db: RouteCtx['db'], maxConcurrent: number): RouteCtx['db'] {
  let active = 0;
  const queue: Array<() => void> = [];
  const next = () => {
    while (active < maxConcurrent && queue.length > 0) {
      const start = queue.shift() as () => void;
      active += 1;
      start();
    }
  };
  const limited = {
    query: (sql: string, values: unknown[] = []) => new Promise((resolve, reject) => {
      queue.push(() => {
        let pending: Promise<unknown>;
        try {
          pending = Promise.resolve(db.query(sql, values) as unknown);
        } catch (err) {
          pending = Promise.reject(err);
        }
        pending.then(
          (result) => { active -= 1; next(); resolve(result); },
          (err) => { active -= 1; next(); reject(err); },
        );
      });
      next();
    }),
  };
  return limited as unknown as RouteCtx['db'];
}

export function defaultStatsRange(now: Date = new Date()): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10);
  return { from, to };
}

type Row = Record<string, any>;
interface QueryLike {
  rows: Row[];
  missing?: boolean;
}
interface StatsQueryResults {
  dailyScalars: QueryLike;
  byEndpoint: QueryLike;
  clientGroups: QueryLike;
  userAgentGroups: QueryLike;
  topCpv: QueryLike;
  topBuyer: QueryLike;
  topCompany: QueryLike;
  topSearches: QueryLike;
  topZeroQueries: QueryLike;
  nullRates: QueryLike;
  payments: QueryLike;
  paymentsPayers: QueryLike;
  paymentsByNetwork: QueryLike;
  growthTimeline: QueryLike;
  demos: QueryLike;
  statuses: QueryLike;
  paidByEndpoint: QueryLike;
  paymentHealthRecent: QueryLike;
  webKindEndpoints: QueryLike;
  wtReferrers: QueryLike;
}
interface StatsCacheEntry {
  snapshot?: Record<string, unknown>;
  expiresAt: number;
  promise?: Promise<Record<string, unknown>>;
}
export type StatsHandler = ((req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) & {
  warm(query: { from?: string; to?: string; include_internal?: unknown }): void;
};

function isUnsupportedFastPathError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /failed to parse|syntax error|does not exist|unimplemented/i.test(message);
}

export function statsHandler(ctx: RouteCtx): StatsHandler {
  const db = limitStatsDb(ctx.db, STATS_QUERY_CONCURRENCY);
  const cache = new Map<string, StatsCacheEntry>();
  let fastPathDisabled = false;

  const computeStats = async (query: { from?: string; to?: string; include_internal?: unknown }): Promise<Record<string, unknown>> => {
    const includeInternal = parseIncludeInternal(query.include_internal);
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
    const requestSql = (sql: string) => applyInternalTrafficFilter(scope(sql, 'request_logs', 'ts'), includeInternal);
    const paymentSql = (sql: string) => scope(sql, 'payments', 'created_at');
    const growthTimelineSql = range ? `${GROWTH_PAYER_TIMELINE_SQL.replace('WHERE payer_address IS NOT NULL', 'WHERE payer_address IS NOT NULL AND created_at >= $1 AND created_at < $2')}` : GROWTH_PAYER_TIMELINE_SQL;
    const reqArgs = rangeValues;
    const paymentHealthFilter = `error IN ('verify_failed','facilitator_unavailable','payment_required')`;
    const reqHealthRange = range ? ` WHERE ${paymentHealthFilter} AND ts >= $1 AND ts < $2` : ` WHERE ${paymentHealthFilter}`;
    const pageWhere = range ? 'ts >= $1 AND ts < $2 AND kind = \'page\'' : 'kind = \'page\'';
    const webKindWhere = range ? 'ts >= $1 AND ts < $2 AND (kind = \'page\' OR kind = \'api\')' : '(kind = \'page\' OR kind = \'api\')';
    const demosSql = `SELECT id,email,channel,source_url,status,created_at FROM demo_requests${range} ORDER BY id DESC LIMIT 50`;
    const statusesSql = `SELECT status,count(*)::int AS n FROM demo_requests${range} GROUP BY status`;
    const paidByEndpointSql = `SELECT endpoint, sum(amount_usd) AS revenue
         FROM payments WHERE status = 'settled'${range ? ' AND created_at >= $1 AND created_at < $2' : ''} GROUP BY endpoint`;
    const healthRecentSql = applyInternalTrafficFilter(`SELECT ts, endpoint, method, status, error, paid FROM request_logs${reqHealthRange} ORDER BY ts DESC LIMIT 10`, includeInternal);
    const referrersSql = applyInternalTrafficFilter(`SELECT referer, count(*)::int AS n FROM request_logs WHERE ${pageWhere} GROUP BY referer ORDER BY n DESC, referer`, includeInternal);

    const runFallback = async (): Promise<StatsQueryResults> => {
      const [
        dailyScalars,
        byEndpoint,
        clientGroups,
        userAgentGroups,
        topCpv,
        topBuyer,
        topCompany,
        topSearches,
        topZeroQueries,
        nullRates,
        payments,
        paymentsPayers,
        paymentsByNetwork,
        growthTimeline,
        demos,
        statuses,
        paidByEndpoint,
        paymentHealthRecent,
        webKindEndpoints,
        wtReferrers,
      ] = await Promise.all([
        db.query(requestSql(DAILY_SCALARS_SQL), rangeValues),
        db.query(requestSql(BY_ENDPOINT_SQL), rangeValues),
        db.query(requestSql(CLIENT_GROUPS_SQL), rangeValues),
        db.query(requestSql(USER_AGENT_GROUPS_SQL), rangeValues),
        db.query(requestSql(TOP_FIELD_SQL('cpv')), rangeValues),
        db.query(requestSql(TOP_FIELD_SQL('buyer')), rangeValues),
        db.query(requestSql(TOP_FIELD_SQL('company')), rangeValues),
        db.query(requestSql(TOP_SEARCHES_SQL), rangeValues),
        db.query(requestSql(TOP_ZERO_RESULT_SQL), rangeValues),
        db.query(NULL_RATES_SQL),
        db.query(paymentSql(PAYMENTS_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_PAYERS_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_BY_NETWORK_SQL), rangeValues),
        db.query(growthTimelineSql, range ? rangeValues : []),
        optionalQuery(db, demosSql, rangeValues),
        optionalQuery(db, statusesSql, rangeValues),
        optionalQuery(db, paidByEndpointSql, rangeValues),
        optionalQuery(db, healthRecentSql, reqArgs),
        optionalQuery(db, applyInternalTrafficFilter(`SELECT kind, endpoint, count(*)::int AS n FROM request_logs WHERE ${webKindWhere} GROUP BY kind, endpoint`, includeInternal), rangeValues),
        optionalQuery(db, referrersSql, rangeValues),
      ]);
      return {
        dailyScalars: dailyScalars as unknown as QueryLike,
        byEndpoint: byEndpoint as unknown as QueryLike,
        clientGroups: clientGroups as unknown as QueryLike,
        userAgentGroups: userAgentGroups as unknown as QueryLike,
        topCpv: topCpv as unknown as QueryLike,
        topBuyer: topBuyer as unknown as QueryLike,
        topCompany: topCompany as unknown as QueryLike,
        topSearches: topSearches as unknown as QueryLike,
        topZeroQueries: topZeroQueries as unknown as QueryLike,
        nullRates: nullRates as unknown as QueryLike,
        payments: payments as unknown as QueryLike,
        paymentsPayers: paymentsPayers as unknown as QueryLike,
        paymentsByNetwork: paymentsByNetwork as unknown as QueryLike,
        growthTimeline: growthTimeline as unknown as QueryLike,
        demos: demos as unknown as QueryLike,
        statuses: statuses as unknown as QueryLike,
        paidByEndpoint: paidByEndpoint as unknown as QueryLike,
        paymentHealthRecent: paymentHealthRecent as unknown as QueryLike,
        webKindEndpoints: webKindEndpoints as unknown as QueryLike,
        wtReferrers: wtReferrers as unknown as QueryLike,
      };
    };

    const runFast = async (): Promise<StatsQueryResults> => {
      const megaSql = applyInternalTrafficFilter(
        range
          ? MEGA_GROUPS_SQL.replace('FROM request_logs', 'FROM request_logs WHERE ts >= $1 AND ts < $2')
          : MEGA_GROUPS_SQL,
        includeInternal,
      );
      const [
        mega,
        dailyFast,
        topSearches,
        topZeroQueries,
        nullRates,
        payments,
        paymentsPayers,
        paymentsByNetwork,
        growthTimeline,
        demos,
        statuses,
        paidByEndpoint,
        paymentHealthRecent,
        wtReferrers,
      ] = await Promise.all([
        db.query(megaSql, range ? rangeValues : []),
        db.query(requestSql(DAILY_TRAFFIC_FAST_SQL), rangeValues),
        db.query(requestSql(TOP_SEARCHES_SQL), rangeValues),
        db.query(requestSql(TOP_ZERO_RESULT_SQL), rangeValues),
        db.query(NULL_RATES_SQL),
        db.query(paymentSql(PAYMENTS_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_PAYERS_SQL), rangeValues),
        db.query(paymentSql(PAYMENTS_BY_NETWORK_SQL), rangeValues),
        db.query(growthTimelineSql, range ? rangeValues : []),
        optionalQuery(db, demosSql, rangeValues),
        optionalQuery(db, statusesSql, rangeValues),
        optionalQuery(db, paidByEndpointSql, rangeValues),
        optionalQuery(db, healthRecentSql, reqArgs),
        optionalQuery(db, referrersSql, rangeValues),
      ]);

      const endpointMap = new Map<string, { requests: number; paid_requests: number; paid_endpoint_requests: number; charged_requests: number; zero_result_count: number }>();
      const clientRows: Row[] = [];
      const uaRows: Row[] = [];
      const cpvRows: Row[] = [];
      const buyerRows: Row[] = [];
      const companyRows: Row[] = [];
      const webKindRows: Row[] = [];
      const scalarTotals = {
        zero_result_count: 0,
        payment_required: 0,
        failed: 0,
        verify_failed: 0,
        facilitator_unavailable: 0,
        error_payment_required: 0,
        demo: 0,
        research_calls: 0,
        research_charged: 0,
      };
      for (const row of (mega as { rows: Row[] }).rows) {
        const dim = String(row.dim);
        if (dim === 'endpoint') {
          const endpoint = String(row.endpoint);
          const cur = endpointMap.get(endpoint) ?? {
            requests: 0, paid_requests: 0, paid_endpoint_requests: 0, charged_requests: 0, zero_result_count: 0,
          };
          const requests = Number(row.requests ?? 0);
          const zeroResults = Number(row.zero_results ?? 0);
          cur.requests += requests;
          cur.paid_requests += Number(row.paid_requests ?? 0);
          cur.paid_endpoint_requests += Number(row.paid_endpoint_requests ?? 0);
          cur.charged_requests += Number(row.charged_requests ?? 0);
          cur.zero_result_count += zeroResults;
          endpointMap.set(endpoint, cur);
          scalarTotals.zero_result_count += zeroResults;
          scalarTotals.payment_required += Number(row.payment_required ?? 0);
          scalarTotals.failed += Number(row.failed ?? 0);
          scalarTotals.verify_failed += Number(row.verify_failed ?? 0);
          scalarTotals.facilitator_unavailable += Number(row.facilitator_unavailable ?? 0);
          scalarTotals.error_payment_required += Number(row.error_payment_required ?? 0);
          scalarTotals.demo += Number(row.demo ?? 0);
          scalarTotals.research_calls += Number(row.research_calls ?? 0);
          scalarTotals.research_charged += Number(row.research_charged ?? 0);
          if (row.kind === 'page' || row.kind === 'api') {
            webKindRows.push({ kind: String(row.kind), endpoint, n: requests });
          }
        } else if (dim === 'client') {
          clientRows.push({
            source: row.source,
            client_key: row.client_key,
            requests: row.requests,
            charged_requests: row.charged_requests,
            discovered_hits: row.discovered_hits,
          });
        } else if (dim === 'ua') {
          uaRows.push({
            source: row.source,
            user_agent: row.user_agent,
            requests: row.requests,
            mcp_initialize: row.mcp_initialize,
            mcp_tools_list: row.mcp_tools_list,
          });
        } else if (dim === 'cpv' && row.cpv !== null && row.cpv !== undefined) {
          cpvRows.push({ value: row.cpv, n: Number(row.requests ?? 0) });
        } else if (dim === 'buyer' && row.buyer !== null && row.buyer !== undefined) {
          buyerRows.push({ value: row.buyer, n: Number(row.requests ?? 0) });
        } else if (dim === 'company' && row.company !== null && row.company !== undefined) {
          companyRows.push({ value: row.company, n: Number(row.requests ?? 0) });
        }
      }
      const topList = (rows: Row[]) => rows
        .sort((a, b) => Number(b.n) - Number(a.n) || compareText(String(a.value), String(b.value)))
        .slice(0, 10);
      const dailyRows = (dailyFast as { rows: Row[] }).rows.map((r) => ({ ...r }));
      if (dailyRows.length > 0) Object.assign(dailyRows[0], scalarTotals);
      const byEndpointRows = [...endpointMap.entries()]
        .map(([endpoint, values]) => ({ endpoint, ...values }))
        .sort((a, b) => b.requests - a.requests || compareText(a.endpoint, b.endpoint));

      return {
        dailyScalars: { rows: dailyRows },
        byEndpoint: { rows: byEndpointRows },
        clientGroups: { rows: clientRows },
        userAgentGroups: { rows: uaRows },
        topCpv: { rows: topList(cpvRows) },
        topBuyer: { rows: topList(buyerRows) },
        topCompany: { rows: topList(companyRows) },
        topSearches: topSearches as unknown as QueryLike,
        topZeroQueries: topZeroQueries as unknown as QueryLike,
        nullRates: nullRates as unknown as QueryLike,
        payments: payments as unknown as QueryLike,
        paymentsPayers: paymentsPayers as unknown as QueryLike,
        paymentsByNetwork: paymentsByNetwork as unknown as QueryLike,
        growthTimeline: growthTimeline as unknown as QueryLike,
        demos: demos as unknown as QueryLike,
        statuses: statuses as unknown as QueryLike,
        paidByEndpoint: paidByEndpoint as unknown as QueryLike,
        paymentHealthRecent: paymentHealthRecent as unknown as QueryLike,
        webKindEndpoints: { rows: webKindRows },
        wtReferrers: wtReferrers as unknown as QueryLike,
      };
    };

    let results: StatsQueryResults;
    if (!fastPathDisabled) {
      try {
        results = await runFast();
      } catch (err) {
        if (isUnsupportedFastPathError(err)) fastPathDisabled = true;
        results = await runFallback();
      }
    } else {
      results = await runFallback();
    }
    const {
      dailyScalars,
      byEndpoint,
      clientGroups,
      userAgentGroups,
      topCpv,
      topBuyer,
      topCompany,
      topSearches,
      topZeroQueries,
      nullRates,
      payments,
      paymentsPayers,
      paymentsByNetwork,
      growthTimeline,
      demos,
      statuses,
      paidByEndpoint,
      paymentHealthRecent,
      webKindEndpoints,
      wtReferrers,
    } = results;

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

    const nr = nullRates.rows[0] ?? { awards_total: 0, value_null: 0, winner_null: 0 };
    const awardsTotal = Number(nr.awards_total);

    // --- daily traffic + scalar totals (one grouped scan) ----------------------
    const dailyTrafficByDate = new Map<string, { requests: number; paid_requests: number; paid_endpoint_requests: number; charged_requests: number; rest_requests: number; mcp_requests: number }>();
    let requestTotal = 0;
    let zeroCount = 0;
    let paymentRequiredCount = 0;
    let failedCount = 0;
    let verifyFailed = 0;
    let facilitatorUnavailable = 0;
    let paymentRequiredErrors = 0;
    let freeDemoCalls = 0;
    let researchCalls = 0;
    let researchChargedCalls = 0;
    for (const row of dailyScalars.rows) {
      const y = String(Number(row.y)).padStart(4, '0');
      const m = String(Number(row.m)).padStart(2, '0');
      const d = String(Number(row.d)).padStart(2, '0');
      const date = `${y}-${m}-${d}`;
      const requests = Number(row.requests ?? 0);
      dailyTrafficByDate.set(date, {
        requests,
        paid_requests: Number(row.paid_requests ?? 0),
        paid_endpoint_requests: Number(row.paid_endpoint_requests ?? 0),
        charged_requests: Number(row.charged_requests ?? 0),
        rest_requests: Number(row.rest_requests ?? 0),
        mcp_requests: Number(row.mcp_requests ?? 0),
      });
      requestTotal += requests;
      zeroCount += Number(row.zero_result_count ?? 0);
      paymentRequiredCount += Number(row.payment_required ?? 0);
      failedCount += Number(row.failed ?? 0);
      verifyFailed += Number(row.verify_failed ?? 0);
      facilitatorUnavailable += Number(row.facilitator_unavailable ?? 0);
      paymentRequiredErrors += Number(row.error_payment_required ?? 0);
      freeDemoCalls += Number(row.demo ?? 0);
      researchCalls += Number(row.research_calls ?? 0);
      researchChargedCalls += Number(row.research_charged ?? 0);
    }
    const zeroTotal = requestTotal;

    // --- client aggregates: unique clients, CAQ, MCP discovery, repeats --------
    const clientsByKey = new Map<string | null, { requests: number; charged: number }>();
    const caqBySource = new Map<string, { requests: number; charged_requests: number; uniqueClients: Set<string> }>();
    const uniqueClients = new Set<string>();
    const mcpClients = new Set<string>();
    const discoveredClients = new Set<string>();
    let mcpRequestsTotal = 0;
    for (const r of clientGroups.rows) {
      const source = String(r.source);
      const rawKey = r.client_key;
      const key = rawKey === null || rawKey === undefined ? null : String(rawKey);
      const requests = Number(r.requests ?? 0);
      const charged = Number(r.charged_requests ?? 0);
      const discovered = Number(r.discovered_hits ?? 0) > 0;
      const src = caqBySource.get(source) ?? { requests: 0, charged_requests: 0, uniqueClients: new Set<string>() };
      src.requests += requests;
      src.charged_requests += charged;
      if (key !== null) src.uniqueClients.add(key);
      caqBySource.set(source, src);
      if (source === 'mcp') mcpRequestsTotal += requests;
      const agg = clientsByKey.get(key) ?? { requests: 0, charged: 0 };
      agg.requests += requests;
      agg.charged += charged;
      clientsByKey.set(key, agg);
      if (key !== null) {
        uniqueClients.add(key);
        if (source === 'mcp') mcpClients.add(key);
        if (source === 'mcp' && discovered) discoveredClients.add(key);
      }
    }
    const caqRows = [...caqBySource.entries()]
      .map(([channel, agg]) => ({
        channel,
        requests: agg.requests,
        charged_requests: agg.charged_requests,
        unique_clients: agg.uniqueClients.size,
      }))
      .sort((a, b) => compareText(a.channel, b.channel));
    const requestsBySource = caqRows
      .map(({ channel, requests }) => ({ source: channel, requests }))
      .sort((a, b) => b.requests - a.requests || compareText(a.source, b.source));

    const repeatRows = [...clientsByKey.entries()]
      .filter(([, agg]) => agg.charged >= 2)
      .map(([client_key, agg]) => ({ client_key, charged_requests: agg.charged }))
      .sort((a, b) => b.charged_requests - a.charged_requests || compareNullableText(a.client_key, b.client_key))
      .slice(0, 10);
    const repeatTotal = repeatRows.reduce((s, r) => s + r.charged_requests, 0);

    // --- user-agent aggregates: unique UAs, top UAs, MCP handshakes ------------
    const uaRequests = new Map<string, number>();
    const uniqueAgents = new Set<string>();
    const handshakesByAgent = new Map<string | null, number>();
    let mcpInitializeCount = 0;
    let mcpToolsListCount = 0;
    for (const r of userAgentGroups.rows) {
      const rawUa = r.user_agent;
      const ua = rawUa === null || rawUa === undefined ? null : String(rawUa);
      const requests = Number(r.requests ?? 0);
      const init = Number(r.mcp_initialize ?? 0);
      const tools = Number(r.mcp_tools_list ?? 0);
      mcpInitializeCount += init;
      mcpToolsListCount += tools;
      if (ua !== null) {
        uniqueAgents.add(ua);
        uaRequests.set(ua, (uaRequests.get(ua) ?? 0) + requests);
      }
      const handshakes = init + tools;
      if (handshakes > 0) handshakesByAgent.set(ua, (handshakesByAgent.get(ua) ?? 0) + handshakes);
    }
    const topUserAgents = [...uaRequests.entries()]
      .map(([user_agent, requests]) => ({ user_agent, requests }))
      .sort((a, b) => b.requests - a.requests || compareText(a.user_agent, b.user_agent))
      .slice(0, 10);
    const topHandshakeUserAgents = [...handshakesByAgent.entries()]
      .sort((a, b) => b[1] - a[1] || compareNullableText(a[0], b[0]))
      .slice(0, 10)
      .map(([user_agent, requests]) => ({ user_agent: user_agent === null ? 'null' : user_agent, requests }));

    // --- growth (P0.8): paid-agent aggregates + milestones from one timeline ---
    const timeline = new Map<string, Date[]>();
    const payerSet = new Set<string>();
    const weeklyPayerSet = new Set<string>();
    const sevenDaysAgoMs = Date.now() - 7 * 86400000;
    let settledRevenueSum = 0;
    for (const r of growthTimeline.rows) {
      const payer = String(r.payer_address);
      const created = r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at));
      payerSet.add(payer);
      if (created.getTime() >= sevenDaysAgoMs) weeklyPayerSet.add(payer);
      if (String(r.status) === 'settled') settledRevenueSum += Number(r.amount_usd ?? 0);
      const times = timeline.get(payer) ?? [];
      times.push(created);
      timeline.set(payer, times);
    }
    const paidAgents = payerSet.size;
    const weeklyActivePayingAgents = weeklyPayerSet.size;
    const settledRevenue = Math.round(settledRevenueSum * 100) / 100;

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

    // Paid-agent call volume: rows whose client_key is 'x402_' + a range payer.
    const payerKeys = new Set([...payerSet].map((payer) => `x402_${payer}`));
    let growthCallsCount = 0;
    for (const [key, agg] of clientsByKey) {
      if (key !== null && payerKeys.has(key)) growthCallsCount += agg.requests;
    }

    const growth = {
      weekly_active_paying_agents: weeklyActivePayingAgents,
      paid_agents: paidAgents,
      repeat_paid_agents: repeatAgents,
      first_payment: firstPayment,
      second_payment: secondPayment,
      time_to_second_purchase_days: timeToSecondPurchaseDays,
      revenue_per_agent: paidAgents > 0 ? Math.round((settledRevenue / paidAgents) * 100) / 100 : 0,
      calls_per_agent: paidAgents > 0 ? Math.round((growthCallsCount / paidAgents) * 10) / 10 : 0,
      free_demo_calls: freeDemoCalls,
      research_calls: researchCalls,
      research_charged_calls: researchChargedCalls,
      research_conversion: researchCalls > 0 ? Math.round((researchChargedCalls / researchCalls) * 10000) / 10000 : 0,
      funnel: {
        discovered: uniqueClients.size,
        initialized: mcpInitializeCount,
        queried: uniqueClients.size,
        demo: freeDemoCalls,
        paid: paidAgents,
        repeated: repeatAgents,
        revenue: settledRevenue,
      },
      source_labels: [...GROWTH_FUNNEL_LABELS],
    };

    const data = {
      unique_clients: uniqueClients.size,
      total_requests: requestTotal,
      requests_by_endpoint: byEndpoint.rows.map((r) => ({
        endpoint: String(r.endpoint),
        requests: Number(r.requests),
        paid_requests: Number(r.paid_requests),
        paid_endpoint_requests: Number(r.paid_endpoint_requests),
        charged_requests: Number(r.charged_requests),
      })),
      requests_by_source: requestsBySource,
      daily_traffic: [...dailyTrafficByDate.entries()].map(([date, values]) => ({ date, ...values })),
      zero_result_queries: {
        count: zeroCount,
        rate: rate(zeroCount, zeroTotal),
        top: topZeroQueries.rows.map((r) => ({ q: String(r.q), requests: Number(r.n) })),
      },
      payment_required_responses: paymentRequiredCount,
      payments: paymentsBlock,
      repeat_clients: {
        count: repeatRows.length,
        charged_requests_total: repeatTotal,
        top: repeatRows.map((r) => ({
          client_key: r.client_key === null ? null : String(r.client_key),
          charged_requests: r.charged_requests,
        })),
      },
      top_searches: topSearches.rows.map((r) => ({ q: String(r.q), requests: Number(r.n) })),
      unique_user_agents: {
        count: uniqueAgents.size,
        top: topUserAgents,
      },
      mcp_discovery: {
        initialize_count: mcpInitializeCount,
        tools_list_count: mcpToolsListCount,
        mcp_clients: mcpClients.size,
        discovered_clients: discoveredClients.size,
        top_handshake_user_agents: topHandshakeUserAgents,
      },
      top_requested: {
        cpvs: topCpv.rows.map((r) => ({ cpv: String(r.value), requests: Number(r.n) })),
        buyers: topBuyer.rows.map((r) => ({ buyer: String(r.value), requests: Number(r.n) })),
        companies: topCompany.rows.map((r) => ({ company: String(r.value), requests: Number(r.n) })),
      },
      failed_queries: failedCount,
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

    const byStatus: Record<string, number> = { new: 0, contacted: 0, used: 0, paid: 0 };
    for (const row of statuses.rows) if (row.status in byStatus) byStatus[String(row.status)] = Number(row.n);
    const timelineByPayer = new Map<string, Record<string, unknown>[]>();
    for (const row of growthTimeline.rows as unknown as Record<string, unknown>[]) {
      if (String(row.status) !== 'settled') continue;
      const list = timelineByPayer.get(String(row.payer_address)) ?? [];
      list.push(row); timelineByPayer.set(String(row.payer_address), list);
    }
    let newRevenue = 0, repeatRevenue = 0, newPayments = 0, repeatPayments = 0;
    for (const rows of timelineByPayer.values()) rows.forEach((row, i) => {
      const amount = Number(row.amount_usd);
      if (i === 0) { newRevenue += amount; newPayments++; } else { repeatRevenue += amount; repeatPayments++; }
    });
    const stage = [uniqueClients.size, mcpInitializeCount, uniqueClients.size,
      Object.values(byStatus).reduce((sum, count) => sum + count, 0), paidAgents, repeatAgents, settledRevenue];
    const names = GROWTH_FUNNEL_LABELS;
    const conversions = names.slice(0, -1).map((from, i) => {
      const value = rate(stage[i + 1], stage[i]);
      return { from, to: names[i + 1], rate: value, ...(value !== null && value > 1 ? { note: 'initialized counts MCP handshake rows, queried counts distinct clients — rate may exceed 1.0' } : {}) };
    });
    const demoRows = demos.rows.map((row) => ({ ...row, converted: row.status === 'paid' }));
    (data as Record<string, unknown>).caq_by_channel = caqRows;
    const growthObject = data.growth as unknown as Record<string, unknown>;
    // Keep the legacy funnel enumerable shape for pre-007 fixtures; once the
    // demo table exists the richer conversion series is exposed as specified.
    (data as Record<string, unknown>).growth = demos.missing
      ? growthObject
      : { ...growthObject, funnel: { ...(growthObject.funnel as Record<string, unknown>), conversions } };
    (data as Record<string, unknown>).revenue_new_vs_repeat = { new_revenue_usd: Math.round(newRevenue * 100) / 100, repeat_revenue_usd: Math.round(repeatRevenue * 100) / 100, new_payments: newPayments, repeat_payments: repeatPayments };
    (data as Record<string, unknown>).demo_pipeline = { by_status: byStatus, requests: demoRows };
    // endpoint usage reuses the request_logs endpoint aggregate (same columns).
    const usageByEndpoint = new Map(byEndpoint.rows.map((r) => [String(r.endpoint), {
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
    (data as Record<string, unknown>).zero_result_by_endpoint = byEndpoint.rows
      .filter((r) => Number(r.zero_result_count ?? 0) > 0)
      .map((r) => ({ endpoint: String(r.endpoint), zero_result_requests: Number(r.zero_result_count), total_requests: Number(r.requests) }))
      .sort((a, b) => compareText(a.endpoint, b.endpoint));
    // Payment health: surfaces the granular 402 / verify_failed / facilitator
    // counts alongside the on-chain settled revenue, so the operator can tell
    // "clients tried to pay and the proof was rejected" apart from "no proof
    // sent" and from "facilitator down" without reading the JSON log stream.
    const settled = paymentsByStatus.settled ?? { count: 0, amount_usd: 0 };
    (data as Record<string, unknown>).payment_health = {
      settled: {
        count: settled.count,
        amount_usd: Math.round(settled.amount_usd * 100) / 100,
      },
      verify_failed: verifyFailed,
      payment_required: paymentRequiredErrors,
      facilitator_unavailable: facilitatorUnavailable,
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
    let pageViewsTotal = 0;
    let apiRequestsTotal = 0;
    const pageByEndpoint = new Map<string, number>();
    for (const r of webKindEndpoints.rows) {
      const kind = String(r.kind);
      const endpoint = String(r.endpoint);
      const n = Number(r.n ?? 0);
      if (kind === 'page') {
        pageViewsTotal += n;
        pageByEndpoint.set(endpoint, (pageByEndpoint.get(endpoint) ?? 0) + n);
      } else if (kind === 'api') {
        apiRequestsTotal += n;
      }
    }
    const pageViewsByPath = [...pageByEndpoint.entries()]
      .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
      .slice(0, 10)
      .map(([endpoint, requests]) => ({ path: endpoint.replace(/^GET /, ''), requests }));
    const demoRequestsTotal = statuses.rows.reduce((sum, r) => sum + Number(r.n ?? 0), 0);
    const refererHostCounts = new Map<string, number>();
    for (const r of wtReferrers.rows) {
      const host = refererHost(r.referer);
      refererHostCounts.set(host, (refererHostCounts.get(host) ?? 0) + Number(r.n));
    }
    (data as Record<string, unknown>).web_traffic = {
      page_views: pageViewsTotal,
      page_views_by_path: pageViewsByPath,
      api_requests: apiRequestsTotal,
      mcp_requests: mcpRequestsTotal,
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

    return data;
  };

  const beginCompute = (entry: StatsCacheEntry, query: { from?: string; to?: string; include_internal?: unknown }): Promise<Record<string, unknown>> => {
    const promise = computeStats(query).then((snapshot) => {
      entry.snapshot = snapshot;
      entry.expiresAt = Date.now() + STATS_CACHE_TTL_MS;
      return snapshot;
    });
    entry.promise = promise;
    void promise.catch(() => undefined).finally(() => {
      if (entry.promise === promise) entry.promise = undefined;
    });
    return promise;
  };

  const handler = (async (req: FastifyRequest, reply: FastifyReply) => {
    const query = (req.query ?? {}) as { from?: string; to?: string; include_internal?: unknown };
    const cacheKey = `${query.from ?? ''}|${query.to ?? ''}|${parseIncludeInternal(query.include_internal) ? '1' : '0'}`;
    const send = (snapshot: Record<string, unknown>) =>
      reply.send(envelope(req, { ...snapshot, in_memory_metrics: ctx.metrics.snapshot() }));
    const now = Date.now();
    let entry = cache.get(cacheKey);
    // Fresh cache: serve immediately.
    if (entry && entry.snapshot && now < entry.expiresAt) return send(entry.snapshot);
    // Stale cache: serve immediately and refresh once in the background.
    if (entry && entry.snapshot) {
      if (!entry.promise) void beginCompute(entry, query).catch(() => undefined);
      return send(entry.snapshot);
    }
    if (!entry) {
      entry = { expiresAt: 0 };
      cache.set(cacheKey, entry);
      if (cache.size > 16) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined && oldest !== cacheKey) cache.delete(oldest);
      }
    }
    const snapshot = entry.promise ? await entry.promise : await beginCompute(entry, query);
    return send(snapshot);
  }) as unknown as StatsHandler;

  handler.warm = (query: { from?: string; to?: string; include_internal?: unknown }) => {
    const cacheKey = `${query.from ?? ''}|${query.to ?? ''}|${parseIncludeInternal(query.include_internal) ? '1' : '0'}`;
    if (cache.has(cacheKey)) return;
    const entry: StatsCacheEntry = { expiresAt: 0 };
    cache.set(cacheKey, entry);
    void beginCompute(entry, query).catch(() => undefined);
  };

  return handler;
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
    const query = (req.query as { limit?: unknown; from?: string; to?: string; include_internal?: unknown } | undefined) ?? {};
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
    sql = applyInternalTrafficFilter(sql, parseIncludeInternal(query.include_internal));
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
