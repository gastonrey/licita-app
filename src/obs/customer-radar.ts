// Weekly customer radar.
//
// One English email per demo_requests address that has not unsubscribed,
// with up to 5 real CPV 48/72 renewals for a free signup (25 when the
// address has an active Radar, Pro or Team plan) from the same query as
// GET /v1/radar/preview. Active plans without a row are added before sending.
// A row in radar_digest_sends claims the UTC week
// so a second run does not send again. A failed delivery releases the claim.
//
// Scheduled by the existing digest runner (DIGEST_ENABLED +
// SCHEDULED_GENERATION_EVENTS + DIGEST_CRON). Also runnable by hand:
//   npm run radar:digest
//   POST /v1/radar/digest  (header x-operator-key)
// Unsubscribe links are signed with OPERATOR_KEY. No new environment variables.
// Tests pass `deliver` and never call Resend.

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { absoluteUrl } from '../config.js';
import type { Db } from '../db/client.js';
import { ACTIVE_PLAN_SQL, ACTIVE_TRIAL_SQL, enrolMissingPlans, enrolMissingTrials } from '../domain/radar-subscription.js';
import { radarPreviewData, type RadarPreviewQuery } from '../api/routes/radar.js';
import { absoluteHttpUrl, envelope, HttpError, type RouteCtx } from '../api/routes/common.js';
import type { NotifyLogger } from './notify.js';

export const CUSTOMER_RADAR_LIMIT = 5;
export const PAID_RADAR_LIMIT = 25;

export interface RadarMailExtension {
  allowed: boolean;
  max_extensions: number | null;
  latest_end_date: string | null;
}

export interface RadarMailRow {
  title: string | null;
  buyer: string | null;
  value: number | null;
  currency: string | null;
  source: string | null;
  /** Contract end date, YYYY-MM-DD. */
  contractEnd: string | null;
  /** True when the end date was derived and not published by the source. */
  endEstimated?: boolean;
  /** verified (PDF clause), reported (notice), or estimated. */
  endDateKind?: string | null;
  /** Extensions the source reports; null when it does not. */
  extension?: RadarMailExtension | null;
  /** Company holding the contract today. */
  supplier?: string | null;
  /** Other companies awarded in the same procedure. */
  moreSuppliers?: number;
  /** Awards of this procedure that match the list. */
  awards?: number;
  confidence: string | null;
  /** Absolute upstream notice URL, already checked. Null when it cannot be linked. */
  url?: string | null;
  valueKind?: string | null;
}

export interface RadarMailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
}

export type CustomerRadarBlock = 'missing_resend' | 'missing_from' | 'missing_secret';

export interface CustomerRadarResult {
  week_start: string;
  recipients: number;
  sent: number;
  already_sent: number;
  failed: number;
  blocked: CustomerRadarBlock | null;
}

export interface CustomerRadarEnv {
  db: Db;
  log: NotifyLogger;
  resendApiKey: string;
  from: string;
  baseUrl: string;
  operatorKey: string;
  now?: Date;
  /** Test seam. Production uses Resend. */
  deliver?: (message: RadarMailMessage) => Promise<boolean>;
}

interface Subscriber {
  email: string;
  source_url: string | null;
  cpv?: string | null;
  region?: string | null;
  locale?: string | null;
  channel?: string | null;
}

interface SignupFilter {
  cpv?: string;
  region?: string;
}

type MailLocale = 'en' | 'es';

/** Monday (UTC) of the week containing `now`, as YYYY-MM-DD. */
export function weekStartIso(now: Date): string {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = day.getUTCDay();
  const delta = dow === 0 ? 6 : dow - 1;
  day.setUTCDate(day.getUTCDate() - delta);
  return day.toISOString().slice(0, 10);
}

export function unsubscribeToken(email: string, secret: string): string {
  const normalized = email.trim().toLowerCase();
  const payload = Buffer.from(normalized, 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(normalized).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  if (!secret || !token || token.length > 500) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  let email = '';
  try {
    email = Buffer.from(payload, 'base64url').toString('utf8').trim().toLowerCase();
  } catch {
    return null;
  }
  if (!email || email.includes('\n') || email.includes('\r')) return null;
  const expected = createHmac('sha256', secret).update(email).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return email;
}

/** CPV and NUTS prefix captured on the signup URL, when they are valid. */
export function signupFilters(sourceUrl: string | null): SignupFilter {
  if (!sourceUrl) return {};
  let params: URLSearchParams;
  try {
    const url = sourceUrl.startsWith('http') ? new URL(sourceUrl) : new URL(sourceUrl, 'https://local.invalid');
    params = url.searchParams;
  } catch {
    return {};
  }
  const cpv = params.get('cpv') ?? '';
  const region = params.get('region') ?? '';
  const out: SignupFilter = {};
  if (/^(48|72)\d{0,6}$/.test(cpv)) out.cpv = cpv;
  if (/^[A-Za-z0-9]{2,5}$/.test(region)) out.region = region;
  return out;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

function sourceLabel(code: string | null): string {
  if (!code) return 'Not reported';
  const lower = code.toLowerCase();
  if (lower === 'ted') return 'TED';
  if (lower === 'placsp') return 'PLACSP';
  if (lower === 'de') return 'oeffentlichevergabe.de';
  if (lower === 'fr') return 'BOAMP';
  if (lower === 'nl') return 'TenderNed';
  if (lower === 'pl') return 'BZP';
  if (lower === 'lv') return 'IUB';
  if (lower === 'gr') return 'KHMDHS';
  if (lower === 'pt') return 'BASE';
  return code.toUpperCase();
}

function formatMoney(value: number | null, currency: string | null, locale: MailLocale, ceiling: boolean): string {
  const missing = locale === 'es' ? 'No consta' : 'Not reported';
  if (value == null || value <= 0) return missing;
  const tag = locale === 'es' ? 'es-ES' : 'en-GB';
  const number = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(value);
  let formatted = number;
  if (!currency) formatted = `${number} (${locale === 'es' ? 'divisa no consta' : 'currency not reported'})`;
  else {
    try {
      formatted = new Intl.NumberFormat(tag, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
    } catch {
      formatted = `${number} ${currency}`;
    }
  }
  if (!ceiling) return formatted;
  return locale === 'es' ? `${formatted} (techo)` : `${formatted} (ceiling)`;
}

function confidenceLabel(value: string | null): string {
  if (value === 'high') return 'High';
  if (value === 'medium') return 'Medium';
  if (value === 'low') return 'Low · estimate';
  return 'Not reported';
}

function formatDay(iso: string | null, locale: MailLocale): string {
  const missing = locale === 'es' ? 'No consta' : 'Not reported';
  if (!iso) return missing;
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return missing;
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(day);
}

function extensionLabel(extension: RadarMailExtension | null | undefined, locale: MailLocale): string {
  const es = locale === 'es';
  if (!extension) return es ? 'No consta' : 'Not reported';
  if (!extension.allowed) return es ? 'ninguna' : 'none';
  if (extension.latest_end_date) {
    const day = formatDay(extension.latest_end_date, locale);
    return es ? `posibles hasta el ${day} (calculado)` : `possible until ${day} (calculated)`;
  }
  const max = extension.max_extensions ? ` (${es ? 'máx.' : 'max.'} ${extension.max_extensions})` : '';
  return `${es ? 'posibles' : 'possible'}${max}`;
}

export function customerRadarSubject(count: number, locale: MailLocale = 'en'): string {
  if (locale === 'es') {
    if (count === 0) return 'EU Tenders AI: no hay renovaciones de software e IT esta semana';
    if (count === 1) return 'EU Tenders AI: 1 renovación de software e IT';
    return `EU Tenders AI: ${count} renovaciones de software e IT`;
  }
  if (count === 0) return 'EU Tenders AI: no software and IT renewals this week';
  if (count === 1) return 'EU Tenders AI: 1 software and IT renewal';
  return `EU Tenders AI: ${count} software and IT renewals`;
}

export function renderCustomerRadarEmail(input: {
  rows: RadarMailRow[];
  total: number;
  filter: SignupFilter;
  radarUrl: string;
  unsubscribeUrl: string;
  locale?: MailLocale;
  limit?: number;
}): string {
  const locale: MailLocale = input.locale === 'es' ? 'es' : 'en';
  const missing = locale === 'es' ? 'No consta' : 'Not reported';
  const filterBits = locale === 'es'
    ? [
        input.filter.cpv ? `CPV ${input.filter.cpv}` : 'CPV 48 y 72',
        input.filter.region ? `región ${input.filter.region}` : 'todas las regiones del índice actual',
      ]
    : [
        input.filter.cpv ? `CPV ${input.filter.cpv}` : 'CPV 48 and 72',
        input.filter.region ? `region ${input.filter.region}` : 'all regions in the current index',
      ];
  const items = input.rows
    .map((row) => {
      const title = escapeHtml(row.title ?? (locale === 'es' ? 'Contrato sin título' : 'Untitled contract'));
      const notice = absoluteHttpUrl(row.url);
      const noticeLink = notice
        ? `<br><a href="${escapeHtml(notice)}">${locale === 'es' ? 'Abrir la fuente' : 'Open the source'}</a>`
        : '';
      const buyerLabel = locale === 'es' ? 'Órgano' : 'Buyer';
      const amountLabel = locale === 'es' ? 'Importe' : 'Amount';
      const sourceLabelText = locale === 'es' ? 'Fuente' : 'Source';
      const confLabel = locale === 'es' ? 'Confianza' : 'Confidence';
      const more = row.supplier && row.moreSuppliers ? (locale === 'es' ? ` y ${row.moreSuppliers} más` : ` and ${row.moreSuppliers} more`) : '';
      const awardsLine = (row.awards ?? 1) > 1
        ? `<br>${locale === 'es' ? 'Adjudicaciones en este procedimiento' : 'Awards in this procedure'}: ${row.awards}`
        : '';
      const estimated = row.contractEnd && row.endEstimated ? (locale === 'es' ? ' (estimado)' : ' (estimated)') : '';
      const verified = row.contractEnd && row.endDateKind === 'verified' ? (locale === 'es' ? ' (verificado)' : ' (verified)') : '';
      const reported = row.contractEnd && row.endDateKind === 'reported' ? (locale === 'es' ? ' (publicado)' : ' (reported)') : '';
      return `<li style="margin: 0 0 14px;">
<strong>${title}</strong><br>
${locale === 'es' ? 'Fin del contrato' : 'Contract ends'}: ${escapeHtml(formatDay(row.contractEnd, locale))}${estimated}${verified}${reported}<br>
${locale === 'es' ? 'Prórrogas' : 'Extensions'}: ${escapeHtml(extensionLabel(row.extension, locale))}<br>
${buyerLabel}: ${escapeHtml(row.buyer ?? missing)}<br>
${locale === 'es' ? 'Proveedor actual' : 'Current supplier'}: ${escapeHtml(row.supplier ?? missing)}${more}${awardsLine}<br>
${amountLabel}: ${escapeHtml(formatMoney(row.value, row.currency, locale, row.valueKind === 'ceiling'))}<br>
${sourceLabelText}: ${escapeHtml(sourceLabel(row.source))}${noticeLink}<br>
${confLabel}: ${escapeHtml(confidenceLabel(row.confidence))}
</li>`;
    })
    .join('');
  const list = input.rows.length
    ? `<ul style="padding-left: 18px;">${items}</ul>`
    : `<p>${locale === 'es' ? 'Esta semana no hay renovaciones de software o servicios TI (CPV 48 y 72) que venzan en 6 a 12 meses para este filtro.' : 'No software or IT service renewals (CPV 48 and 72) ending in 6 to 12 months match this filter this week.'}</p>`;
  const countLine = input.total > input.rows.length
    ? `<p>${locale === 'es' ? `${input.rows.length} de ${input.total} procedimientos. El resto está en el radar.` : `${input.rows.length} of ${input.total} procedures. The rest are on the radar.`}</p>`
    : `<p>${locale === 'es' ? `${input.rows.length} procedimiento${input.rows.length === 1 ? '' : 's'} con contratos que vencen en 6 a 12 meses.` : `${input.rows.length} procedure${input.rows.length === 1 ? '' : 's'} with contracts ending in 6 to 12 months.`}</p>`;
  const limit = input.limit ?? CUSTOMER_RADAR_LIMIT;
  const intro = locale === 'es'
    ? `Hasta ${limit} contratos públicos reales de software e IT que vencen en 6 a 12 meses, del más próximo al más lejano, con una fila por procedimiento. Si falta el importe o el proveedor, la fuente no lo publicó. Una fecha marcada como estimada se calcula con la duración del contrato o, en un acuerdo marco, con el límite de 48 meses. No incluimos contratos de menos de 15.000 € ni de menos de 6 meses cuando la fuente lo indica.`
    : `Up to ${limit} real software and IT public contracts ending in 6 to 12 months, nearest first, with one row per procedure. If the amount or supplier is missing, the source did not report it. A date marked as estimated is calculated from the contract duration or, for a framework, the 48-month limit. Contracts under €15,000 or shorter than 6 months are left out when the source says so.`;
  return `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${locale === 'es' ? 'Tu radar semanal' : 'Your weekly radar'} — EU Tenders AI</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<p style="font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: #334155; margin: 0 0 8px;">EU Tenders AI</p>
<h1 style="font-size: 18px; margin: 0 0 12px;">${locale === 'es' ? 'Tu radar semanal' : 'Your weekly radar'}</h1>
<p>${intro}</p>
<p>${locale === 'es' ? 'Filtro del alta' : 'Signup filter'}: ${escapeHtml(filterBits.join(', '))}.</p>
${countLine}
${list}
<p><a href="${escapeHtml(input.radarUrl)}">${locale === 'es' ? 'Ver el radar' : 'View the radar'}</a></p>
<p style="font-size: 13px; color: #666;">${locale === 'es' ? 'Si no quieres este correo,' : 'If you do not want this email,'} <a href="${escapeHtml(input.unsubscribeUrl)}">${locale === 'es' ? 'date de baja' : 'unsubscribe'}</a>.</p>
<p style="font-size: 13px; color: #666;">${locale === 'es' ? 'El equipo de EU Tenders AI' : 'The EU Tenders AI team'}</p>
<p style="font-size: 12px; color: #666;">EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
</body></html>`;
}

function unsubscribeHtml(ok: boolean): string {
  const title = ok ? 'Unsubscribed' : 'Invalid link';
  const body = ok
    ? 'This address will no longer receive the EU Tenders AI weekly radar.'
    : 'This unsubscribe link is not valid. Use the link in the latest email.';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} — EU Tenders AI</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1.25rem; color: #1a1a1a;">
<h1>${title}</h1>
<p>${body}</p>
<p><a href="/radar">Back to the radar</a></p>
<p style="font-size: 13px; color: #666;">EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
</body></html>`;
}

function mapRow(row: Record<string, unknown>): RadarMailRow {
  const buyer = row.buyer as { name?: string } | null;
  const incumbent = row.incumbent as { name?: string } | null;
  const procedure = row.procedure as { awards?: number; suppliers?: number } | null;
  const contract = row.contract as {
    title?: string | null;
    value?: number | null;
    currency?: string | null;
    value_kind?: string | null;
    end_date?: string | null;
    end_date_kind?: string | null;
    extension?: RadarMailExtension | null;
  } | null;
  return {
    title: contract?.title ?? null,
    buyer: buyer?.name ?? null,
    supplier: incumbent?.name ?? null,
    moreSuppliers: Math.max(0, (procedure?.suppliers ?? 1) - 1),
    awards: procedure?.awards ?? 1,
    value: contract?.value ?? null,
    currency: contract?.currency ?? null,
    source: (row.source as string | null) ?? null,
    contractEnd: contract?.end_date ?? null,
    endEstimated: contract?.end_date_kind === 'estimated',
    endDateKind: contract?.end_date_kind ?? null,
    extension: contract?.extension ?? null,
    confidence: (row.confidence as string | null) ?? null,
    url: absoluteHttpUrl(row.url) ?? null,
    valueKind: contract?.value_kind ?? null,
  };
}

function subscriberFilter(subscriber: Subscriber): SignupFilter {
  const stored: SignupFilter = {};
  if (subscriber.cpv && /^(48|72)\d{0,6}$/.test(subscriber.cpv)) stored.cpv = subscriber.cpv;
  if (subscriber.region && /^[A-Za-z0-9]{2,5}$/.test(subscriber.region)) stored.region = subscriber.region;
  // An empty string is an explicit "any": the old source_url must not win.
  if (stored.cpv || stored.region || subscriber.cpv === '' || subscriber.region === '') return stored;
  return signupFilters(subscriber.source_url);
}

async function paidLimitFor(db: Db, email: string): Promise<number> {
  try {
    const res = await db.query(
      `SELECT plan FROM api_clients WHERE lower(email) = $1 AND ${ACTIVE_PLAN_SQL}`,
      [email],
    );
    if (res.rows[0]) return PAID_RADAR_LIMIT;
    const trial = await db.query(
      `SELECT id FROM api_clients WHERE lower(email) = $1 AND ${ACTIVE_TRIAL_SQL}`,
      [email],
    );
    return trial.rows[0] ? PAID_RADAR_LIMIT : CUSTOMER_RADAR_LIMIT;
  } catch {
    return CUSTOMER_RADAR_LIMIT;
  }
}

async function skipExpiredTrialOnly(db: Db, email: string, channel: string | null | undefined): Promise<boolean> {
  if (channel !== 'trial') return false;
  try {
    const paid = await db.query(
      `SELECT id FROM api_clients WHERE lower(email) = $1 AND ${ACTIVE_PLAN_SQL}`,
      [email],
    );
    if (paid.rows[0]) return false;
    const trial = await db.query(
      `SELECT id FROM api_clients WHERE lower(email) = $1 AND ${ACTIVE_TRIAL_SQL}`,
      [email],
    );
    return !trial.rows[0];
  } catch {
    return false;
  }
}

async function renewalsFor(
  db: Db,
  filter: SignupFilter,
  limit: number,
  cache: Map<string, { rows: RadarMailRow[]; total: number }>,
): Promise<{ rows: RadarMailRow[]; total: number }> {
  const key = `${filter.cpv ?? ''}|${filter.region ?? ''}|${limit}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const query: RadarPreviewQuery = {
    window_months: 12,
    ...(filter.cpv ? { cpv: filter.cpv } : {}),
    ...(filter.region ? { region: filter.region } : {}),
  };
  const data = await radarPreviewData(db, query, Math.max(limit, 8));
  const block = data.renewals as { rows: Array<Record<string, unknown>>; total: number };
  const packed = {
    rows: block.rows.slice(0, limit).map(mapRow),
    total: block.total,
  };
  cache.set(key, packed);
  return packed;
}

/** POST https://api.resend.com/emails. Returns false on any failure. Never throws. */
export async function deliverResendEmail(apiKey: string, message: RadarMailMessage): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, html: message.html }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendCustomerRadarDigest(env: CustomerRadarEnv): Promise<CustomerRadarResult> {
  const now = env.now ?? new Date();
  const week = weekStartIso(now);
  const result: CustomerRadarResult = {
    week_start: week,
    recipients: 0,
    sent: 0,
    already_sent: 0,
    failed: 0,
    blocked: null,
  };
  if (!env.resendApiKey) result.blocked = 'missing_resend';
  else if (!env.from.trim()) result.blocked = 'missing_from';
  else if (!env.operatorKey) result.blocked = 'missing_secret';
  if (result.blocked) {
    env.log.warn('customer radar digest skipped', { blocked: result.blocked, week_start: week });
    return result;
  }

  try {
    await enrolMissingPlans(env.db);
  } catch (err) {
    env.log.warn('customer radar plan enrolment failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  try {
    await enrolMissingTrials(env.db);
  } catch (err) {
    env.log.warn('customer radar trial enrolment failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const subscribers = await env.db.query(
    `SELECT email, source_url, cpv, region, locale, channel FROM demo_requests WHERE unsubscribed_at IS NULL ORDER BY id ASC`,
  ).catch(() =>
    env.db.query(`SELECT email, source_url FROM demo_requests WHERE unsubscribed_at IS NULL ORDER BY id ASC`),
  );
  const rows = subscribers.rows as Subscriber[];
  result.recipients = rows.length;
  const deliver = env.deliver ?? ((message: RadarMailMessage) => deliverResendEmail(env.resendApiKey, message));
  const cache = new Map<string, { rows: RadarMailRow[]; total: number }>();
  const radarUrl = absoluteUrl(env.baseUrl, '/radar');

  for (const subscriber of rows) {
    const claimToken = randomUUID();
    await env.db.query(
      `INSERT INTO radar_digest_sends (email, week_start, claim_token)
       VALUES ($1, CAST($2 AS date), $3)
       ON CONFLICT (email, week_start) DO NOTHING`,
      [subscriber.email, week, claimToken],
    );
    const owner = await env.db.query(
      `SELECT claim_token FROM radar_digest_sends WHERE email = $1 AND week_start = CAST($2 AS date)`,
      [subscriber.email, week],
    );
    if (owner.rows[0]?.claim_token !== claimToken) {
      result.already_sent += 1;
      continue;
    }
    try {
      if (await skipExpiredTrialOnly(env.db, subscriber.email, subscriber.channel)) {
        await env.db.query(
          `DELETE FROM radar_digest_sends WHERE email = $1 AND week_start = CAST($2 AS date) AND claim_token = $3`,
          [subscriber.email, week, claimToken],
        );
        continue;
      }
      const filter = subscriberFilter(subscriber);
      const locale: MailLocale = subscriber.locale === 'es' ? 'es' : 'en';
      const limit = await paidLimitFor(env.db, subscriber.email);
      const packed = await renewalsFor(env.db, filter, limit, cache);
      const token = unsubscribeToken(subscriber.email, env.operatorKey);
      const unsubscribeUrl = `${absoluteUrl(env.baseUrl, '/radar/baja')}?token=${encodeURIComponent(token)}`;
      const radarPath = locale === 'es' ? '/es/radar' : '/radar';
      const html = renderCustomerRadarEmail({
        rows: packed.rows,
        total: packed.total,
        filter,
        radarUrl: absoluteUrl(env.baseUrl, radarPath),
        unsubscribeUrl,
        locale,
        limit,
      });
      const ok = await deliver({
        from: env.from,
        to: subscriber.email,
        subject: customerRadarSubject(packed.rows.length, locale),
        html,
      });
      if (!ok) throw new Error('deliver failed');
      result.sent += 1;
    } catch (err) {
      await env.db.query(
        `DELETE FROM radar_digest_sends WHERE email = $1 AND week_start = CAST($2 AS date) AND claim_token = $3`,
        [subscriber.email, week, claimToken],
      );
      result.failed += 1;
      env.log.warn('customer radar digest delivery failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  env.log.info('customer radar digest done', {
    week_start: week,
    recipients: result.recipients,
    sent: result.sent,
    already_sent: result.already_sent,
    failed: result.failed,
  });
  return result;
}

export function unsubscribeHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const token = (req.query as { token?: unknown }).token;
    const email = verifyUnsubscribeToken(typeof token === 'string' ? token : '', ctx.config.operatorKey);
    if (!email) {
      return reply.code(400).type('text/html; charset=utf-8').send(unsubscribeHtml(false));
    }
    await ctx.db.query(
      `UPDATE demo_requests SET unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE lower(email) = $1`,
      [email],
    );
    return reply.type('text/html; charset=utf-8').send(unsubscribeHtml(true));
  };
}

export function customerRadarDigestHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const result = await sendCustomerRadarDigest({
      db: ctx.db,
      log: ctx.log,
      resendApiKey: ctx.config.resendApiKey,
      from: ctx.config.digestFromEmail || ctx.config.resendFrom,
      baseUrl: ctx.config.baseUrl,
      operatorKey: ctx.config.operatorKey,
    });
    if (result.blocked) {
      throw new HttpError(
        409,
        'invalid_query',
        'Customer radar digest is not configured',
        result.blocked,
      );
    }
    return reply.send(envelope(req, result));
  };
}
