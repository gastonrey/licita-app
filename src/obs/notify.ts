// Fire-and-forget emails via the Resend HTTP API (P0.x):
// - notifyNewLead: operator notification on new demo lead.
// - notifyLeadAck: branded confirmation to the lead (demo auto-reply).
// No new runtime dependency — uses global
// fetch. Never throws, never blocks the request path.
//
// Behavior:
// - If RESEND_API_KEY is empty (dev/test runs without secrets): skip silently.
// - Else POST to https://api.resend.com/emails with a 5s AbortController timeout.
// - On non-2xx or network error: log warn with lead id and a sanitized hint of
//   the response body. The request that triggered the notification already
//   succeeded (the lead was inserted), so the email is best-effort.

import { absoluteHttpUrl } from '../api/routes/common.js';
import type { Db } from '../db/client.js';
import { absoluteUrl } from '../config.js';

/** Minimal log surface we depend on. Compatible with the project Logger and
 *  with Fastify's FastifyBaseLogger (which has debug/info/warn/error methods). */
export interface NotifyLogger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export interface NotifyLead {
  id: number;
  email: string;
  channel: string;
  source_url: string | null;
}

export interface NotifyConfig {
  notifyEmail: string;
  resendApiKey: string;
  resendFrom: string;
  /** DEMO_AUTOREPLY_ENABLED gate for the lead confirmation email (default true). */
  demoAutoReplyEnabled?: boolean;
  /** Deployment origin (env BASE_URL) for links inside emails. Empty when
   *  unset — links fall back to root-relative form, never a hardcoded host. */
  baseUrl?: string;
  /** Optional booking URL. Rendered in the lead ack only when set. */
  calendarBookingUrl?: string;
  locale?: 'en' | 'es';
}

interface ResendPayload {
  from: string;
  to: [string, ...string[]];
  subject: string;
  html: string;
  reply_to?: string;
  /** Hidden recipients (Resend bcc) — used by the digest rate-guard: the
   *  weekly digest only ever addresses DIGEST_FROM_EMAIL (as to) plus the
   *  DIGEST_BCC list, never any external address. */
  bcc?: string[];
}

/**
 * Shared fire-and-forget POST to the Resend HTTP API. Never throws; `tag`
 * namespaces the log lines, `context` carries caller-specific log fields
 * (e.g. { leadId } for lead emails). Shared by the lead-notification and
 * digest paths so every email has identical transport semantics.
 */
function postResend(
  log: NotifyLogger,
  apiKey: string,
  payload: ResendPayload,
  tag: string,
  context: Record<string, unknown>,
): void {
  const body = JSON.stringify(payload);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body,
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        log.warn(`${tag} failed`, {
          ...context,
          status: res.status,
          statusText: res.statusText,
          body: text.slice(0, 200),
        });
      } else {
        log.info(`${tag} sent`, { ...context, to: payload.to[0] });
      }
    })
    .catch((err: unknown) => {
      log.warn(`${tag} error`, {
        ...context,
        error: err instanceof Error ? err.message : String(err),
      });
    })
    .finally(() => clearTimeout(timer));
}

/** Lead-flavored transport used by notifyNewLead / notifyLeadAck (kept for
 *  the existing log contract: warn lines carry { leadId }). */
function resendSend(log: NotifyLogger, tag: string, leadId: number, apiKey: string, payload: ResendPayload): void {
  postResend(log, apiKey, payload, tag, { leadId });
}

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 5_000;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

function sourceUrlCell(source: string | null): string | null {
  const href = absoluteHttpUrl(source);
  if (href) {
    const safe = escapeHtml(href);
    return `<a href="${safe}">${safe}</a>`;
  }
  if (!source) return null;
  const trimmed = source.trim();
  if (!trimmed || /^(null|undefined)$/i.test(trimmed)) return null;
  if (trimmed === '/null' || trimmed.endsWith('/null')) return null;
  return escapeHtml(trimmed);
}

function buildHtml(lead: NotifyLead, dashboardUrl: string): string {
  const safeEmail = escapeHtml(lead.email);
  const safeChannel = escapeHtml(lead.channel);
  const safeSource = sourceUrlCell(lead.source_url);
  return `<!doctype html>
<html><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">New demo lead</h1>
<table style="border-collapse: collapse; font-size: 14px;">
  <tr><td style="padding: 4px 12px 4px 0; color: #666;">Email</td><td style="padding: 4px 0;"><strong>${safeEmail}</strong></td></tr>
  <tr><td style="padding: 4px 12px 4px 0; color: #666;">Channel</td><td style="padding: 4px 0;">${safeChannel}</td></tr>
  ${safeSource ? `<tr><td style="padding: 4px 12px 4px 0; color: #666;">Source URL</td><td style="padding: 4px 0;">${safeSource}</td></tr>` : ''}
  <tr><td style="padding: 4px 12px 4px 0; color: #666;">Lead ID</td><td style="padding: 4px 0;">${lead.id}</td></tr>
</table>
<p style="margin-top: 24px;"><a href="${escapeHtml(dashboardUrl)}" style="background: #B9472E; color: #fff; padding: 10px 16px; border-radius: 6px; text-decoration: none; display: inline-block;">Open operator dashboard</a></p>
</body></html>`;
}

/**
 * Send an operator-notification email for a new lead. Fire-and-forget. Returns
 * void; never throws. If `resendApiKey` is empty, this is a no-op (dev/test).
 */
export function notifyNewLead(_db: Db, log: NotifyLogger, lead: NotifyLead, cfg: NotifyConfig): void {
  if (!cfg.resendApiKey) {
    log.debug('lead notification skipped: RESEND_API_KEY is empty', { leadId: lead.id });
    return;
  }
  const html = buildHtml(lead, absoluteUrl(cfg.baseUrl ?? '', '/dashboard?view=leads'));
  resendSend(log, 'lead notification', lead.id, cfg.resendApiKey, {
    from: cfg.resendFrom,
    to: [cfg.notifyEmail],
    subject: `New demo lead: ${lead.email}`,
    html,
  });
}

function calendarBookingParagraph(url: string | undefined, locale: 'en' | 'es' | undefined): string {
  const href = (url ?? '').trim();
  if (!/^https:\/\//i.test(href)) return '';
  const safe = escapeHtml(href);
  if (locale === 'es') {
    return `<p>Si quieres, puedes reservar una llamada opcional de 15 minutos para ajustar los filtros de CPV y país: <a href="${safe}">${safe}</a>.</p>`;
  }
  return `<p>If you want, you can book an optional 15-minute call to tailor CPV and country filters: <a href="${safe}">${safe}</a>.</p>`;
}

function buildAckHtml(email: string, baseUrl: string, calendarBookingUrl?: string, locale?: 'en' | 'es'): string {
  const safeEmail = escapeHtml(email);
  const radarUrl = absoluteUrl(baseUrl, '/radar');
  return `<!doctype html>
<html lang="en"><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">Your EU Tenders AI signup is confirmed</h1>
<p>Hello ${safeEmail},</p>
<p>Thank you for requesting the free weekly radar. No card was charged and no meeting was booked.</p>
<p>Each week we will send up to 5 real software and IT public-contract renewals (CPV 48 and 72), with the buyer, amount, source (TED or PLACSP) and estimated date. If you chose a CPV and a region at signup, the email uses that filter.</p>
<p>The public sample is at <a href="${escapeHtml(radarUrl)}">${escapeHtml(radarUrl)}</a>.</p>
${calendarBookingParagraph(calendarBookingUrl, locale)}
<p style="font-size: 13px; color: #666;">The EU Tenders AI team</p>
<p style="font-size: 12px; color: #666;">EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
</body></html>`;
}

/**
 * Send the branded confirmation email to the lead after a successful demo
 * request. Fire-and-forget; never throws. Skipped silently when
 * `resendApiKey` is empty or `demoAutoReplyEnabled` is false — same semantics
 * as the operator notification.
 */
export function notifyLeadAck(log: NotifyLogger, lead: NotifyLead, cfg: NotifyConfig): void {
  if (!cfg.resendApiKey) {
    log.debug('lead auto-reply skipped: RESEND_API_KEY is empty', { leadId: lead.id });
    return;
  }
  if (cfg.demoAutoReplyEnabled === false) {
    log.debug('lead auto-reply skipped: DEMO_AUTOREPLY_ENABLED is false', { leadId: lead.id });
    return;
  }
  resendSend(log, 'lead auto-reply', lead.id, cfg.resendApiKey, {
    from: cfg.resendFrom,
    to: [lead.email],
    subject: 'EU Tenders AI signup received',
    html: buildAckHtml(lead.email, cfg.baseUrl ?? '', cfg.calendarBookingUrl, cfg.locale),
    reply_to: cfg.notifyEmail,
  });
}

/** Generic Resend email payload (the same shape resendSend posts). */
export interface ResendEmailPayload {
  from: string;
  to: [string, ...string[]];
  subject: string;
  html: string;
  reply_to?: string;
  bcc?: string[];
}

/**
 * Generalized Resend transport for arbitrary emails (weekly digest, key
 * delivery, ...): accepts a target sender, recipients, subject and body and
 * posts them fire-and-forget with the same never-throw semantics as the lead
 * emails. Skipped silently when `apiKey` is empty (dev/test without secrets).
 */
export function sendEmail(
  log: NotifyLogger,
  apiKey: string,
  payload: ResendEmailPayload,
  tag = 'email',
): void {
  if (!apiKey) {
    log.debug(`${tag} skipped: RESEND_API_KEY is empty`);
    return;
  }
  postResend(log, apiKey, payload, tag, {});
}

// ---------------------------------------------------------------------------
// Subscriber key delivery email (GTM blocker #1 fix)
// ---------------------------------------------------------------------------

function buildSubscriberKeyHtml(clientKey: string, baseUrl: string): string {
  const safeKey = escapeHtml(clientKey);
  const docsUrl = absoluteUrl(baseUrl, '/docs');
  const billingUrl = absoluteUrl(baseUrl, '/v1/billing');
  return `<!doctype html>
<html><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">Your EU Tenders AI API key — welcome to the monthly plan</h1>
<p>Hi,</p>
<p>Your monthly subscription is active. Below is your API key — <strong>this is the only time you will see it</strong>.</p>

<div style="background: #f5f5f5; border: 1px solid #ddd; border-radius: 6px; padding: 16px; margin: 16px 0;">
<p style="margin: 0 0 8px; font-size: 13px; color: #666; text-transform: uppercase; letter-spacing: 0.5px;">Your x-client-key</p>
<pre style="margin: 0; font-size: 15px; font-family: 'IBM Plex Mono', monospace; word-break: break-all;"><code>${safeKey}</code></pre>
</div>

<p style="font-size: 14px; line-height: 1.6;">Send this key as the <code>x-client-key</code> header on every priced request:</p>
<pre style="background: #f5f5f5; border-radius: 4px; padding: 12px; font-size: 13px; overflow-x: auto;"><code>curl -H "x-client-key: ${safeKey}" \\
  "${absoluteUrl(baseUrl, '/v1/search?q=software&type=award')}"</code></pre>

<h2 style="font-size: 15px; margin: 20px 0 8px;">What you can do</h2>
<ul style="font-size: 14px; line-height: 1.8;">
  <li>Buy more credits with card via <code>POST /v1/creem/checkout</code> ({ email, credits: "5" | "10" | "25" }).</li>
  <li>Check balance: <code>GET /v1/billing</code> — send the same key.</li>
  <li>Docs &amp; full API reference: <a href="${docsUrl}">${docsUrl}</a></li>
</ul>

<p style="font-size: 14px; line-height: 1.6;">How it works: each priced call debits from your prepaid credit balance. When credits run out, calls return <code>402</code> until you refill. Your subscription keeps the account active for 30 days.</p>

<p style="font-size: 13px; color: #b44; margin: 16px 0;"><strong>Keep this key safe</strong> — it is the only identifier of your balance. If lost, the balance cannot currently be recovered. You will not see this key again.</p>

<p style="font-size: 13px; color: #666;">— The EU Tenders AI team · Software and cyber public contracts, before they are re-tendered</p>
<p style="font-size: 12px; color: #666;">EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
</body></html>`;
}

/**
 * Fire-and-forget email delivering the subscriber's real API key after a
 * successful Creem checkout. Identical never-throw semantics as the lead
 * notifications: skipped silently when `cfg.resendApiKey` is empty (dev/test).
 */
export function notifySubscriberKey(
  log: NotifyLogger,
  email: string,
  clientKey: string,
  cfg: Pick<NotifyConfig, 'notifyEmail' | 'resendApiKey' | 'resendFrom' | 'baseUrl'>,
): void {
  if (!cfg.resendApiKey) {
    log.debug('subscriber key email skipped: RESEND_API_KEY is empty', { to: email });
    return;
  }
  sendEmail(log, cfg.resendApiKey, {
    from: cfg.resendFrom,
    to: [email],
    subject: 'Your EU Tenders AI API key — welcome to the monthly plan',
    html: buildSubscriberKeyHtml(clientKey, cfg.baseUrl ?? ''),
    reply_to: cfg.notifyEmail,
  }, 'subscriber key');
}

/** The plan a buyer paid for and the radar filters they chose. */
export interface SubscriberPlan {
  plan: 'radar' | 'pro' | 'team';
  selection: { cpv?: string; region?: string; locale?: 'en' | 'es' };
}

const PLAN_NAMES = { radar: 'Radar', pro: 'Pro', team: 'Team' } as const;

function planWelcomeSubject({ plan, selection }: SubscriberPlan): string {
  const name = PLAN_NAMES[plan];
  return selection.locale === 'es'
    ? `Tu plan ${name} de EU Tenders AI está activo`
    : `Your EU Tenders AI ${name} plan is active`;
}

function buildPlanWelcomeHtml(clientKey: string | undefined, baseUrl: string, detail: SubscriberPlan): string {
  const es = detail.selection.locale === 'es';
  const { plan, selection } = detail;
  const link = (path: string) => escapeHtml(absoluteUrl(baseUrl, path));
  const p = (html: string) => `<p style="font-size: 14px; line-height: 1.6;">${html}</p>`;
  const h2 = (text: string) => `<h2 style="font-size: 15px; margin: 20px 0 8px;">${text}</h2>`;
  // An unstated filter keeps its value from an earlier signup, so only the
  // stated ones are shown. An empty string is an explicit "any".
  const stated: string[] = [];
  if (selection.cpv !== undefined) {
    stated.push(selection.cpv ? `CPV ${escapeHtml(selection.cpv)}` : es ? 'CPV 48 y 72' : 'CPV 48 and 72');
  }
  if (selection.region !== undefined) {
    stated.push(
      selection.region
        ? `${es ? 'región' : 'region'} ${escapeHtml(selection.region)}`
        : es ? 'todas las regiones' : 'all regions',
    );
  }
  const filters = stated.length > 0
    ? p(`${es ? 'Filtros' : 'Filters'}: <strong>${stated.join(', ')}</strong>.`)
    : '';
  const calls = [`GET /v1/radar/list — ${es ? 'la lista de renovaciones' : 'the renewal list'}`];
  if (plan === 'pro' || plan === 'team') {
    calls.push(
      `GET /v1/plans/buyers/:id — ${es ? 'historial del comprador' : 'buyer history'}`,
      `GET /v1/plans/companies/:id — ${es ? 'perfil del adjudicatario' : 'incumbent profile'}`,
    );
  }
  const keyBlock = clientKey
    ? `${p(es
        ? 'Esta es tu API key. <strong>Solo la verás esta vez</strong>, así que guárdala:'
        : 'This is your API key. <strong>You will not see this key again</strong>, so keep it safe:')}
<pre style="background: #f5f5f5; border: 1px solid #ddd; border-radius: 6px; padding: 16px; font-size: 15px; font-family: 'IBM Plex Mono', monospace; word-break: break-all; white-space: pre-wrap;"><code>${escapeHtml(clientKey)}</code></pre>`
    : p(es
        ? 'Tu API key actual sigue siendo válida y ya incluye este plan.'
        : 'Your existing API key still works and now includes this plan.');
  return `<!doctype html>
<html lang="${es ? 'es' : 'en'}"><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">${escapeHtml(planWelcomeSubject(detail))}</h1>
${p(es
    ? 'Recibirás el radar de renovaciones por correo cada semana, en esta misma dirección. No tienes que configurar nada.'
    : 'You will receive the renewal radar by email every week, at this address. There is nothing to set up.')}
${filters}
${p(es
    ? 'Para cambiar el CPV o la región, responde a este correo.'
    : 'To change the CPV or region, reply to this email.')}
${p(`<a href="${link(es ? '/es/radar' : '/radar')}">${es ? 'Ver el radar' : 'Open the radar'}</a>`)}
${h2(es ? 'Acceso por API (opcional)' : 'API access (optional)')}
${keyBlock}
${p(es
    ? 'Envíala en la cabecera <code>x-client-key</code>. Tu plan incluye:'
    : 'Send it in the <code>x-client-key</code> header. Your plan includes:')}
<ul style="font-size: 14px; line-height: 1.8;">
${calls.map((call) => `  <li><code>${call.replace(' — ', '</code> — ')}</li>`).join('\n')}
</ul>
${p(es
    ? `El resto de los endpoints se paga con créditos prepagos, que el plan no incluye. Documentación: <a href="${link('/docs')}">${link('/docs')}</a>`
    : `Other endpoints use prepaid credits, which the plan does not include. Docs: <a href="${link('/docs')}">${link('/docs')}</a>`)}
<p style="font-size: 13px; color: #666;">— ${es ? 'El equipo de EU Tenders AI' : 'The EU Tenders AI team'}</p>
<p style="font-size: 12px; color: #666;">${es
    ? 'EU Tenders AI es un servicio independiente y no está afiliado a la Unión Europea ni a sus instituciones.'
    : 'EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.'}</p>
</body></html>`;
}

/**
 * Fire-and-forget welcome for a paid plan: the weekly radar, its filters and
 * the API key when one was just issued (never for an existing key), after a
 * successful Creem checkout. Identical never-throw semantics as the lead
 * notifications: skipped silently when `cfg.resendApiKey` is empty (dev/test).
 */
export function notifyPlanWelcome(
  log: NotifyLogger,
  email: string,
  clientKey: string | undefined,
  cfg: Pick<NotifyConfig, 'notifyEmail' | 'resendApiKey' | 'resendFrom' | 'baseUrl'>,
  detail: SubscriberPlan,
): void {
  if (!cfg.resendApiKey) {
    log.debug('plan welcome email skipped: RESEND_API_KEY is empty', { to: email });
    return;
  }
  sendEmail(log, cfg.resendApiKey, {
    from: cfg.resendFrom,
    to: [email],
    subject: planWelcomeSubject(detail),
    html: buildPlanWelcomeHtml(clientKey, cfg.baseUrl ?? '', detail),
    reply_to: cfg.notifyEmail,
  }, 'plan welcome');
}

function buildCreditPackKeyHtml(clientKey: string, pack: string, balanceUsd: string, baseUrl: string): string {
  const safeKey = escapeHtml(clientKey);
  const docsUrl = absoluteUrl(baseUrl, '/docs');
  const pricingUrl = absoluteUrl(baseUrl, '/pricing');
  return `<!doctype html>
<html lang="es"><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">Tus créditos de EU Tenders AI están listos</h1>
<p>Gracias por tu compra de créditos (pack $${escapeHtml(pack)}). Tu saldo disponible es <strong>$${escapeHtml(balanceUsd)}</strong>.</p>
<p>Esta es tu clave de API. <strong>Es la única vez que la verás</strong>; guárdala:</p>
<div style="background: #f5f5f5; border: 1px solid #ddd; border-radius: 6px; padding: 16px; margin: 16px 0;">
<pre style="margin: 0; font-size: 15px; font-family: 'IBM Plex Mono', monospace; word-break: break-all;"><code>${safeKey}</code></pre>
</div>
<p>Envíala como cabecera <code>x-client-key</code> en cada llamada paga; cada llamada descuenta el saldo automáticamente.</p>
<pre style="background: #f5f5f5; border-radius: 4px; padding: 12px; font-size: 13px; overflow-x: auto;"><code>curl -H "x-client-key: ${safeKey}" \\
  "${absoluteUrl(baseUrl, '/v1/search?q=software')}"</code></pre>
<p>Consulta tu saldo en <code>GET /v1/billing</code> con esa misma cabecera. Documentación: <a href="${escapeHtml(docsUrl)}">${escapeHtml(docsUrl)}</a>. Más créditos: <a href="${escapeHtml(pricingUrl)}">${escapeHtml(pricingUrl)}</a>.</p>
<p style="font-size: 13px; color: #666;">El equipo de EU Tenders AI</p>
</body></html>`;
}

/** Email the newly issued lct_ API key after a Creem credit-pack purchase. */
export function notifyCreditPackKey(
  log: NotifyLogger,
  email: string,
  clientKey: string,
  pack: string,
  cfg: Pick<NotifyConfig, 'notifyEmail' | 'resendApiKey' | 'resendFrom' | 'baseUrl'> & { balanceUsd?: string },
): void {
  if (!cfg.resendApiKey) return;
  sendEmail(log, cfg.resendApiKey, {
    from: cfg.resendFrom,
    to: [email],
    subject: `Tus créditos de EU Tenders AI están listos (pack $${pack})`,
    html: buildCreditPackKeyHtml(clientKey, pack, cfg.balanceUsd ?? pack, cfg.baseUrl ?? ''),
    reply_to: cfg.notifyEmail,
  }, 'credit pack key');
}

// ---------------------------------------------------------------------------
// Trial welcome email (POST /v1/trial — 14-day no-card trial)
// ---------------------------------------------------------------------------

export interface TrialWelcomeDetail {
  expiresAt: string;
  quota: number;
  name?: string;
}

function buildTrialWelcomeHtml(clientKey: string, baseUrl: string, detail: TrialWelcomeDetail): string {
  const safeKey = escapeHtml(clientKey);
  const greeting = detail.name ? `Hi ${escapeHtml(detail.name)},` : 'Hi,';
  const docsUrl = absoluteUrl(baseUrl, '/docs');
  const pricingUrl = absoluteUrl(baseUrl, '/pricing');
  const radarUrl = absoluteUrl(baseUrl, '/v1/radar/list?min_confidence=medium');
  const mcpUrl = absoluteUrl(baseUrl, '/mcp');
  return `<!doctype html>
<html><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
<h1 style="font-size: 18px; margin: 0 0 16px;">Your EU Tenders AI trial API key</h1>
<p>${greeting}</p>
<p>Your 14-day trial is active until <strong>${escapeHtml(detail.expiresAt)}</strong> and includes <strong>${detail.quota} API calls</strong> plus the weekly medium/high renewal radar email. No card required. Below is your API key — <strong>this is the only time it is sent</strong>.</p>

<div style="background: #f5f5f5; border: 1px solid #ddd; border-radius: 6px; padding: 16px; margin: 16px 0;">
<p style="margin: 0 0 8px; font-size: 13px; color: #666; text-transform: uppercase; letter-spacing: 0.5px;">Your x-client-key</p>
<pre style="margin: 0; font-size: 15px; font-family: 'IBM Plex Mono', monospace; word-break: break-all;"><code>${safeKey}</code></pre>
</div>

<p style="font-size: 14px; line-height: 1.6;">REST — send the key as the <code>x-client-key</code> header:</p>
<pre style="background: #f5f5f5; border-radius: 4px; padding: 12px; font-size: 13px; overflow-x: auto;"><code>curl -H "x-client-key: ${safeKey}" \\
  "${radarUrl}"</code></pre>

<p style="font-size: 14px; line-height: 1.6;">MCP — send the same key as <code>x-client-key</code> (or <code>Authorization: Bearer</code>) on every request to <code>${mcpUrl}</code>.</p>

<ul style="font-size: 14px; line-height: 1.8;">
  <li>Docs &amp; full API reference: <a href="${docsUrl}">${docsUrl}</a></li>
  <li>Plans after the trial: <a href="${pricingUrl}">${pricingUrl}</a></li>
</ul>

<p style="font-size: 13px; color: #b44; margin: 16px 0;"><strong>Keep this key safe.</strong> If it is lost it cannot be recovered or re-sent.</p>

<p style="font-size: 13px; color: #666;">— The EU Tenders AI team · Software and cyber public contracts, before they are re-tendered</p>
<p style="font-size: 12px; color: #666;">EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
</body></html>`;
}

/**
 * Fire-and-forget welcome email delivering a freshly issued trial lct_ key.
 * Same never-throw semantics as the other key emails: skipped silently when
 * `cfg.resendApiKey` is empty (dev/test); transport failures are warn-logged
 * and never affect the trial row that was already created.
 */
export function notifyTrialWelcome(
  log: NotifyLogger,
  email: string,
  clientKey: string,
  detail: TrialWelcomeDetail,
  cfg: Pick<NotifyConfig, 'resendApiKey' | 'resendFrom' | 'baseUrl'>,
): void {
  if (!cfg.resendApiKey) {
    log.debug('trial welcome email skipped: RESEND_API_KEY is empty', { to: email });
    return;
  }
  sendEmail(
    log,
    cfg.resendApiKey,
    {
      from: cfg.resendFrom,
      to: [email],
      subject: 'Your EU Tenders AI trial API key (14 days, no card)',
      html: buildTrialWelcomeHtml(clientKey, cfg.baseUrl ?? '', detail),
    },
    'trial welcome email',
  );
}
