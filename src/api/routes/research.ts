// POST /v1/research — deterministic high-level EU procurement intelligence.
// NO LLM, NO external APIs: every finding comes from the local database through
// the same builders/mappers as the raw endpoints, and confidence is an
// evidence-strength heuristic over the findings themselves (see
// computeResearchConfidence). Shared by the REST handler and the MCP `research`
// tool via researchData().
//
// The topic is interpreted first (src/domain/research-topic.ts): a country
// name becomes a region filter, domain words expand to cross-language search
// phrases, and the remaining words drive name matching. The literal topic is
// always tried first. A brief with no findings is refunded.

import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Provenance } from '../../domain/types.js';
import type { Db } from '../../db/client.js';
import { interpretResearchTopic, type InterpretedTopic } from '../../domain/research-topic.js';
import {
  dateStr,
  envelope,
  num,
  publicNoticeUrl,
  tedUrl,
  validate,
  type RouteCtx,
} from './common.js';
import { buildSearchQuery, mapSearchRow, type SearchRow } from './search.js';
import { buildRenewalsQuery, mapRenewalRow } from './renewals.js';
import { COMPANY_AGG_SQL, OPPORTUNITIES_SQL, SCORE_EXPLANATION } from './companies.js';
import { searchQuerySchema, renewalsQuerySchema } from '../validate.js';

export const researchBodySchema = z.object({
  query: z.string().trim().min(1, 'query is required').max(200, 'query must be at most 200 characters'),
  limit: z.coerce.number().int().min(1, 'limit must be ≥ 1').max(10, 'limit must be ≤ 10').default(5),
});

export type ResearchBody = z.infer<typeof researchBodySchema>;

export const researchBodyValidation = validate(researchBodySchema, 'body');

/** How recent a tender must be to count as evidence for confidence. */
export const TENDERS_WINDOW_DAYS = 90;
/** Renewal signals are looked at within this forward window (matches /v1/renewals). */
export const RENEWALS_WINDOW_DAYS = 365;

/** Endpoints whose empty answer is refunded: a brief with no findings is
 *  worth nothing to the caller, so a reversible charge is given back. */
export const ZERO_RESULT_REFUND_ENDPOINTS = ['POST /v1/research'] as const;

export function isZeroResultRefundEndpoint(endpointKey: string): boolean {
  return (ZERO_RESULT_REFUND_ENDPOINTS as readonly string[]).includes(endpointKey);
}

export const RESEARCH_METHODOLOGY =
  'Deterministic high-level EU procurement intelligence over the EU Tenders AI database: ' +
  'the topic is interpreted before querying (country names become a NUTS region filter, ' +
  'domain words expand to cross-language search phrases, remaining words match names; ' +
  'the literal topic is always tried first), then ' +
  'tenders (full-text match on title/description, published within the last 90 days), ' +
  'renewal signals (forecast_signals in a 12-month window, relevance-filtered on incumbent/buyer/contract), ' +
  'company opportunities (open tenders similarity-ranked for companies whose name matches a topic keyword), ' +
  'and active buyers (award activity for buyers whose name matches a topic keyword). ' +
  'Confidence is an evidence-strength heuristic over distinct finding types with recent data — NOT a probability estimate. ' +
  'A brief with no findings refunds a reversible charge.';

// --- shared shapes -------------------------------------------------------------

export interface ResearchFinding {
  type: 'tender' | 'renewal' | 'opportunity' | 'buyer';
  title: string;
  detail: string;
  source: string;
  source_ref: string;
  timestamp: string;
  evidence: string[];
}

export interface ResearchInterpretation {
  original: string;
  region: string | null;
  phrases_tried: string[];
  keywords: string[];
}

export interface ResearchData {
  topic: string;
  confidence: 'low' | 'medium' | 'high';
  summary: string;
  findings: ResearchFinding[];
  windows: { tenders_days: number; renewals_days: number };
  interpreted: ResearchInterpretation;
}

// --- pure helpers ---------------------------------------------------------------

/**
 * Evidence-strength confidence: count distinct finding types with at least one
 * finding whose timestamp falls within the last 90 days. ≥2 types → high,
 * exactly 1 → medium, else low. Deterministic and explainable; NOT a
 * probability.
 */
export function computeResearchConfidence(
  findings: ResearchFinding[],
  now: Date = new Date(),
): 'low' | 'medium' | 'high' {
  const cutoff = new Date(now.getTime() - TENDERS_WINDOW_DAYS * 86_400_000);
  const recentTypes = new Set<string>();
  for (const f of findings) {
    if (!f.timestamp) continue;
    const t = new Date(f.timestamp);
    if (Number.isNaN(t.getTime()) || t < cutoff) continue;
    recentTypes.add(f.type);
  }
  if (recentTypes.size >= 2) return 'high';
  if (recentTypes.size === 1) return 'medium';
  return 'low';
}

/** Days between `now` and the oldest observed tender timestamp, capped at the
 *  configured window. Used so the summary's "in the last N days" reflects real
 *  data, never a fabricated number. */
export function tenderWindowDays(
  timestamps: string[],
  now: Date,
  maxDays: number = TENDERS_WINDOW_DAYS,
): number {
  const times = timestamps.map((t) => new Date(t).getTime()).filter((t) => Number.isFinite(t));
  if (times.length === 0) return maxDays;
  const oldest = Math.min(...times);
  const days = Math.max(1, Math.ceil((now.getTime() - oldest) / 86_400_000));
  return Math.min(days, maxDays);
}

/** Renewal relevance filter: does the signal mention any of the given terms
 *  (a single term or a list from the interpreted topic) in incumbent, buyer or
 *  contract title? Pure and unit-testable. */
export function renewalRelevant(row: Record<string, unknown>, query: string | string[]): boolean {
  const terms = (Array.isArray(query) ? query : [query])
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
  if (terms.length === 0) return false;
  const incumbent = row.incumbent as { name?: string | null } | null;
  const buyer = row.buyer as { name?: string | null } | null;
  const contract = row.contract as { title?: string | null } | null;
  const haystacks = [incumbent?.name, buyer?.name, contract?.title]
    .filter((s): s is string => typeof s === 'string' && s.length > 0)
    .map((s) => s.toLowerCase());
  return haystacks.some((s) => terms.some((term) => s.includes(term)));
}

export function buildResearchSummary(
  topic: string,
  counts: { tenders: number; renewals: number; opportunities: number; buyers: number },
  tenderDays: number,
  findings: ResearchFinding[],
): string {
  const header =
    `Recent EU procurement activity for "${topic}": ${counts.tenders} tender(s) published in the last ` +
    `${tenderDays} day(s), ${counts.renewals} renewal signal(s), ${counts.opportunities} company opportunity, ` +
    `${counts.buyers} active buyer(s).`;
  if (findings.length === 0) {
    return `${header} No recent matches were found; try a different topic.`;
  }
  const bullets = findings.slice(0, 3).map((f) => `- [${f.type}] ${f.title}`);
  return [header, ...bullets].join('\n');
}

export function provenanceFromFindings(findings: ResearchFinding[]): Provenance[] {
  const seen = new Map<string, Provenance>();
  for (const f of findings) {
    const key = `${f.source}|${f.source_ref}`;
    if (!seen.has(key)) seen.set(key, { source: f.source, source_ref: f.source_ref });
  }
  return [...seen.values()].slice(0, 10);
}

// --- data legs ------------------------------------------------------------------

/** Look up tender source codes + stored URLs for a batch of tender ids. */
async function tenderSources(
  db: Db,
  ids: number[],
): Promise<Map<number, { source_code: string; url: string | null }>> {
  if (ids.length === 0) return new Map();
  const res = await db.query(
    `SELECT t.id, s.code AS source_code, t.url
     FROM tenders t
     JOIN sources s ON s.id = t.source_id
     WHERE t.id = ANY($1::bigint[])`,
    [ids],
  );
  const m = new Map<number, { source_code: string; url: string | null }>();
  for (const r of res.rows) {
    m.set(Number(r.id), { source_code: String(r.source_code), url: (r.url as string) ?? null });
  }
  return m;
}

async function loadTenderFindings(
  db: Db,
  topic: InterpretedTopic,
  limit: number,
): Promise<{ findings: ResearchFinding[]; phrasesTried: string[] }> {
  const phrasesTried: string[] = [];
  const rows: SearchRow[] = [];
  const seen = new Set<number>();
  for (const phrase of topic.phrases) {
    phrasesTried.push(phrase);
    const q = searchQuerySchema.parse({
      type: 'tender',
      q: phrase,
      page: 1,
      size: limit,
      ...(topic.region ? { region: topic.region } : {}),
    });
    const { text, values } = buildSearchQuery(q);
    const res = await db.query(text, values);
    for (const r of res.rows) {
      const row = mapSearchRow('tender', r);
      const id = row.tender_id ?? row.id;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
      if (rows.length >= limit) break;
    }
    if (rows.length >= limit) break;
  }
  if (rows.length === 0) return { findings: [], phrasesTried };
  const srcs = await tenderSources(db, rows.map((r) => r.tender_id ?? r.id));
  const findings = rows.map((r) => {
    const s = srcs.get(r.tender_id ?? r.id);
    const ref = r.source_ref ?? r.tender_source_ref ?? null;
    const url = publicNoticeUrl(s?.source_code, ref, (s?.url ?? null) as string | null);
    return {
      type: 'tender' as const,
      title: r.title ?? `Tender ${r.id}`,
      detail:
        `Tender ${r.id}: ${r.cpv ?? 'no CPV code'}; ` +
        `${r.value != null ? `estimated value ${r.currency ?? 'EUR'} ${r.value}` : 'value not disclosed'}.`,
      source: s?.source_code ?? 'ted',
      source_ref: url ?? ref ?? String(r.id),
      timestamp: r.date ?? '',
      evidence: [`tender: ${r.title ?? r.id}`],
    };
  });
  return { findings, phrasesTried };
}

async function loadRenewalFindings(
  db: Db,
  topic: InterpretedTopic,
  limit: number,
): Promise<ResearchFinding[]> {
  const q = renewalsQuerySchema.parse({
    page: 1,
    size: 20,
    min_confidence: 'low',
    ...(topic.region ? { region: topic.region } : {}),
  });
  const { text, values } = buildRenewalsQuery(q);
  const res = await db.query(text, values);
  const terms = topic.phrases.length > 0 ? topic.phrases : topic.keywords;
  const rows = res.rows.map(mapRenewalRow).filter((r) => renewalRelevant(r, terms));
  return rows.slice(0, limit).map((r) => {
    const basis = (r.basis as Record<string, unknown> | null) ?? {};
    const incumbent = r.incumbent as { name?: string | null } | null;
    const buyer = r.buyer as { name?: string | null } | null;
    const contract = r.contract as { title?: string | null } | null;
    const tenderRef = basis.tender_source_ref as string | undefined;
    const awardRef = basis.source_ref as string | undefined;
    const ref = tenderRef ?? awardRef;
    return {
      type: 'renewal' as const,
      title: `Renewal signal: ${contract?.title ?? incumbent?.name ?? buyer?.name ?? `signal ${r.id}`}`,
      detail:
        `${String(r.signal_type) === 'recurrence' ? 'buyer award pattern (not a contract expiry)' : String(r.signal_type)}; ` +
        `window ${r.window_start} to ${r.window_end}; ` +
        `incumbent ${incumbent?.name ?? 'unknown'}; buyer ${buyer?.name ?? 'unknown'}` +
        `${(r.contract as { value_caveat?: string | null } | null)?.value_caveat ? `; ${(r.contract as { value_caveat?: string | null }).value_caveat}` : ''}.`,
      source: 'signal',
      source_ref: ref ? (tedUrl(ref) ?? ref) : `signal-${r.id}`,
      timestamp: (String(r.computed_at ?? r.window_start ?? '')).slice(0, 10),
      evidence: [`confidence: ${r.confidence}`, `basis: ${JSON.stringify(basis)}`],
    };
  });
}

/** Companies whose normalized name contains any topic keyword (case-insensitive). */
async function matchCompanies(
  db: Db,
  keywords: string[],
): Promise<Array<{ id: number; name: string; country: string | null }>> {
  const found: Array<{ id: number; name: string; country: string | null }> = [];
  const seen = new Set<number>();
  for (const keyword of keywords) {
    if (found.length >= 3) break;
    const res = await db.query(
      `SELECT c.id, c.name, c.country
       FROM companies c
       WHERE c.name_norm LIKE '%' || lower(unaccent($1)) || '%'
       ORDER BY c.id
       LIMIT 3`,
      [keyword.trim().toLowerCase()],
    );
    for (const r of res.rows) {
      const id = Number(r.id);
      if (seen.has(id)) continue;
      seen.add(id);
      found.push({
        id,
        name: String(r.name),
        country: (r.country as string) ?? null,
      });
      if (found.length >= 3) break;
    }
  }
  return found;
}

async function loadOpportunityFindings(
  db: Db,
  topic: InterpretedTopic,
  limit: number,
): Promise<ResearchFinding[]> {
  const companies = await matchCompanies(db, topic.keywords);
  if (companies.length === 0) return [];
  const ctxs: Array<{
    row: Record<string, unknown>;
    company: { name: string };
    wins: number;
    total_value: number | null;
  }> = [];
  for (const c of companies) {
    const [oppRes, aggRes] = await Promise.all([
      db.query(OPPORTUNITIES_SQL, [c.id, 2, 0]),
      db.query(COMPANY_AGG_SQL, [c.id]),
    ]);
    const agg = aggRes.rows[0];
    const wins = Number(agg?.wins ?? 0);
    const totalValue = num(agg?.total_value);
    for (const r of oppRes.rows) {
      ctxs.push({ row: r, company: c, wins, total_value: totalValue });
    }
  }
  if (ctxs.length === 0) return [];
  const srcs = await tenderSources(
    db,
    ctxs.map((x) => Number(x.row.id)),
  );
  return ctxs.slice(0, limit).map((x) => {
    const r = x.row;
    const s = srcs.get(Number(r.id));
    const ref = (r.source_ref as string) ?? null;
    const url = publicNoticeUrl(s?.source_code, ref, (r.url as string | null) ?? (s?.url ?? null));
    return {
      type: 'opportunity' as const,
      title: (r.title as string) ?? `Opportunity ${r.id}`,
      detail: `Open opportunity for ${x.company.name} matching its historical CPV/buyer profile.`,
      source: s?.source_code ?? 'ted',
      source_ref: url ?? ref ?? String(r.id),
      timestamp: dateStr(r.publication_date) ?? '',
      evidence: [
        `company: ${x.company.name}`,
        `wins: ${x.wins}`,
        `total_value: ${x.total_value ?? 'unknown'}`,
        `score: ${String(r.score)} (${SCORE_EXPLANATION})`,
      ],
    };
  });
}

async function loadBuyerFindings(
  db: Db,
  topic: InterpretedTopic,
  limit: number,
): Promise<ResearchFinding[]> {
  const findings: ResearchFinding[] = [];
  const seen = new Set<number>();
  for (const keyword of topic.keywords) {
    if (findings.length >= limit) break;
    const res = await db.query(
      `SELECT b.id, b.name, b.country, b.source_ref, s.code AS source_code,
              (SELECT count(*)::int FROM awards a JOIN tenders t2 ON t2.id = a.tender_id WHERE t2.buyer_id = b.id) AS awards_total,
              (SELECT max(a2.award_date) FROM awards a2 JOIN tenders t3 ON t3.id = a2.tender_id WHERE t3.buyer_id = b.id) AS last_award_date
       FROM buyers b
       JOIN sources s ON s.id = b.source_id
       WHERE b.name_norm LIKE '%' || lower(unaccent($1)) || '%'
       ORDER BY b.id
       LIMIT 3`,
      [keyword.trim().toLowerCase()],
    );
    for (const r of res.rows) {
      const id = Number(r.id);
      if (seen.has(id)) continue;
      seen.add(id);
      findings.push({
        type: 'buyer' as const,
        title: `Active buyer: ${String(r.name)}`,
        detail: `${String(r.name)}${r.country ? ` (${String(r.country)})` : ''} has ${Number(r.awards_total ?? 0)} recorded award(s).`,
        source: String(r.source_code),
        source_ref: (r.source_ref as string) ?? `buyer-${id}`,
        timestamp: dateStr(r.last_award_date) ?? '',
        evidence: [
          `buyer: ${String(r.name)}`,
          `awards_total: ${Number(r.awards_total ?? 0)}`,
          `country: ${(r.country as string) ?? 'unknown'}`,
        ],
      });
      if (findings.length >= limit) break;
    }
  }
  return findings;
}

// --- orchestration ---------------------------------------------------------------

/**
 * The shared research pipeline (REST handler + MCP tool). Interprets the topic,
 * runs the four legs in parallel, computes confidence over the FULL findings
 * set, then caps the returned array at `limit`. Counts in the summary come from
 * real leg results.
 */
export async function researchData(
  db: Db,
  query: string,
  limit: number,
  now: Date = new Date(),
): Promise<ResearchData> {
  const topic = query.trim();
  const interpreted = interpretResearchTopic(topic);
  const [tenderLeg, renewals, opportunities, buyers] = await Promise.all([
    loadTenderFindings(db, interpreted, limit),
    loadRenewalFindings(db, interpreted, limit),
    loadOpportunityFindings(db, interpreted, limit),
    loadBuyerFindings(db, interpreted, limit),
  ]);
  const tenders = tenderLeg.findings;
  const all = [...tenders, ...renewals, ...opportunities, ...buyers];
  const counts = {
    tenders: tenders.length,
    renewals: renewals.length,
    opportunities: opportunities.length,
    buyers: buyers.length,
  };
  return {
    topic,
    confidence: computeResearchConfidence(all, now),
    summary: buildResearchSummary(
      topic,
      counts,
      tenderWindowDays(tenders.map((f) => f.timestamp), now),
      all,
    ),
    findings: all.slice(0, limit),
    windows: { tenders_days: TENDERS_WINDOW_DAYS, renewals_days: RENEWALS_WINDOW_DAYS },
    interpreted: {
      original: interpreted.original,
      region: interpreted.region,
      phrases_tried: tenderLeg.phrasesTried,
      keywords: interpreted.keywords,
    },
  };
}

// --- REST handler ----------------------------------------------------------------

const RESEARCH_ENDPOINT = 'POST /v1/research';

export function researchHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const { query, limit } = researchBodySchema.parse(req.body);
    const now = new Date();
    const data = await researchData(ctx.db, query, limit, now);
    const zero = data.findings.length === 0;
    req.zeroResult = zero;

    // A brief with no findings is worth nothing to the caller: give a
    // reversible charge back exactly once and report it in meta.
    let refunded = false;
    const debit = req.payment?.debit;
    if (zero && req.payment?.paid && debit && ctx.refund && isZeroResultRefundEndpoint(RESEARCH_ENDPOINT)) {
      try {
        refunded = await ctx.refund(debit);
      } catch (err) {
        ctx.log.warn('payment_refund_failed', {
          endpoint: debit.endpoint,
          provider: debit.provider,
          amount_cents: debit.amountCents,
          error: String(err),
        });
      }
      if (refunded) {
        req.payment = {
          ...req.payment,
          paid: false,
          debit: undefined,
          refunded: true,
          refundReason: 'no_findings',
        };
      }
    }

    ctx.metrics.inc('api_requests', { endpoint: RESEARCH_ENDPOINT });
    return reply.send(
      envelope(req, data, {
        provenance: provenanceFromFindings(data.findings),
        meta: {
          generated_at: now.toISOString(),
          methodology: RESEARCH_METHODOLOGY,
          refunded,
          ...(refunded ? { refund_reason: 'no_findings' } : {}),
        },
      }),
    );
  };
}
