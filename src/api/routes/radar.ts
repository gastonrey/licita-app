// GET /v1/radar/preview — free, capped sample of the live index for the
// public radar and the homepage table.
//
// Scope is intentional and narrow: CPV 48 (software packages) and 72 (IT
// services, which is where cybersecurity services are classified). Rows are
// real database records. Missing values stay null. The calculation string is
// assembled only from fields already stored in forecast_signals.basis — it is
// not a generated narrative. The paid GET /v1/renewals contract is unchanged.

import { regionCountryCodes, regionPlaceSql } from '../../domain/regions.js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { displayedSignalConfidence, type ExtensionOptions } from '../../domain/extension-options.js';
import { normalizePublicQuery } from '../validate.js';
import { addMonthsIso } from '../../domain/dates.js';
import type { Provenance } from '../../domain/types.js';
import type { Db } from '../../db/client.js';
import { amountKind, contractAmount } from '../../domain/amounts.js';
import { headlineEndDate, HEADLINE_END_SQL } from '../../domain/end-date.js';
import { dateStr, envelope, Params, publicNoticeUrl, validate, type RouteCtx } from './common.js';
import { RENEWALS_METHODOLOGY, renewalHorizonIso } from './renewals.js';

export const RADAR_PREVIEW_LIMIT = 8;
export const RADAR_LIST_LIMIT = 50;
/** The default list starts here: closer contract ends are usually already out to tender. */
export const RADAR_LEAD_MONTHS = 6;
/** Contracts below this amount are left out when the amount is known and in EUR. */
export const RADAR_MIN_VALUE_EUR = 15_000;
/** Six months. A published 180-day duration is stored as 5.91 months. */
const MIN_DURATION_DAYS = 180;
const MIN_DURATION_MONTHS = 5.9;
export const RADAR_NOTE =
  'Free public sample of the EU Tenders AI index for CPV 48 (software) and 72 (IT services, including cybersecurity). ' +
  'At most 8 renewals and 8 recent tenders. Renewals are contracts ending in 6 to 12 months, nearest first, one row per procedure; ' +
  'contracts under EUR 15,000 or shorter than 6 months are left out when the source reports it. ' +
  'contract.end_date is the best-evidence date (PDF-verified or notice-reported when available). ' +
  'Values are real rows; null means the source did not report it. ' +
  'The calculation cites stored basis fields and is not a model narrative. ' +
  'The full feed remains GET /v1/renewals.';

const cpvSchema = z
  .string()
  .regex(/^(48|72)\d{0,6}$/, 'cpv must be a 48 or 72 prefix (software or IT services)')
  .optional();

export const radarPreviewQuerySchema = z.preprocess(
  (value) => normalizePublicQuery(value, { country: 'region' }),
  z
    .object({
      cpv: cpvSchema,
      buyer: z.string().trim().max(80).optional(),
      region: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{2,5}$/, 'region must be a 2–5 character NUTS prefix')
        .optional(),
      window_months: z.coerce
        .number()
        .int()
        .refine((n) => n === 6 || n === 12, 'window_months must be 6 or 12')
        .default(12),
      min_confidence: z.enum(['low', 'medium', 'high']).default('medium'),
    })
    .strict(),
);

export type RadarPreviewQuery = Omit<z.infer<typeof radarPreviewQuerySchema>, 'min_confidence'> & {
  min_confidence?: 'low' | 'medium' | 'high';
};
export const radarPreviewValidation = validate(radarPreviewQuerySchema, 'query');

/** @deprecated use renewalHorizonIso. Kept as the name the preview filter reports. */
export function windowCutoffIso(months: number, now = new Date()): string {
  return renewalHorizonIso(months, now);
}

const BASIS_KEYS = [
  'rule',
  'window_rule',
  'confidence_rule',
  'end_date',
  'predicted_date',
  'median_interval_days',
  'evidence_count',
  'last_award_date',
] as const;

/**
 * Audit line for a signal. Only stored basis fields are quoted.
 * Returns null when the row has no usable basis — callers must not invent one.
 */
export function calculationFromBasis(basis: unknown): string | null {
  if (!basis || typeof basis !== 'object' || Array.isArray(basis)) return null;
  const record = basis as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of BASIS_KEYS) {
    const value = record[key];
    if (value === null || value === undefined || value === '') continue;
    if (typeof value === 'string' || typeof value === 'number') parts.push(`${key}=${value}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function prefixesFor(cpv: string | undefined): string[] {
  return cpv ? [cpv] : ['48', '72'];
}

function likeClause(column: string, prefixes: string[], p: Params): string {
  return `(${prefixes.map((prefix) => `${column} LIKE ${p.push(`${prefix}%`)}`).join(' OR ')})`;
}

/**
 * Place of performance inside the region. Some national sources publish no
 * place at all; for a whole-country region those rows use the buyer's country.
 */
function regionClause(place: string, region: string | undefined, p: Params): string[] {
  if (!region) return [];
  const inRegion = regionPlaceSql(place, region, (v) => p.push(v));
  const countries = region.length === 2 ? regionCountryCodes(region) : [];
  if (countries.length === 0) return [inRegion];
  const buyerCountry = countries.map((code) => `b.country = ${p.push(code)}`).join(' OR ');
  return [`(${inRegion} OR (${place} = '' AND (${buyerCountry})))`];
}

/** Contract-end dates the list covers: 6 to 12 months ahead, or the next 6 when asked. */
export function radarWindow(months: number, now = new Date()): { from: string; to: string } {
  return {
    from: renewalHorizonIso(months > RADAR_LEAD_MONTHS ? RADAR_LEAD_MONTHS : 0, now),
    to: renewalHorizonIso(months, now),
  };
}

const RENEWAL_FROM = `FROM forecast_signals fs
JOIN contracts ct ON ct.id = fs.contract_id
JOIN awards a ON a.id = ct.award_id
JOIN tenders t ON t.id = a.tender_id
LEFT JOIN buyers b ON b.id = fs.buyer_id`;

const CONFIDENCE_RANK: Record<'low' | 'medium' | 'high', number> = {
  low: 1,
  medium: 2,
  high: 3,
};

function renewalWhere(q: RadarPreviewQuery, p: Params): string[] {
  const { from, to } = radarWindow(q.window_months);
  return [
    "fs.signal_type IN ('duration_expiry', 'framework_expiry')",
    'ct.dup_of IS NULL',
    `${HEADLINE_END_SQL} >= CAST(${p.push(from)} AS date) AND ${HEADLINE_END_SQL} <= CAST(${p.push(to)} AS date)`,
    `(ct.value IS NULL OR ct.value <= 0 OR ct.currency IS NULL OR ct.currency <> 'EUR' OR ct.value >= ${RADAR_MIN_VALUE_EUR})`,
    // Left out only when every length the source reported is under six months.
    `((ct.duration_months IS NULL AND ct.start_date IS NULL) OR ct.duration_months >= ${MIN_DURATION_MONTHS} OR ct.start_date + interval '${MIN_DURATION_DAYS} days' <= ${HEADLINE_END_SQL})`,
    likeClause('fs.cpv', prefixesFor(q.cpv), p),
    `(${p.push(q.buyer ?? '')} = '' OR lower(coalesce(b.name, '')) LIKE '%' || lower(${p.push(q.buyer ?? '')}) || '%')`,
    ...regionClause("coalesce(t.nuts, b.nuts, '')", q.region, p),
    ...((q.min_confidence ?? 'medium') !== 'low'
      ? [
          `CASE fs.confidence WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END >= ${p.push(
            CONFIDENCE_RANK[q.min_confidence ?? 'medium'],
          )}`,
        ]
      : []),
  ];
}

/** One row per procedure (tender), by its nearest contract end. */
export function buildRenewalProcedureQuery(q: RadarPreviewQuery, limit = RADAR_PREVIEW_LIMIT): { text: string; values: unknown[] } {
  const p = new Params();
  const text = `
SELECT a.tender_id, min(${HEADLINE_END_SQL}) AS first_end
${RENEWAL_FROM}
WHERE ${renewalWhere(q, p).join('\n  AND ')}
GROUP BY a.tender_id
ORDER BY
  CASE WHEN bool_or(
    fs.basis->'provenance' IS NOT NULL
    OR t.extension_options->'provenance' IS NOT NULL
    OR t.extension_options->'pdf_timing'->'provenance' IS NOT NULL
  ) THEN 0 ELSE 1 END,
  first_end, a.tender_id
LIMIT ${limit}
`;
  return { text, values: p.values };
}

/** Every matching award of the given procedures. */
export function buildRenewalPreviewQuery(q: RadarPreviewQuery, tenderIds: number[]): { text: string; values: unknown[] } {
  const p = new Params();
  const where = renewalWhere(q, p);
  where.push(`a.tender_id IN (${tenderIds.map((id) => p.push(id)).join(', ')})`);
  const text = `
SELECT
  fs.id, fs.signal_type, fs.cpv, fs.window_start, fs.window_end, fs.confidence, fs.basis,
  a.tender_id,
  b.id AS buyer_id, b.name AS buyer_name, b.country AS buyer_country,
  c.id AS incumbent_id, c.name AS incumbent_name,
  ct.title AS contract_title, ct.value AS contract_value, ct.currency AS contract_currency,
  ct.end_date AS contract_end, ${HEADLINE_END_SQL} AS headline_end, ct.framework AS contract_framework,
  s.code AS source_code, t.source_ref AS tender_source_ref, t.url AS tender_url,
  t.source_id, t.procedure_ref, t.extension_options
${RENEWAL_FROM}
LEFT JOIN companies c ON c.id = fs.incumbent_company_id
LEFT JOIN sources s ON s.id = t.source_id
WHERE ${where.join('\n  AND ')}
`;
  return { text, values: p.values };
}

/** What the other notices of the same procedures say about extensions, latest notice first. */
export function buildProcedureExtensionQuery(procedureRefs: string[]): { text: string; values: unknown[] } {
  const p = new Params();
  const text = `
SELECT t.source_id, t.procedure_ref, t.extension_options, t.source_ref, t.url
FROM tenders t
WHERE t.procedure_ref IN (${procedureRefs.map((ref) => p.push(ref)).join(', ')})
  AND t.extension_options IS NOT NULL
ORDER BY t.publication_date DESC NULLS LAST, t.id DESC
`;
  return { text, values: p.values };
}

/** Award rows whose own notice is silent take the extensions of their procedure. */
async function fillExtensions(db: Db, rows: Array<Record<string, unknown>>): Promise<Array<Record<string, unknown>>> {
  const silent = rows.filter((row) => row.extension_options == null && typeof row.procedure_ref === 'string');
  if (silent.length === 0) return rows;
  const query = buildProcedureExtensionQuery([...new Set(silent.map((row) => row.procedure_ref as string))]);
  const found = (await db.query(query.text, query.values)).rows as Array<Record<string, unknown>>;
  return rows.map((row) => {
    if (row.extension_options != null || row.procedure_ref == null) return row;
    const notice = found.find((n) => n.procedure_ref === row.procedure_ref && Number(n.source_id) === Number(row.source_id));
    return notice
      ? { ...row, extension_options: notice.extension_options, extension_source_ref: notice.source_ref, extension_url: notice.url }
      : row;
  });
}

export function buildRenewalCountQuery(q: RadarPreviewQuery): { text: string; values: unknown[] } {
  const p = new Params();
  const text = `
SELECT count(DISTINCT a.tender_id)::int AS n
${RENEWAL_FROM}
WHERE ${renewalWhere(q, p).join('\n  AND ')}
`;
  return { text, values: p.values };
}

/** Collapse awards to one row per procedure: the first to end, then the largest known amount, then a known supplier. */
function collapseProcedures(rows: Array<Record<string, unknown>>, tenderIds: number[]): Array<Record<string, unknown>> {
  const groups = new Map<number, Array<Record<string, unknown>>>();
  for (const row of rows) {
    const id = Number(row.tender_id);
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return tenderIds.flatMap((id) => {
    const group = groups.get(id);
    if (!group) return [];
    const [lead] = [...group].sort(
      (a, b) =>
        String(dateStr(a.headline_end ?? a.contract_end)).localeCompare(String(dateStr(b.headline_end ?? b.contract_end))) ||
        (contractAmount(b.contract_value) ?? 0) - (contractAmount(a.contract_value) ?? 0) ||
        Number(a.incumbent_id == null) - Number(b.incumbent_id == null) ||
        Number(a.id) - Number(b.id),
    );
    const suppliers = new Set(group.map((row) => row.incumbent_id).filter((v) => v != null).map(Number));
    return [{ ...mapRenewal(lead), procedure: { awards: group.length, suppliers: suppliers.size } }];
  });
}

/** Known EUR amounts below this stay out of the public sample when larger rows exist. */
export const OPPORTUNITY_PREVIEW_MIN_EUR = 50_000;
const OPPORTUNITY_CANDIDATE_LIMIT = 240;
const OPPORTUNITY_MAX_PER_COUNTRY = 2;
const MAJOR_MARKETS = new Set(['ES', 'DE', 'FR', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'SE']);

function opportunityCountry(row: Record<string, unknown>): string {
  const nuts = typeof row.nuts === 'string' ? row.nuts.trim().toUpperCase() : '';
  if (nuts.length >= 2) return nuts.slice(0, 2) === 'EL' ? 'GR' : nuts.slice(0, 2);
  return 'EU';
}

function opportunityRank(row: Record<string, unknown>): number {
  const value = contractAmount(row.estimated_value);
  const currency = typeof row.currency === 'string' ? row.currency : null;
  const tiny = value != null && currency === 'EUR' && value < OPPORTUNITY_PREVIEW_MIN_EUR;
  const source = String(row.source_code ?? '');
  const country = opportunityCountry(row);
  let score = 0;
  if (tiny) score += 100;
  if (source !== 'ted' && source !== 'placsp') score += 20;
  if (MAJOR_MARKETS.has(country)) score -= 4;
  if (value == null) score += 5;
  return score;
}

/** Representative public sample: real open tenders, diversified, preferring material EU/ES rows. */
export function selectOpportunityPreviewRows(
  candidates: Array<Record<string, unknown>>,
  limit = RADAR_PREVIEW_LIMIT,
): Array<Record<string, unknown>> {
  const ranked = [...candidates].sort(
    (a, b) =>
      opportunityRank(a) - opportunityRank(b) ||
      String(a.deadline ?? '').localeCompare(String(b.deadline ?? '')) ||
      Number(b.id) - Number(a.id),
  );
  const picked: Array<Record<string, unknown>> = [];
  const used = new Set<number>();
  const perCountry = new Map<string, number>();
  const take = (row: Record<string, unknown>, maxPerCountry: number | null) => {
    if (picked.length >= limit) return;
    const id = Number(row.id);
    if (used.has(id)) return;
    const country = opportunityCountry(row);
    const seen = perCountry.get(country) ?? 0;
    if (maxPerCountry !== null && seen >= maxPerCountry) return;
    used.add(id);
    perCountry.set(country, seen + 1);
    picked.push(row);
  };
  for (const row of ranked) take(row, 1);
  for (const row of ranked) take(row, OPPORTUNITY_MAX_PER_COUNTRY);
  for (const row of ranked) take(row, null);
  return picked;
}

export function buildOpportunityPreviewQuery(q: RadarPreviewQuery): { text: string; values: unknown[] } {
  const p = new Params();
  const prefixes = prefixesFor(q.cpv);
  const where = [
    likeClause('t.cpv_main', prefixes, p),
    `(${p.push(q.buyer ?? '')} = '' OR lower(coalesce(b.name, '')) LIKE '%' || lower(${p.push(q.buyer ?? '')}) || '%')`,
    ...regionClause("coalesce(t.nuts, '')", q.region, p),
    't.deadline IS NOT NULL AND CAST(t.deadline AS date) >= CURRENT_DATE',
  ];
  const text = `
SELECT
  t.id, t.title, t.cpv_main, t.estimated_value, t.currency, t.publication_date, t.deadline,
  t.nuts, t.source_ref, t.url AS tender_url,
  s.code AS source_code,
  b.name AS buyer_name
FROM tenders t
JOIN sources s ON s.id = t.source_id
LEFT JOIN buyers b ON b.id = t.buyer_id
WHERE ${where.join('\n  AND ')}
ORDER BY
  CASE WHEN t.estimated_value IS NOT NULL AND t.currency = 'EUR' AND t.estimated_value < ${OPPORTUNITY_PREVIEW_MIN_EUR} THEN 1 ELSE 0 END,
  CASE WHEN s.code IN ('ted', 'placsp') THEN 0 ELSE 1 END,
  t.deadline ASC, t.publication_date DESC, t.id DESC
LIMIT ${OPPORTUNITY_CANDIDATE_LIMIT}
`;
  return { text, values: p.values };
}

export function buildOpportunityCountQuery(q: RadarPreviewQuery): { text: string; values: unknown[] } {
  const p = new Params();
  const prefixes = prefixesFor(q.cpv);
  const where = [
    likeClause('t.cpv_main', prefixes, p),
    `(${p.push(q.buyer ?? '')} = '' OR lower(coalesce(b.name, '')) LIKE '%' || lower(${p.push(q.buyer ?? '')}) || '%')`,
    ...regionClause("coalesce(t.nuts, '')", q.region, p),
    't.deadline IS NOT NULL AND CAST(t.deadline AS date) >= CURRENT_DATE',
  ];
  const text = `
SELECT count(*)::int AS n
FROM tenders t
LEFT JOIN buyers b ON b.id = t.buyer_id
WHERE ${where.join('\n  AND ')}
`;
  return { text, values: p.values };
}

function sourceUrl(code: string | null, sourceRef: string | null, stored: string | null): string | null {
  return publicNoticeUrl(code, sourceRef, stored);
}

/**
 * Extensions the source reports, or null when it does not. The latest end is
 * calculated, and only when the notice states the length. It is left out when
 * the end shown is already the 48-month framework limit.
 */
function mapExtension(row: Record<string, unknown>, source: string | null): Record<string, unknown> | null {
  const options = row.extension_options as ExtensionOptions | null | undefined;
  if (!options) return null;
  if (options.allowed === null && options.extension_months === null && options.text === null) return null;
  const end = dateStr(row.headline_end ?? row.contract_end);
  const capped = (row.basis as { rule?: unknown } | null)?.rule === 'lcsp_48m_cap';
  const sourceRef = ((row.extension_source_ref ?? row.tender_source_ref) as string) ?? null;
  return {
    ...options,
    latest_end_date: end && options.extension_months && !capped ? addMonthsIso(end, options.extension_months) : null,
    source_ref: sourceRef,
    url: sourceUrl(source, sourceRef, ((row.extension_url ?? row.tender_url) as string) ?? null),
  };
}

function extractClauseProvenance(row: Record<string, unknown>): Record<string, unknown> | null {
  const basis = row.basis as { provenance?: Record<string, unknown> } | null | undefined;
  if (basis?.provenance && typeof basis.provenance === 'object') return basis.provenance;
  const opts = row.extension_options as ExtensionOptions | null | undefined;
  const prov = opts?.pdf_timing?.provenance ?? opts?.provenance ?? null;
  return prov ? { ...prov } : null;
}

function displayedConfidence(row: Record<string, unknown>): { confidence: string | null; basis: unknown } {
  return displayedSignalConfidence(
    row.signal_type,
    (row.confidence as string) ?? null,
    (row.extension_options as ExtensionOptions | null | undefined) ?? null,
    row.basis ?? null,
  );
}

function mapRenewal(row: Record<string, unknown>): Record<string, unknown> {
  const source = (row.source_code as string) ?? null;
  const sourceRef = (row.tender_source_ref as string) ?? null;
  const displayed = displayedConfidence(row);
  return {
    sample: true,
    id: Number(row.id),
    signal_type: String(row.signal_type),
    cpv: (row.cpv as string) ?? null,
    window_start: dateStr(row.window_start),
    window_end: dateStr(row.window_end),
    confidence: displayed.confidence,
    buyer:
      row.buyer_name != null
        ? {
            id: row.buyer_id != null ? Number(row.buyer_id) : null,
            name: String(row.buyer_name),
            country: (row.buyer_country as string) ?? null,
          }
        : null,
    incumbent:
      row.incumbent_name != null
        ? { id: row.incumbent_id != null ? Number(row.incumbent_id) : null, name: String(row.incumbent_name) }
        : null,
    contract:
      row.contract_title != null || row.contract_value != null || row.contract_end != null
        ? {
            title: (row.contract_title as string) ?? null,
            value: contractAmount(row.contract_value),
            currency: (row.contract_currency as string) ?? null,
            ...headlineEndDate(dateStr(row.headline_end ?? row.contract_end), row.basis),
            extension: mapExtension(row, source),
            value_kind: amountKind(row.contract_framework === true || row.contract_framework === 't'),
            value_caveat:
              row.contract_framework === true || row.contract_framework === 't'
                ? 'Framework agreement values are ceiling amounts, not actual expenditure.'
                : null,
          }
        : null,
    source,
    source_ref: sourceRef,
    url: sourceUrl(source, sourceRef, (row.tender_url as string) ?? null),
    basis: displayed.basis,
    calculation: calculationFromBasis(displayed.basis),
    provenance: extractClauseProvenance(row),
  };
}

function mapOpportunity(row: Record<string, unknown>): Record<string, unknown> {
  const source = (row.source_code as string) ?? null;
  const sourceRef = (row.source_ref as string) ?? null;
  return {
    sample: true,
    id: Number(row.id),
    title: (row.title as string) ?? null,
    cpv: (row.cpv_main as string) ?? null,
    buyer: row.buyer_name != null ? { name: String(row.buyer_name) } : null,
    estimated_value: contractAmount(row.estimated_value),
    currency: (row.currency as string) ?? null,
    published_at: dateStr(row.publication_date),
    deadline: row.deadline ? new Date(row.deadline as string).toISOString() : null,
    region: (row.nuts as string) ?? null,
    source,
    source_ref: sourceRef,
    url: sourceUrl(source, sourceRef, (row.tender_url as string) ?? null),
  };
}

export async function radarPreviewData(
  db: Db,
  q: RadarPreviewQuery,
  limit = RADAR_PREVIEW_LIMIT,
): Promise<Record<string, unknown>> {
  const procedureQuery = buildRenewalProcedureQuery(q, limit);
  const renewalCount = buildRenewalCountQuery(q);
  const opportunitiesQuery = buildOpportunityPreviewQuery(q);
  const opportunityCount = buildOpportunityCountQuery(q);
  const [procedures, renewalTotal, opportunities, opportunityTotal] = await Promise.all([
    db.query(procedureQuery.text, procedureQuery.values),
    db.query(renewalCount.text, renewalCount.values),
    db.query(opportunitiesQuery.text, opportunitiesQuery.values),
    db.query(opportunityCount.text, opportunityCount.values),
  ]);
  const tenderIds = procedures.rows.map((row) => Number(row.tender_id));
  let renewalRows: Array<Record<string, unknown>> = [];
  if (tenderIds.length > 0) {
    const awardsQuery = buildRenewalPreviewQuery(q, tenderIds);
    const awards = await db.query(awardsQuery.text, awardsQuery.values);
    renewalRows = collapseProcedures(await fillExtensions(db, awards.rows as Array<Record<string, unknown>>), tenderIds);
    const minRank = { low: 1, medium: 2, high: 3 }[q.min_confidence ?? 'medium'] ?? 2;
    renewalRows = renewalRows.filter((row) => ({ low: 1, medium: 2, high: 3 }[String(row.confidence)] ?? 0) >= minRank);
  }
  const opportunityRows = selectOpportunityPreviewRows(opportunities.rows as Array<Record<string, unknown>>).map((row) =>
    mapOpportunity(row),
  );
  return {
    note: RADAR_NOTE,
    filters: {
      cpv: q.cpv ?? null,
      cpv_prefixes: prefixesFor(q.cpv),
      buyer: q.buyer ?? null,
      region: q.region ?? null,
      window_months: q.window_months,
      min_confidence: q.min_confidence ?? 'medium',
      window_start: radarWindow(q.window_months).from,
      window_end: windowCutoffIso(q.window_months),
    },
    renewals: {
      rows: renewalRows,
      shown: renewalRows.length,
      total: Number(renewalTotal.rows[0]?.n ?? 0),
    },
    opportunities: {
      rows: opportunityRows,
      shown: opportunityRows.length,
      total: Number(opportunityTotal.rows[0]?.n ?? 0),
    },
    methodology: RENEWALS_METHODOLOGY,
  };
}

/** Columns the landing advertises as trial-gated: anonymous preview never returns them. */
export const PUBLIC_PREVIEW_LOCKED_FIELDS = ['buyer_history', 'incumbent', 'extension_terms'] as const;

/**
 * Redact the anonymous public sample: the landing shows incumbent, verified
 * extension terms and buyer history as locked trial columns, so their values
 * must not travel in GET /v1/radar/preview. Trial/plan callers (GET
 * /v1/radar/list, GET /v1/renewals, MCP) still receive the full rows.
 */
export function redactPublicPreview(data: Record<string, unknown>): Record<string, unknown> {
  const renewals = data.renewals as { rows?: Array<Record<string, unknown>> } | undefined;
  if (!renewals || !Array.isArray(renewals.rows)) return data;
  return {
    ...data,
    renewals: {
      ...renewals,
      rows: renewals.rows.map((row) => {
        const out: Record<string, unknown> = { ...row, locked: [...PUBLIC_PREVIEW_LOCKED_FIELDS] };
        delete out.incumbent;
        if (row.contract && typeof row.contract === 'object') {
          const contract = { ...(row.contract as Record<string, unknown>) };
          const ext = contract.extension;
          if (ext && typeof ext === 'object') {
            const allowed = (ext as Record<string, unknown>).allowed;
            // 1-bit teaser only ("with extension terms"): no count, months or text.
            contract.extension = { allowed: allowed === true ? true : allowed === false ? false : null };
          } else {
            contract.extension = null;
          }
          out.contract = contract;
        }
        if (row.basis && typeof row.basis === 'object') {
          const basis = { ...(row.basis as Record<string, unknown>) };
          delete basis.incumbent_company_id;
          out.basis = basis;
        }
        return out;
      }),
    },
  };
}

function provenanceOf(data: Record<string, unknown>): Provenance[] {
  const out: Provenance[] = [];
  const take = (rows: Array<{ source?: string | null; source_ref?: string | null }>) => {
    for (const row of rows) {
      if (out.length >= 10) return;
      if (row.source && row.source_ref) out.push({ source: row.source, source_ref: row.source_ref });
    }
  };
  const renewals = data.renewals as { rows: Array<{ source?: string | null; source_ref?: string | null }> };
  const opportunities = data.opportunities as { rows: Array<{ source?: string | null; source_ref?: string | null }> };
  take(renewals.rows);
  take(opportunities.rows);
  return out;
}

export function radarPreviewHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const q = radarPreviewQuerySchema.parse(req.query);
    const data = await radarPreviewData(ctx.db, q);
    const renewals = data.renewals as { total: number };
    const opportunities = data.opportunities as { total: number };
    req.zeroResult = renewals.total === 0 && opportunities.total === 0;
    return reply.send(
      envelope(req, redactPublicPreview(data), {
        provenance: provenanceOf(data),
        meta: { methodology: RENEWALS_METHODOLOGY, generated_at: new Date().toISOString(), sample: true },
      }),
    );
  };
}
