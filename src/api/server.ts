// buildServer(config, db) — Fastify instance wiring validation, payment, rate
// limiting, error envelope, request logging and all /v1 routes (SPEC §5 + §9).

import { createHash, randomUUID } from 'node:crypto';
import { parse as parseQueryString } from 'node:querystring';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import type { AppConfig } from '../config.js';
import type { Db } from '../db/client.js';
import { createLogger } from '../obs/log.js';
import { createMetrics } from '../obs/metrics.js';
import { logRequest, hashIp, strField } from '../obs/requestlog.js';
import { refundCharge } from '../pay/middleware.js';
import { paymentPreHandler, initPayments } from '../pay/middleware.js';
import { createRateLimiter, type RateLimiter } from './ratelimit.js';
import {
  DEMO_HOUR_LIMIT,
  RATE_LIMIT_CLASSES,
  classifyRateLimit,
  rateLimitIdentityKey,
  type RateLimitClass,
} from './ratelimit-policy.js';
import { buildOpenApi } from './openapi.js';
import { errorEnvelope, HttpError, type RouteCtx, validate } from './routes/common.js';
import { searchHandler, searchValidation } from './routes/search.js';
import { tenderHandler, tenderIdValidation } from './routes/tenders.js';
import {
  companyAwardsHandler,
  companyAwardsValidation,
  companyIdValidation,
  companyProfileHandler,
  opportunitiesHandler,
  opportunitiesValidation,
} from './routes/companies.js';
import { buyerHistoryHandler, buyerIdValidation } from './routes/buyers.js';
import { renewalsHandler, renewalsValidation } from './routes/renewals.js';
import { radarPreviewHandler, radarPreviewValidation } from './routes/radar.js';
import {
  followHandler,
  followValidation,
  noticeAlertsHandler,
  planBuyerHandler,
  planCompanyHandler,
  planIdValidation,
  radarListHandler,
  radarListValidation,
  teamInviteHandler,
  teamInviteValidation,
} from './routes/plans.js';
import { customerRadarDigestHandler, unsubscribeHandler } from '../obs/customer-radar.js';
import { researchHandler, researchBodyValidation } from './routes/research.js';
import {
  demoHandler,
  demoListQueryValidation,
  demoRequestHandler,
  demoRequestStatusHandler,
  demoRequestValidation,
  demoRequestsListHandler,
  demoStatusParamValidation,
  demoStatusValidation,
} from './routes/demo.js';
import { trialHandler, trialRequestValidation } from './routes/trial.js';
import { pricingHandler } from './routes/pricing.js';
import { healthFeatures, readinessHandler } from './routes/readiness.js';
import { pingDatabase } from './health.js';
import { createDb } from '../db/client.js';
import { billingGetHandler, creemCheckoutHandler, creemCheckoutValidation, creemWebhookHandler } from './routes/billing.js';
import { defaultStatsRange, demoStatsHandler, paymentsStatsHandler, recentStatsHandler, statsAuth, statsHandler, statsQueryValidation } from './routes/stats.js';
import { renderWeb404 } from '../web/pages.js';
import { localeFromPath } from '../web/i18n.js';

/** Rate-limit identity: X-PAYMENT → x-client-key (prepaid/trial) → client IP. */
export function rateLimitKey(req: FastifyRequest): string {
  return rateLimitIdentityKey(req.headers, req.ip, (material) =>
    createHash('sha256').update(material).digest('hex').slice(0, 24),
  );
}

// Public web page routes served by registerWeb (011_web_traffic.sql: kind='page').
// Exact paths (TRUST_PAGES slugs + explicit data/spain, data/eu, data)
// plus prefix rules for dynamic slugs (/use-cases/:slug, /data/:region).
// The content-type gate (text/html) keeps /mcp (SSE) and /llms.txt (text/plain)
// out of the page bucket; /dashboard/* pages are operator-only, not public.
const PUBLIC_WEB_EXACT = new Set([
  '/',
  '/es',
  '/pricing',
  '/es/pricing',
  '/docs',
  '/radar',
  '/radar/baja',
  '/developers',
  '/es/developers',
  '/use-cases',
  '/es/use-cases',
  '/data',
  '/es/data',
  '/data/spain',
  '/es/data/spain',
  '/data/eu',
  '/es/data/eu',
  '/about',
  '/es/about',
  '/methodology',
  '/es/methodology',
  '/security',
  '/es/security',
  '/privacy',
  '/es/privacy',
  '/terms',
  '/es/terms',
  '/status',
  '/es/status',
  '/radar',
  '/es/radar',
  '/glossary',
  '/es/glossary',
  '/guides/prioritize-public-it-renewals',
  '/es/guides/prioritize-public-it-renewals',
]);
const PUBLIC_WEB_PREFIX = ['/use-cases/', '/data/', '/es/'];

function isPublicWebPage(req: FastifyRequest, reply: FastifyReply): boolean {
  if (reply.statusCode !== 200) return false;
  const ct = reply.getHeader('content-type');
  const contentType = typeof ct === 'string' ? ct : Array.isArray(ct) ? String(ct[0]) : '';
  if (!contentType.toLowerCase().startsWith('text/html')) return false;
  const path = (req.url ?? '').split('?')[0];
  return PUBLIC_WEB_EXACT.has(path) || PUBLIC_WEB_PREFIX.some((p) => path.startsWith(p));
}

export async function buildServer(config: AppConfig, db: Db): Promise<FastifyInstance> {
  // Own payment initialization: REST payment enforcement must not depend on
  // mountMcp. mountMcp reuses this initialized runtime via getPaymentProvider().
  initPayments(config, db);

  const log = createLogger(config.logLevel);
  const metrics = createMetrics();
  const maxKeys = config.rateLimitMaxKeys;
  const limiters: Record<RateLimitClass, RateLimiter> = {
    demo: createRateLimiter({ ...RATE_LIMIT_CLASSES.demo, maxKeys }),
    mcp: createRateLimiter({ ...RATE_LIMIT_CLASSES.mcp, maxKeys }),
    free: createRateLimiter({ ...RATE_LIMIT_CLASSES.free, maxKeys }),
    default: createRateLimiter({ ...RATE_LIMIT_CLASSES.default, maxKeys }),
  };
  // Second ceiling for public lead capture (email/DB spam across the hour).
  const demoHourLimiter = createRateLimiter({
    capacity: DEMO_HOUR_LIMIT.capacity,
    refillPerMinute: DEMO_HOUR_LIMIT.refillPerMinute,
    maxKeys,
  });
  const denyIps = new Set(config.rateLimitDenyIps);
  const ctx: RouteCtx = {
    config,
    db,
    log,
    metrics,
    refund: (charge) => refundCharge(db, charge),
  };

  const app = Fastify({
    logger: false, // structured JSON logs go through src/obs/log.ts
    genReqId: () => randomUUID(),
    // TRUST_PROXY must match the reverse-proxy hop count so req.ip comes from
    // X-Forwarded-For (Caddy should forward CF-Connecting-IP when peers are
    // Cloudflare). Misconfigured hops → wrong rate-limit keys.
    trustProxy: config.trustProxy,
  });
  // Baseline security headers on every response (HTML pages, REST JSON, MCP).
  // CSP allows the Google Fonts stylesheets, the first-party inline scripts /
  // styles that render the pages, and the consent-gated Meta/X pixels.
  const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://connect.facebook.net https://static.ads-twitter.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self' https://connect.facebook.net https://www.facebook.com https://analytics.twitter.com https://*.twitter.com",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    reply.header('content-security-policy', contentSecurityPolicy);
    return payload;
  });
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
    try { done(null, parseQueryString(body as string)); } catch (error) { done(error as Error, undefined); }
  });
  // JSON parser with raw-body capture for the Creem webhook route (B2.3):
  // the signature is computed over the exact bytes Creem sent, so the
  // parsed object is never re-serialized for verification. All other routes
  // behave exactly as Fastify's default JSON parser.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    try {
      if (req.url.includes('/v1/creem/webhook')) {
        req.rawBody = body as string;
      }
      done(null, JSON.parse(body as string));
    } catch (error) {
      // A malformed JSON body is a client error, not a 500: without an
      // explicit statusCode the global error handler would classify it as an
      // internal failure (C2.1 envelope standardization).
      done(Object.assign(error as Error, { statusCode: 400 }), undefined);
    }
  });

  // --- rate limiting (per-class token buckets; P1 stricter free/MCP/demo) ----
  app.addHook('onRequest', (req, reply, done) => {
    // Creem webhook is exempt from the ip-keyed limiter: Creem's rotating
    // egress IPs would otherwise trip the bucket (design SS8). Signature
    // verification is the webhook's own throttling control.
    if (req.url.includes('/v1/creem/webhook')) {
      done();
      return;
    }

    const key = rateLimitKey(req);
    if (denyIps.has(req.ip)) {
      metrics.inc('rate_limited_total');
      req.errorCode = 'rate_limited';
      void reply
        .code(429)
        .header('retry-after', '3600')
        .send(
          errorEnvelope(
            'rate_limited',
            'Rate limit exceeded: client IP is denylisted.',
            'Contact the operator if you believe this is an error.',
          ),
        );
      return;
    }

    const cls = classifyRateLimit(req.method, req.url);
    const r = limiters[cls].take(key);
    if (!r.allowed) {
      metrics.inc('rate_limited_total');
      req.errorCode = 'rate_limited';
      void reply
        .code(429)
        .header('retry-after', String(r.retryAfterSec))
        .send(
          errorEnvelope(
            'rate_limited',
            `Rate limit exceeded: ${RATE_LIMIT_CLASSES[cls].label} per client.`,
            `Retry after ${r.retryAfterSec}s. Reduce polling; results are also available via pagination.`,
          ),
        );
      return;
    }

    if (cls === 'demo') {
      const hour = demoHourLimiter.take(key);
      if (!hour.allowed) {
        metrics.inc('rate_limited_total');
        req.errorCode = 'rate_limited';
        void reply
          .code(429)
          .header('retry-after', String(hour.retryAfterSec))
          .send(
            errorEnvelope(
              'rate_limited',
              `Rate limit exceeded: ${DEMO_HOUR_LIMIT.label} per client.`,
              `Retry after ${hour.retryAfterSec}s. Demo capture is capped to protect inbox and storage.`,
            ),
          );
        return;
      }
    }

    done();
  });

  // --- async, fire-and-forget request logging ----------------------------------
  // onResponse also owns the compensating refund so the row records the outcome:
  // a charge we gave back must not read as money collected.
  app.addHook('onResponse', async (req, reply) => {
    // Skip pure 429s under flood so request_logs does not amplify DB writes.
    if (reply.statusCode === 429) return;
    const query = (req.query ?? {}) as Record<string, unknown>;
    const params = (req.params ?? {}) as Record<string, unknown>;
    const routeUrl = req.routeOptions?.url;
    const webPage = isPublicWebPage(req, reply);
    // Reversible debit (credit/trial/creem) committed by the payment gate: a 5xx
    // means we took money for a response that never existed — give it back
    // exactly once, then record it. 4xx stays charged (the query was delivered).
    // A handler may also refund an empty answer itself (zero-result research);
    // it clears `debit` and sets `refunded`, so we only record it here.
    // x402 settles on-chain and never sets `debit`.
    let refunded = req.payment?.refunded === true;
    const debit = req.payment?.debit;
    if (!refunded && debit && reply.statusCode >= 500) {
      try {
        refunded = await refundCharge(db, debit);
        log.info('payment_refund', {
          endpoint: debit.endpoint,
          provider: debit.provider,
          amount_cents: debit.amountCents,
          refunded,
        });
      } catch (err) {
        log.warn('payment_refund_failed', {
          endpoint: debit.endpoint,
          provider: debit.provider,
          amount_cents: debit.amountCents,
          error: String(err),
        });
      }
    }
    logRequest(db, log, {
      client_key: req.payment?.clientKey ?? hashIp(req.ip, config.operatorKey),
      endpoint: `${req.method} ${typeof routeUrl === 'string' ? routeUrl : req.url.split('?')[0]}`,
      method: req.method,
      status: reply.statusCode,
      latency_ms: reply.elapsedTime,
      cpv: strField(query.cpv),
      buyer:
        strField(query.buyer) ??
        (typeof routeUrl === 'string' && routeUrl.startsWith('/v1/buyers/')
          ? strField(String(params.id ?? ''))
          : null),
      company:
        strField(query.company) ??
        (typeof routeUrl === 'string' && routeUrl.startsWith('/v1/companies/')
          ? strField(String(params.id ?? ''))
          : null),
      // `paymentFailureKind` (set by the pay middleware) carries the granular
      // payment-rejection reason — falls back to the public `errorCode` for
      // non-payment failures (rate limit, internal, etc.). Operator-only.
      error: req.paymentFailureKind ?? req.errorCode ?? null,
      paid: req.payment?.paid ?? false,
      // Charge facts (migration 014): price_usd is the route's list price for
      // this call ('0.00' = free endpoint, >0 = paid endpoint, charged or not);
      // payment_provider is non-null only when money was actually taken.
      price_usd: req.endpointPrice ?? req.payment?.priceUsd ?? null,
      payment_provider: req.payment?.provider ?? null,
      refunded,
      q: strField(query.q),
      zero_result: req.zeroResult === true,
      user_agent: strField(req.headers['user-agent']),
      source: 'rest',
      kind: webPage ? 'page' : 'api',
      referer: webPage ? strField(req.headers['referer'] as string | undefined) : null,
    });
  });

  // --- error envelope ------------------------------------------------------------
  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err instanceof HttpError) {
      req.errorCode = err.code;
      metrics.inc('api_errors', { code: err.code });
      return reply.code(err.statusCode).send(errorEnvelope(err.code, err.message, err.hint));
    }
    const status = typeof err.statusCode === 'number' ? err.statusCode : 500;
    if (status >= 500) {
      req.errorCode = 'internal';
      log.error('unhandled error', { error: String(err), stack: err.stack, url: req.url });
      metrics.inc('api_errors', { code: 'internal' });
      return reply
        .code(500)
        .send(
          errorEnvelope(
            'internal',
            'Internal server error.',
            'Retry; if it persists, report meta request id to the operator.',
          ),
        );
    }
    const code =
      status === 404 ? 'not_found' : status === 429 ? 'rate_limited' : 'invalid_query';
    req.errorCode = code;
    metrics.inc('api_errors', { code });
    return reply.code(status).send(errorEnvelope(code, err.message));
  });

  app.setNotFoundHandler((req, reply) => {
    req.errorCode = 'not_found';
    const path = req.url.split('?')[0];
    // Machine/API paths keep the JSON not_found envelope; everything else
    // renders the locale-aware HTML 404 (spec R4/M2 + R4.1.1 JSON drift).
    const isMachinePath =
      /^\/(?:v1|mcp)(?:\/|$)/.test(path) ||
      /\.json$/.test(path) ||
      /^\/(?:openapi\.json|\.well-known|llms\.txt|robots\.txt|styles\.css|sitemap\.xml|health)(?:\/|$)/.test(path);
    if (isMachinePath) {
      return reply
        .code(404)
        .send(
          errorEnvelope(
            'not_found',
            `Route ${req.method} ${path} not found.`,
            'See GET /openapi.json or /llms.txt for available endpoints.',
          ),
        );
    }
    return reply
      .code(404)
      .type('text/html; charset=utf-8')
      .send(renderWeb404(config, localeFromPath(path)));
  });

  // --- routes -------------------------------------------------------------------
  app.get(
    '/v1/search',
    { preHandler: [searchValidation, paymentPreHandler('GET /v1/search')] },
    searchHandler(ctx),
  );
  app.get(
    '/v1/tenders/:id',
    { preHandler: [tenderIdValidation, paymentPreHandler('GET /v1/tenders/:id')] },
    tenderHandler(ctx),
  );
  app.get(
    '/v1/companies/:id',
    { preHandler: [companyIdValidation, paymentPreHandler('GET /v1/companies/:id')] },
    companyProfileHandler(ctx),
  );
  app.get(
    '/v1/companies/:id/awards',
    { preHandler: [companyIdValidation, companyAwardsValidation, paymentPreHandler('GET /v1/companies/:id/awards')] },
    companyAwardsHandler(ctx),
  );
  app.get(
    '/v1/companies/:id/opportunities',
    { preHandler: [companyIdValidation, opportunitiesValidation, paymentPreHandler('GET /v1/companies/:id/opportunities')] },
    opportunitiesHandler(ctx),
  );
  app.get(
    '/v1/buyers/:id/history',
    { preHandler: [buyerIdValidation, paymentPreHandler('GET /v1/buyers/:id/history')] },
    buyerHistoryHandler(ctx),
  );
  app.get(
    '/v1/renewals',
    { preHandler: [renewalsValidation, paymentPreHandler('GET /v1/renewals')] },
    renewalsHandler(ctx),
  );
  app.post(
    '/v1/research',
    { preHandler: [researchBodyValidation, paymentPreHandler('POST /v1/research')] },
    researchHandler(ctx),
  );
  // free endpoints
  app.get('/v1/demo', { preHandler: [paymentPreHandler('GET /v1/demo')] }, demoHandler(ctx));
  app.get(
    '/v1/radar/preview',
    { preHandler: [radarPreviewValidation, paymentPreHandler('GET /v1/radar/preview')] },
    radarPreviewHandler(ctx),
  );
  app.get('/v1/radar/list', { preHandler: [radarListValidation] }, radarListHandler(ctx));
  app.get('/v1/plans/buyers/:id', { preHandler: [planIdValidation] }, planBuyerHandler(ctx));
  app.get('/v1/plans/companies/:id', { preHandler: [planIdValidation] }, planCompanyHandler(ctx));
  app.post('/v1/team/invites', { preHandler: [teamInviteValidation] }, teamInviteHandler(ctx));
  app.post('/v1/plans/follows', { preHandler: [followValidation] }, followHandler(ctx));
  app.get('/v1/plans/alerts', noticeAlertsHandler(ctx));
  app.get('/radar/baja', unsubscribeHandler(ctx));
  app.post('/v1/radar/digest', { preHandler: [statsAuth(config.operatorKey)] }, customerRadarDigestHandler(ctx));
  app.post('/v1/demo/request', { preHandler: [demoRequestValidation] }, demoRequestHandler(ctx));
  // Self-serve 14-day trial key (no card) — TRIAL_ENABLED-gated, 404 when disabled.
  app.post('/v1/trial', { preHandler: [trialRequestValidation] }, trialHandler(ctx));
  // Operator-only lead management (x-operator-key, same gate as /v1/stats*).
  app.get('/v1/demo/requests', { preHandler: [statsAuth(config.operatorKey), demoListQueryValidation] }, demoRequestsListHandler(ctx));
  app.patch('/v1/demo/requests/:id', { preHandler: [statsAuth(config.operatorKey), demoStatusParamValidation, demoStatusValidation] }, demoRequestStatusHandler(ctx));
  app.get('/v1/pricing', pricingHandler(ctx));
  app.get('/v1/billing', { preHandler: [paymentPreHandler('GET /v1/billing')] }, billingGetHandler(ctx));
  const statsEndpoint = statsHandler(ctx);
  app.get('/v1/stats', { preHandler: [statsAuth(config.operatorKey), statsQueryValidation] }, statsEndpoint);
  // Warm the default 30-day operator range once the server is listening, so
  // the first dashboard visit does not pay the cold aggregation cost.
  app.addHook('onListen', (done) => {
    statsEndpoint.warm(defaultStatsRange());
    done();
  });
  app.get('/v1/stats/demo', { preHandler: [statsAuth(config.operatorKey)] }, demoStatsHandler(ctx));
  app.get('/v1/stats/recent', { preHandler: [statsAuth(config.operatorKey)] }, recentStatsHandler(ctx));
  app.get('/v1/stats/payments', { preHandler: [statsAuth(config.operatorKey)] }, paymentsStatsHandler(ctx));
// D1 activation readiness: operator-only, read-only fiat-revenue grant state.
  app.get('/v1/stats/readiness', { preHandler: [statsAuth(config.operatorKey)] }, readinessHandler(ctx));
  // Creem MoR surface (B2.3/B2.5) — flag-gated, 404 when disabled.
  app.post('/v1/creem/webhook', creemWebhookHandler(ctx));
  app.post(
    '/v1/creem/checkout',
    { preHandler: [creemCheckoutValidation] },
    creemCheckoutHandler(ctx),
  );
  app.get('/openapi.json', async (_req, reply) => reply.send(buildOpenApi()));

  // Dedicated health pool so SELECT 1 is not queued behind radar preview
  // queries on the shared request pool. Tests pass a fake db and stay on it.
  const hasDbTarget = Boolean(config.databaseUrl || config.appDatabaseUrl || config.pg.host);
  const healthDb = config.nodeEnv !== 'test' && hasDbTarget ? createDb(config, { max: 1 }) : db;
  if (healthDb !== db) {
    app.addHook('onClose', async () => {
      await healthDb.end();
    });
  }

  // Liveness/readiness: 200 when `SELECT 1` succeeds, 503 otherwise.
  // Free, no payment hook (used by Docker HEALTHCHECK).
  app.get('/health', async (_req, reply) => {
    try {
      await pingDatabase(healthDb);
      return reply.send({ status: 'ok', db: 'up', features: healthFeatures(config) });
    } catch {
      try {
        await pingDatabase(healthDb);
        return reply.send({ status: 'ok', db: 'up', features: healthFeatures(config) });
      } catch {
        return reply.code(503).send({ status: 'degraded', db: 'down', features: healthFeatures(config) });
      }
    }
  });

  return app;
}
