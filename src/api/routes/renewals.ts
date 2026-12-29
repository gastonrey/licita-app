// GET /v1/renewals — forecast signals joined with contracts/buyers/companies (SPEC §5).

import type { FastifyReply, FastifyRequest } from 'fastify';
import { CONFIDENCE_RANK, renewalsQuerySchema, type RenewalsQuery } from '../validate.js';
import { contractAmount, amountKind } from '../../domain/amounts.js';
import { regionCountryCodes, regionPlaceSql } from '../../domain/regions.js';
import { headlineEndDate } from '../../domain/end-date.js';
import { displayedSignalConfidence, type ExtensionOptions } from '../../domain/extension-options.js';
import { dateStr, envelope, limitOffset, Params, validate, type RouteCtx } from './common.js';

export const renewalsValidation = validate(renewalsQuerySchema, 'query');

/**
 * Short machine+human-readable framing for renewals: deterministic heuristic,
 * NOT a calibrated probability. Every signal exposes its evidence in `basis`.
 */
export const RENEWALS_METHODOLOGY =
  'Deterministic heuristic over historical awards and contract dates ' +
  '(explicit end dates, contract durations, the LCSP 48-month framework cap, ' +
  'and buyer award-pattern medians); NOT a calibrated probability. ' +
  'duration_expiry and framework_expiry are contract-end signals. ' +
  'recurrence is the buyer award pattern for a CPV division, not a contract expiry. ' +
  'High confidence on duration_expiry and framework_expiry requires positive extension terms; ' +
  'negated extension text is not extension evidence. Recurrence high means at least three dated notices ' +
  'for that buyer and CPV division, not extension terms. ' +
  "Each signal's evidence and confidence rule are exposed in its basis. " +
  'A framework amount is a ceiling, not recorded spend. Zero or negative amounts are null.';

/** The only confidence labels the API emits. */
export const CONFIDENCE_SCALE = ['low', 'medium', 'high'] as const;

/** ISO date `months` ahead of today (UTC). The far edge of an open renewal window. */
export function renewalHorizonIso(months: number, now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
export function openWindowSql(cutoffParam: string): string {
  return `fs.window_end IS NOT NULL AND fs.window_end >= CURRENT_DATE AND fs.window_start IS NOT NULL AND fs.window_start <= CAST(${cutoffParam} AS date)`;
}

/** Contract-end signals first, then buyer cadence; ties break on window closeness, then confidence. */
export const SIGNAL_ORDER_SQL =
  "ORDER BY CASE fs.signal_type WHEN 'duration_expiry' THEN 0 WHEN 'framework_expiry' THEN 1 WHEN 'recurrence' THEN 2 ELSE 3 END, " +
  'CASE WHEN fs.window_start::date >= CURRENT_DATE::date THEN fs.window_start::date - CURRENT_DATE::date ELSE CURRENT_DATE::date - fs.window_start::date END, ' +
  "CASE fs.confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END, " +
  'fs.id';

const SIGNAL_TYPE_RANK: Record<string, number> = {
  duration_expiry: 0,
  framework_expiry: 1,
  recurrence: 2,
};
const CONFIDENCE_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function isoDay(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

function closenessDays(windowStart: unknown, today = new Date()): number {
  const iso = isoDay(windowStart);
  if (!iso) return Number.POSITIVE_INFINITY;
  const start = Date.parse(`${iso}T00:00:00Z`);
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.abs(Math.round((start - now) / 86_400_000));
}

/** Same ranking as SIGNAL_ORDER_SQL, applied in process so pg-mem unit tests
 *  and any engine that ignores date-subtraction ORDER BY still emit the
 *  public order: contract-end first, then closeness, then confidence. */
export function compareRenewalSignals(
  a: { id?: unknown; signal_type?: unknown; window_start?: unknown; confidence?: unknown },
  b: { id?: unknown; signal_type?: unknown; window_start?: unknown; confidence?: unknown },
  today = new Date(),
): number {
  const type =
    (SIGNAL_TYPE_RANK[String(a.signal_type)] ?? 3) - (SIGNAL_TYPE_RANK[String(b.signal_type)] ?? 3);
  if (type !== 0) return type;
  const close = closenessDays(a.window_start, today) - closenessDays(b.window_start, today);
  if (close !== 0) return close;
  const conf =
    (CONFIDENCE_ORDER[String(a.confidence)] ?? 3) - (CONFIDENCE_ORDER[String(b.confidence)] ?? 3);
  if (conf !== 0) return conf;
  return Number(a.id ?? 0) - Number(b.id ?? 0);
}

export function sortRenewalRows<T extends { id?: unknown; signal_type?: unknown; window_start?: unknown; confidence?: unknown }>(
  rows: T[],
  today = new Date(),
): T[] {
  return [...rows].sort((a, b) => compareRenewalSignals(a, b, today));
}

// --- pure SQL builder -------------------------------------------------------------

export function buildRenewalsQuery(q: RenewalsQuery): { text: string; values: unknown[] } {
  const p = new Params();
  const where: string[] = [];

  where.push(openWindowSql(p.push(renewalHorizonIso(q.window_months))));
  where.push('(ct.id IS NULL OR ct.dup_of IS NULL)');
  if (q.cpv) where.push(`fs.cpv LIKE ${p.push(`${q.cpv}%`)}`);
  if (q.buyer) {
    where.push(`b.name_norm LIKE '%' || lower(unaccent(${p.push(q.buyer.trim().toLowerCase())})) || '%'`);
  }
  if (q.region) {
    // A renewal belongs to a region when the contract is performed there, the
    // buyer is seated there. Only a whole-country region also matches on the
    // buyer's country: for a sub-region that would return the entire country.
    const push = (v: unknown): string => p.push(v);
    const countries = q.region.length === 2 ? regionCountryCodes(q.region) : [];
    const geography = [
      regionPlaceSql('tt.nuts', q.region, push),
      regionPlaceSql('b.nuts', q.region, push),
      ...countries.map((code) => `b.country = ${p.push(code)}`),
    ];
    where.push(`(${geography.join(' OR ')})`);
  }
  where.push(
    `CASE fs.confidence WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END >= ${p.push(
      CONFIDENCE_RANK[q.min_confidence] ?? 1,
    )}`,
  );

  const text = `
SELECT
  fs.id, fs.signal_type, fs.cpv, fs.window_start, fs.window_end, fs.confidence, fs.basis, fs.computed_at,
  b.id AS buyer_id, b.name AS buyer_name, b.country AS buyer_country, b.nuts AS buyer_nuts,
  c.id AS incumbent_id, c.name AS incumbent_name, c.country AS incumbent_country,
  ct.id AS contract_id, ct.title AS contract_title, ct.value AS contract_value,
  ct.currency AS contract_currency, ct.start_date AS contract_start, ct.end_date AS contract_end,
  ct.framework AS contract_framework,
  tt.nuts AS contract_nuts, tt.extension_options,
  count(*) OVER() AS total_count
FROM forecast_signals fs
LEFT JOIN buyers b ON b.id = fs.buyer_id
LEFT JOIN companies c ON c.id = fs.incumbent_company_id
LEFT JOIN contracts ct ON ct.id = fs.contract_id
LEFT JOIN awards aw ON aw.id = ct.award_id
LEFT JOIN tenders tt ON tt.id = aw.tender_id
WHERE ${where.join('\nAND ')}
${SIGNAL_ORDER_SQL}
${limitOffset(p, q.page, q.size)}
`;
  return { text, values: p.values };
}

export function mapRenewalRow(r: Record<string, unknown>): Record<string, unknown> {
  const displayed = displayedSignalConfidence(
    r.signal_type,
    (r.confidence as string) ?? null,
    (r.extension_options as ExtensionOptions | null | undefined) ?? null,
    r.basis ?? null,
  );
  return {
    id: Number(r.id),
    signal_type: String(r.signal_type),
    cpv: (r.cpv as string) ?? null,
    window_start: dateStr(r.window_start),
    window_end: dateStr(r.window_end),
    confidence: displayed.confidence,
    basis: displayed.basis,
    provenance: ((r.basis as { provenance?: unknown } | null)?.provenance as Record<string, unknown> | undefined) ?? null,
    computed_at: r.computed_at ? new Date(r.computed_at as string).toISOString() : null,
    buyer:
      r.buyer_id != null
        ? {
            id: Number(r.buyer_id),
            name: String(r.buyer_name),
            country: (r.buyer_country as string) ?? null,
            nuts: (r.buyer_nuts as string) ?? null,
          }
        : null,
    incumbent:
      r.incumbent_id != null
        ? {
            id: Number(r.incumbent_id),
            name: String(r.incumbent_name),
            country: (r.incumbent_country as string) ?? null,
          }
        : null,
    contract:
      r.contract_id != null
        ? {
            id: Number(r.contract_id),
            title: (r.contract_title as string) ?? null,
            value: contractAmount(r.contract_value),
            currency: (r.contract_currency as string) ?? null,
            start_date: dateStr(r.contract_start),
            ...headlineEndDate(dateStr(r.contract_end), r.basis),
            nuts: (r.contract_nuts as string) ?? null,
            value_kind: amountKind(r.contract_framework === true || r.contract_framework === 't'),
            value_caveat:
              r.contract_framework === true || r.contract_framework === 't'
                ? 'Framework agreement values are ceiling amounts, not actual expenditure.'
                : null,
          }
        : null,
  };
}

export function renewalsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const q = renewalsQuerySchema.parse(req.query);
    const { text, values } = buildRenewalsQuery(q);
    const res = await ctx.db.query(text, values);
    const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
    req.zeroResult = total === 0;
    return reply.send(
      envelope(req, sortRenewalRows(res.rows.map(mapRenewalRow)), {
        page: q.page,
        total,
        meta: { methodology: RENEWALS_METHODOLOGY, confidence_scale: [...CONFIDENCE_SCALE] },
      }),
    );
  };
}
