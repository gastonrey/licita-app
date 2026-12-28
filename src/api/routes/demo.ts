// GET /v1/demo — a free, zero-cost sample of what the paid API returns (P0.4).
// The tender is the latest real CPV 48/72 notice. The renewal is the
// top-ranked open CPV 48/72 signal in the next 12 months. Either is
// null when the index has no such row. Nothing is invented.

import type { FastifyReply, FastifyRequest } from 'fastify';
import { ENDPOINT_PRICES, type Provenance } from '../../domain/types.js';
import type { Db } from '../../db/client.js';
import { priceOverrides } from '../../pay/prices.js';
import { dateStr, envelope, notFound, num, publicNoticeUrl, type RouteCtx, HttpError, validate } from './common.js';
import { openWindowSql, renewalHorizonIso, SIGNAL_ORDER_SQL, sortRenewalRows } from './renewals.js';
import { z } from 'zod';
import { notifyLeadAck, notifyNewLead } from '../../obs/notify.js';
import { sendMetaCompleteRegistration } from '../../obs/meta-capi.js';
import { RETAINED_PLAN_SQL } from '../../domain/radar-subscription.js';
import { DEMO_REGION_CODE_SET } from '../../domain/regions.js';
import { DEMO_SOURCE_SQL, loadSourceMetadata } from '../../domain/coverage.js';

/** Supported signup radar NUTS codes (Spanish communities + EU countries). */
const optionalRegion = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.toUpperCase();
}, z.string().refine((value) => DEMO_REGION_CODE_SET.has(value), 'region must be a supported NUTS region').optional());

export const demoRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('invalid email'),
  region: optionalRegion,
  cpv: z
    .preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().regex(/^(48|72)$/, 'cpv must be 48 or 72').optional(),
    )
    .optional(),
  locale: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(['en', 'es']).optional(),
  ),
  utm_source: optionalAttr(200),
  utm_medium: optionalAttr(200),
  utm_campaign: optionalAttr(200),
  utm_content: optionalAttr(200),
  utm_term: optionalAttr(200),
  referrer: optionalAttr(500),
  landing_path: optionalAttr(500),
  event_id: optionalAttr(80),
  marketing_consent: z.boolean().optional(),
});

function optionalAttr(max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );
}
export const demoRequestValidation = validate(demoRequestSchema, 'body');

function absoluteEventUrl(baseUrl: string, landingPath: string | undefined): string | undefined {
  if (!landingPath) return undefined;
  if (/^https?:\/\//i.test(landingPath)) return landingPath;
  const origin = baseUrl.replace(/\/$/, '');
  if (!origin) return landingPath;
  return `${origin}${landingPath.startsWith('/') ? landingPath : `/${landingPath}`}`;
}

/** Lead lifecycle states (mirrors the migrations/008 CHECK domain). */
export const LEAD_STATUSES = ['new', 'contacted', 'used', 'paid', 'lost'] as const;
const leadStatus = z.enum(LEAD_STATUSES);

export const demoStatusParamSchema = z.object({ id: z.coerce.number().int().positive('id must be a positive integer') });
export const demoStatusParamValidation = validate(demoStatusParamSchema, 'params');
export const demoStatusSchema = z.object({ status: leadStatus });
export const demoStatusValidation = validate(demoStatusSchema, 'body');

export const demoListQuerySchema = z.object({
  status: leadStatus.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const demoListQueryValidation = validate(demoListQuerySchema, 'query');

const LEAD_ROW_SQL = 'id, email, channel, source_url, status, created_at';

export function channelFor(query: Record<string, unknown>, referer?: string): string {
  const source = typeof query.source === 'string' ? query.source.trim() : '';
  if (source.length > 0 && source.length <= 64) return source;
  return referer ? 'web' : 'direct';
}

export function demoRequestHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const body = req.body as {
      email: string;
      cpv?: string;
      region?: string;
      locale?: 'en' | 'es';
      utm_source?: string;
      utm_medium?: string;
      utm_campaign?: string;
      utm_content?: string;
      utm_term?: string;
      referrer?: string;
      landing_path?: string;
      event_id?: string;
      marketing_consent?: boolean;
    };
    const query = (req.query ?? {}) as Record<string, unknown>;
    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const sourceUrl = req.url.includes('?') ? req.url : referer ?? null;
    // A browser signup sends the stored first-touch attribution (landing_path
    // is always present). When it does, an absent referrer means the visit was
    // direct — do not fall back to the HTTP Referer header, which for a
    // same-origin fetch is the page itself. Non-JS form posts keep the header.
    const hasClientAttribution =
      body.landing_path !== undefined ||
      body.referrer !== undefined ||
      body.utm_source !== undefined ||
      body.utm_medium !== undefined ||
      body.utm_campaign !== undefined ||
      body.utm_content !== undefined ||
      body.utm_term !== undefined;
    const locale =
      body.locale ??
      (typeof referer === 'string' && /\/es(\/|$|\?)/.test(referer) ? 'es' : 'en');
    // Retention sweep (008 rule): purge only terminal leads older than 180
    // days. 'new' leads and active plans (the row is their weekly radar
    // membership and unsubscribe flag) are NEVER auto-deleted.
    // Best-effort: a sweep failure
    // must not block the capture (same spirit as the old unconditional DELETE).
    try {
      await ctx.db.query(
        `DELETE FROM demo_requests
         WHERE status IN ('contacted', 'used', 'paid', 'lost') AND created_at < now() - interval '180 days'
           AND lower(email) NOT IN (SELECT lower(email) FROM api_clients WHERE email IS NOT NULL AND ${RETAINED_PLAN_SQL})`,
      );
    } catch (err: unknown) {
      ctx.log.warn('demo retention sweep failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    // Duplicate email = "already requested": the unique index from 008 makes
    // the insert a no-op and the existing row is read back. Resubmission must
    // not error and must not re-notify.
    let inserted;
    try {
      inserted = await ctx.db.query(
        `INSERT INTO demo_requests (
           email, channel, source_url, cpv, region, locale,
           utm_source, utm_medium, utm_campaign, utm_content, utm_term, referrer, landing_path
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT DO NOTHING
         RETURNING ${LEAD_ROW_SQL}`,
        [
          body.email,
          channelFor(query, referer),
          sourceUrl,
          body.cpv ?? null,
          body.region ?? null,
          locale,
          body.utm_source ?? null,
          body.utm_medium ?? null,
          body.utm_campaign ?? null,
          body.utm_content ?? null,
          body.utm_term ?? null,
          hasClientAttribution ? (body.referrer ?? null) : (referer ?? null),
          body.landing_path ?? null,
        ],
      );
    } catch {
      try {
        inserted = await ctx.db.query(
          `INSERT INTO demo_requests (email, channel, source_url, cpv, region, locale) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT DO NOTHING
           RETURNING ${LEAD_ROW_SQL}`,
          [body.email, channelFor(query, referer), sourceUrl, body.cpv ?? null, body.region ?? null, locale],
        );
      } catch {
        inserted = await ctx.db.query(
          `INSERT INTO demo_requests (email, channel, source_url) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING
           RETURNING ${LEAD_ROW_SQL}`,
          [body.email, channelFor(query, referer), sourceUrl],
        );
      }
    }
    let lead = inserted.rows[0] as
      | { id: number; email: string; channel: string; source_url: string | null; status: string; created_at: unknown }
      | undefined;
    const isNew = lead !== undefined;
    if (!lead) {
      const existing = await ctx.db.query(
        `SELECT ${LEAD_ROW_SQL} FROM demo_requests WHERE lower(email) = $1`,
        [body.email],
      );
      lead = existing.rows[0];
    }
    if (!lead) {
      throw new HttpError(500, 'internal', 'Demo request could not be stored', 'Retry shortly or email us directly.');
    }
    if (isNew) {
      // Fire-and-forget: never block the request, never throw.
      notifyNewLead(ctx.db, req.log, lead, {
        notifyEmail: ctx.config.notifyEmail,
        resendApiKey: ctx.config.resendApiKey,
        resendFrom: ctx.config.resendFrom,
        baseUrl: ctx.config.baseUrl,
      });
      notifyLeadAck(req.log, lead, {
        notifyEmail: ctx.config.notifyEmail,
        resendApiKey: ctx.config.resendApiKey,
        resendFrom: ctx.config.resendFrom,
        demoAutoReplyEnabled: ctx.config.demoAutoReplyEnabled,
        baseUrl: ctx.config.baseUrl,
        calendarBookingUrl: ctx.config.calendarBookingUrl,
        locale,
      });
      if (body.marketing_consent === true && body.event_id) {
        sendMetaCompleteRegistration(req.log, {
          pixelId: ctx.config.metaPixelId,
          accessToken: ctx.config.metaCapiAccessToken,
          eventId: body.event_id,
          email: body.email,
          eventSourceUrl: absoluteEventUrl(ctx.config.baseUrl, body.landing_path),
        });
      }
    }
    if (String(req.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) {
      const successPath = locale === 'es' ? '/es?demo=success' : '/?demo=success';
      return reply.code(303).header('location', successPath).send();
    }
    return reply.code(201).send(envelope(req, lead, { meta: { price_usd: '0.00', paid: false } }));
  };
}

/** GET /v1/demo/requests — operator-only lead list (x-operator-key) with
 *  status filter + page/limit pagination, newest first. */
export function demoRequestsListHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const q = req.query as { status?: string; page: number; limit: number };
    const where = q.status ? 'WHERE status = $1' : '';
    const whereValues = q.status ? [q.status] : [];
    const [rows, count] = await Promise.all([
      ctx.db.query(
        `SELECT ${LEAD_ROW_SQL} FROM demo_requests ${where} ORDER BY id DESC LIMIT $${whereValues.length + 1} OFFSET $${whereValues.length + 2}`,
        [...whereValues, q.limit, (q.page - 1) * q.limit],
      ),
      ctx.db.query(`SELECT count(*)::int AS n FROM demo_requests ${where}`, whereValues),
    ]);
    const total = Number((count.rows[0] as { n: number } | undefined)?.n ?? 0);
    return reply.send(envelope(req, rows.rows, { page: q.page, total }));
  };
}

/** PATCH /v1/demo/requests/:id — operator-only status advance. Returns the
 *  updated row with explicit nulls in the standard envelope. */
export function demoRequestStatusHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: number };
    const { status } = req.body as { status: string };
    const res = await ctx.db.query(
      `UPDATE demo_requests SET status = $2 WHERE id = $1 RETURNING ${LEAD_ROW_SQL}`,
      [id, status],
    );
    const row = res.rows[0];
    if (!row) throw notFound('demo request');
    return reply.send(envelope(req, row));
  };
}

export const DEMO_TENDER_SQL = `
SELECT t.id, t.source_ref, t.title, t.cpv_main, t.estimated_value, t.currency,
       t.publication_date, t.url, s.code AS source_code,
       b.id AS buyer_id, b.name AS buyer_name, b.country AS buyer_country
FROM tenders t
JOIN sources s ON s.id = t.source_id
LEFT JOIN buyers b ON b.id = t.buyer_id
WHERE (t.cpv_main LIKE '48%' OR t.cpv_main LIKE '72%')
ORDER BY t.publication_date DESC NULLS LAST, t.id DESC
LIMIT 1
`;

export function demoRenewalSql(now = new Date()): string {
  return `
SELECT fs.id, fs.signal_type, fs.cpv, fs.window_start, fs.window_end, fs.confidence, fs.basis,
       c.name AS incumbent_name,
       ct.title AS contract_title, ct.end_date AS contract_end,
       s.code AS source_code, t.source_ref AS tender_source_ref, t.url AS tender_url
FROM forecast_signals fs
LEFT JOIN companies c ON c.id = fs.incumbent_company_id
LEFT JOIN contracts ct ON ct.id = fs.contract_id
LEFT JOIN awards a ON a.id = ct.award_id
LEFT JOIN tenders t ON t.id = a.tender_id
LEFT JOIN sources s ON s.id = t.source_id
WHERE (fs.cpv LIKE '48%' OR fs.cpv LIKE '72%')
  AND ${openWindowSql(`'${renewalHorizonIso(12, now)}'`)}
${SIGNAL_ORDER_SQL}
LIMIT 20
`;
}

export const DEMO_RENEWAL_SQL = demoRenewalSql();

export { DEMO_SOURCE_SQL };

/** The priced (non-free) endpoints, merged with config overrides, sorted. Pure. */
export function pricedEndpoints(
  overrides: Record<string, string>,
): Array<{ endpoint: string; price_usd: string }> {
  const merged = { ...ENDPOINT_PRICES, ...overrides };
  return Object.entries(merged)
    .filter(([, price]) => price !== '0.00')
    .map(([endpoint, price_usd]) => ({ endpoint, price_usd }))
    .sort((a, b) => a.endpoint.localeCompare(b.endpoint));
}

/** The demo payload: note + priced endpoints + single samples (or null when
 *  the database is empty). No fabricated numbers — every value is a real row. */
export async function demoData(
  db: Db,
  overrides: Record<string, string>,
  placspEnabled = false,
  nationalEnabled = false,
): Promise<Record<string, unknown>> {
  const [t, r, sourceMetadata] = await Promise.all([
    db.query(DEMO_TENDER_SQL),
    db.query(demoRenewalSql()),
    loadSourceMetadata(db, { placspEnabled, nationalEnabled }).catch(() => []),
  ]);
  const tender = t.rows[0];
  const renewal = sortRenewalRows(r.rows as Array<Record<string, unknown>>)[0];
  return {
    note:
      'Free sample of EU Tenders AI data. Paid endpoints require a payment token per call; see GET /v1/pricing for full prices. ' +
      'The tender and the renewal are real CPV 48/72 rows; the renewal window is still open. A null sample means the index has none — nothing is invented.',
    priced_endpoints: pricedEndpoints(overrides),
    tender: tender
      ? {
          sample: true,
          title: (tender.title as string) ?? null,
          buyer:
            tender.buyer_id != null
              ? { name: String(tender.buyer_name), country: (tender.buyer_country as string) ?? null }
              : null,
          cpv_main: (tender.cpv_main as string) ?? null,
          estimated_value: (() => {
            const n = num(tender.estimated_value);
            return n !== null && n > 0 ? n : null;
          })(),
          currency: (tender.currency as string) ?? null,
          published_at: dateStr(tender.publication_date),
          source: String(tender.source_code),
          source_ref: (tender.source_ref as string) ?? null,
          evidence: [`Tender title: ${String(tender.title ?? 'Not reported')}`, `Publication reference: ${String(tender.source_ref ?? 'Not reported')}`],
          url: publicNoticeUrl(
            (tender.source_code as string) ?? null,
            (tender.source_ref as string) ?? null,
            (tender.url as string) ?? null,
          ),
        }
      : null,
    renewal: renewal
      ? {
          sample: true,
          signal_type: String(renewal.signal_type),
          cpv: (renewal.cpv as string) ?? null,
          incumbent: (renewal.incumbent_name as string) ?? null,
          contract: {
            title: (renewal.contract_title as string) ?? null,
            end_date: dateStr(renewal.contract_end),
          },
          confidence: (renewal.confidence as string) ?? null,
          basis: renewal.basis ?? null,
          source: String(renewal.source_code ?? 'signal'),
          source_ref: (renewal.tender_source_ref as string) ?? null,
          evidence: [`Signal type: ${String(renewal.signal_type ?? 'Not reported')}`, `Confidence basis: ${String(renewal.confidence ?? 'Not reported')}`],
          url: publicNoticeUrl(
            (renewal.source_code as string) ?? null,
            (renewal.tender_source_ref as string) ?? null,
            (renewal.tender_url as string) ?? null,
          ),
        }
      : null,
    source_metadata: sourceMetadata,
  };
}

export function demoHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const data = await demoData(
      ctx.db,
      priceOverrides(ctx.config),
      ctx.config.placsp.enabled,
      ctx.config.national.enabled,
    );
    const provenance: Provenance[] = [];
    const t = data.tender as { source?: string; source_ref?: string | null } | null;
    const r = data.renewal as { source?: string; source_ref?: string | null } | null;
    if (t?.source && t.source_ref) provenance.push({ source: t.source, source_ref: t.source_ref });
    if (r?.source && r.source_ref) provenance.push({ source: r.source, source_ref: r.source_ref });
    return reply.send(
      envelope(req, data, {
        provenance,
        meta: { generated_at: new Date().toISOString() },
      }),
    );
  };
}
