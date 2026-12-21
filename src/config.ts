import { PUBLIC_PLAN_EUR } from './domain/public-plans.js';

export interface AppConfig {
  port: number;
  logLevel: string;
  /** value of NODE_ENV ('development' | 'production' | ...) */
  nodeEnv: string;
  databaseUrl?: string;
  /** optional low-privilege role URL for the app pool; falls back to databaseUrl */
  appDatabaseUrl?: string;
  pg: { host: string; port: number; user: string; password: string; database: string };
  /** Payment mode: 'credits' (production: card credit packs via Creem), 'dev'
   *  (local HMAC faucet test seam), or legacy 'x402' (internal tests only;
   *  rejected in production). */
  paymentsMode: 'dev' | 'credits' | 'x402';
  payHmacSecret: string;
  /** POST /v1/research price (env RESEARCH_PRICE_USD). Always paid — validated
   *  as a positive decimal string, never "0.00". Flows into the payment
   *  providers as a config-driven price override (see src/pay/prices.ts). */
  researchPriceUsd: string;
  /**
   * x402 facilitator seam. facilitatorUrl and network have safe defaults
   * (Coinbase CDP facilitator, Base Sepolia testnet); payTo has NO default —
   * production boot fails without it (see config.validate.ts).
   * network is CAIP-2: 'eip155:84532' (Base Sepolia) or 'eip155:8453' (Base).
   */
  x402: {
    facilitatorUrl: string;
    payTo?: string;
    network: string;
    facilitatorRetries: number;
    rpcUrl?: string;
  };
  operatorKey: string;
  /** Public absolute origin of this deployment (env BASE_URL, default '').
   *  Every server-emitted absolute URL (MCP server card, docs copy, sitemap,
   *  page canonicals, email links) is derived from it. Empty outside
   *  production (dev/test fall back to root-relative URLs); required to be an
   *  absolute https URL in production (see config.validate.ts). */
  baseUrl: string;
  /** Optional public origin for API/MCP-facing absolute URLs (env API_BASE_URL,
   *  default undefined). When unset, API/MCP services fall back to baseUrl —
   *  single-origin deployments keep working unchanged. Must be https in
   *  production when set (see config.validate.ts). */
  apiBaseUrl?: string;
  /** Fastify trustProxy setting: false (default), true, or a hop count */
  trustProxy: boolean | number;
  /** Operator inbox for lead-notification emails (env LEAD_NOTIFY_EMAIL). */
  notifyEmail: string;
  /** Resend HTTP API key (env RESEND_API_KEY). Empty disables lead notifications. */
  resendApiKey: string;
  /** Resend "from" header (env RESEND_FROM). Must be a verified Resend sender. */
  resendFrom: string;
  /** Send the confirmation email to the lead after a demo request
   *  (env DEMO_AUTOREPLY_ENABLED, default true). Still requires RESEND_API_KEY. */
  demoAutoReplyEnabled: boolean;
  /** max distinct client keys tracked by the in-memory rate limiter */
  rateLimitMaxKeys: number;
  /** Soft denylist of client IPs (comma/whitespace-separated env RATE_LIMIT_DENY_IPS). */
  rateLimitDenyIps: string[];
  ingestMonths: number;
  ingestOnBoot: boolean;
  ingestCronHour: number;
  /** PLACSP ingestion (P0.3): disabled by default, opt-in via PLACSP_ENABLED. */
  placsp: { enabled: boolean; maxPages: number; delayMs: number; schedule: boolean };
  /** National below-threshold sources (DE/FR/NL/PL/LV/GR/PT). Disabled by
   *  default, opt-in via NATIONAL_ENABLED. Same flag pattern as PLACSP. */
  national: { enabled: boolean; schedule: boolean; lookbackDays: number; delayMs: number };
  /** Creem MoR subscriptions (fiat-revenue-rails B2): flag-gated, default off.
   *  Secrets have no defaults — validateConfig fails closed in production
   *  when CREEM_ENABLED=true but CREEM_API_KEY / CREEM_WEBHOOK_SECRET
   *  are missing or invalid (see config.validate.ts). */
  creem: {
    enabled: boolean;
    apiKey: string;
    webhookSecret: string;
    /** Legacy single product (env CREEM_PRODUCT_ID). POST /v1/creem/checkout
     *  without a plan still charges this product. */
    productId: string;
    /** Monthly subscription price in cents (env CREEM_PRICE_CENTS).
     *  Default is the public Radar price (3900 = 39 €). /docs and /v1/pricing
     *  mirror this value; the human plan cards use PUBLIC_PLAN_EUR. */
    priceCents: number;
    /** SME plan products. Empty string = that button keeps recording interest.
     *  Never defaulted to a live or test Creem id. */
    plans?: CreemPlanProducts;
    /** One-time credit-pack products ($5/$10/$25). Empty string = that pack
     *  is not available for checkout yet. */
    creditPacks?: CreemCreditPackProducts;
    /** Creem REST origin (env CREEM_API_BASE_URL). Empty uses the live origin.
     *  No trailing slash. Host must be api.creem.io or test-api.creem.io. */
    apiBaseUrl?: string;
  };
  /** Gates the weekly digest scheduler.
   *  env SCHEDULED_GENERATION_EVENTS, default true. The harvest is gated by
   *  ingestOnBoot, not by this flag. */
  scheduledGenerationEvents: boolean;
  /** Weekly Renewal Radar digest (fiat-revenue-rails RD): flag-gated,
   *  default off. When enabled, the digest scheduler emails the configured
   *  from/bcc recipients every DIGEST_CRON. Requires RESEND_API_KEY and, in
   *  production, DIGEST_FROM_EMAIL + DIGEST_BCC (see config.validate.ts). */
  digestEnabled: boolean;
  /** Trial/pro api_clients key seam (fiat-revenue-rails B1, flag added in
   *  D3 — activation readiness): env TRIAL_ENABLED, default false like every
   *  other fiat switch. When false, lct_ keys are inert: they revert to the
   *  legacy credit/402 path (the pre-B1 behavior). kind='creem' rows keep
   *  working — purchased subscriptions are independent of trial grants.
   *  Production TRIAL_ENABLED=true requires RESEND_API_KEY + BASE_URL
   *  (see config.validate.ts). */
  trialEnabled: boolean;
  /** Cron expression for the weekly digest run (env DIGEST_CRON).
   *  Format: "M H * * DOW" (UTC); default '0 9 * * 1' = Monday 09:00 UTC. */
  digestCron: string;
  /** Digest sender address (env DIGEST_FROM_EMAIL). Must be a verified
   *  Resend sender domain in production. */
  digestFromEmail: string;
  /** Comma-separated digest recipients, delivered as Bcc (env DIGEST_BCC).
   *  The only addresses a digest ever sends to — the rate-guard that makes
   *  test/dev digest runs incapable of emailing strangers. */
  digestBcc: string;
  /** Meta Pixel id (env META_PIXEL_ID). Empty disables the browser pixel. */
  metaPixelId: string;
  /** Meta Conversions API token (env META_CAPI_ACCESS_TOKEN). Empty skips CAPI. */
  metaCapiAccessToken: string;
  /** X Pixel id (env X_PIXEL_ID). Empty disables the browser pixel. */
  xPixelId: string;
  /** X signup conversion event id (env X_CONVERSION_EVENT_ID). */
  xConversionEventId: string;
  /** Optional 15-minute booking URL (env CALENDAR_BOOKING_URL). Empty hides the CTA. */
  calendarBookingUrl: string;
}

/** Creem product ids for the public Radar / Pro / Team prices. */
export interface CreemPlanProducts {
  radarMonthly: string;
  radarAnnual: string;
  proMonthly: string;
  proAnnual: string;
  teamMonthly: string;
}

/** Creem one-time product ids for the $5/$10/$25 API credit packs. */
export interface CreemCreditPackProducts {
  pack5: string;
  pack10: string;
  pack25: string;
}

function env(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

/** Live Creem REST origin. Checkout appends /v1/… to this value. */
export const CREEM_API_BASE_DEFAULT = 'https://api.creem.io';

const CREEM_API_HOSTS = new Set(['api.creem.io', 'test-api.creem.io']);

/** Empty or whitespace uses the live origin. Trailing slashes are removed. */
export function normalizeCreemApiBaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  return trimmed || CREEM_API_BASE_DEFAULT;
}

/**
 * Null when the value is empty (live default) or an https origin on
 * api.creem.io / test-api.creem.io. Otherwise a boot violation.
 */
export function creemApiBaseViolation(raw: string | undefined): string | null {
  if (!(raw ?? '').trim()) return null;
  const value = normalizeCreemApiBaseUrl(raw);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'CREEM_API_BASE_URL must be https and its host must be api.creem.io or test-api.creem.io.';
  }
  const originOnly =
    url.protocol === 'https:' &&
    CREEM_API_HOSTS.has(url.hostname) &&
    url.username === '' &&
    url.password === '' &&
    url.port === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '';
  if (!originOnly) {
    return 'CREEM_API_BASE_URL must be https and its host must be api.creem.io or test-api.creem.io.';
  }
  return null;
}

/** TRUST_PROXY: 'true' → true, 'false'/empty → false, integer string → hop count. */
function parseTrustProxy(raw: string): boolean | number {
  const v = raw.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false' || v === '') return false;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 0) return n;
  return false;
}

/**
 * Join a root-relative path onto the deployment origin (config.baseUrl).
 * When BASE_URL is unset (dev/test — it is required in production by
 * validateConfig), this returns the path unchanged: absolute-URL features
 * fall back to safe root-relative form, never to a hardcoded host.
 * Trailing slashes on the base are normalized away.
 */
export function absoluteUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return base ? `${base}${path}` : path;
}

/**
 * Load raw config from env. Secrets have NO defaults — boot-time enforcement
 * lives in validateConfig (src/config.validate.ts), called from src/index.ts.
 */
export function loadConfig(): AppConfig {
  const mode = env('PAYMENTS_MODE', 'dev');
  return {
    port: parseInt(env('PORT', '3000'), 10),
    logLevel: env('LOG_LEVEL', 'info'),
    nodeEnv: env('NODE_ENV', 'development'),
    databaseUrl: env('DATABASE_URL') || undefined,
    appDatabaseUrl: env('APP_DATABASE_URL') || undefined,
    pg: {
      host: env('PGHOST', 'localhost'),
      port: parseInt(env('PGPORT', '5432'), 10),
      user: env('PGUSER', 'licita'),
      password: env('PGPASSWORD', 'licita'),
      database: env('PGDATABASE', 'licita'),
    },
    paymentsMode: mode === 'x402' ? 'x402' : mode === 'credits' ? 'credits' : 'dev',
    payHmacSecret: env('PAY_HMAC_SECRET'),
    researchPriceUsd: env('RESEARCH_PRICE_USD', '0.50'),
    x402: {
      facilitatorUrl: env('X402_FACILITATOR_URL', 'https://www.x402.org/facilitator'),
      payTo: env('X402_PAY_TO') || undefined,
      network: env('X402_NETWORK', 'eip155:84532'),
      /** Retries for transient facilitator/RPC failures (e.g. flaky public
       *  facilitator RPCs on mainnet). verify does not consume the nonce, so
       *  retrying it is safe; settle retries consult the on-chain nonce first
       *  to avoid double-settlement. 0 disables retries. */
      facilitatorRetries: parseInt(env('X402_FACILITATOR_RETRIES', '3'), 10),
      /** RPC used for the settle-retry nonce guard. Must be a stable public RPC
       *  for the configured network (NOT the flaky facilitator RPC). */
      rpcUrl: env('X402_RPC_URL'),
    },
    operatorKey: env('OPERATOR_KEY'),
    baseUrl: env('BASE_URL'),
    apiBaseUrl: env('API_BASE_URL') || undefined,
    notifyEmail: env('LEAD_NOTIFY_EMAIL', 'eutendersai@gmail.com'),
    resendApiKey: env('RESEND_API_KEY'),
    resendFrom: env('RESEND_FROM', 'EU Tenders AI <hola@eutendersai.com>'),
    demoAutoReplyEnabled: env('DEMO_AUTOREPLY_ENABLED', 'true') === 'true',
    trustProxy: parseTrustProxy(env('TRUST_PROXY', 'false')),
    rateLimitMaxKeys: parseInt(env('RATE_LIMIT_MAX_KEYS', '10000'), 10),
    rateLimitDenyIps: env('RATE_LIMIT_DENY_IPS', '')
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    ingestMonths: parseInt(env('INGEST_MONTHS', '48'), 10),
    ingestOnBoot: env('INGEST_ON_BOOT', 'false') === 'true',
    ingestCronHour: parseInt(env('INGEST_CRON_HOUR', '4'), 10),
    placsp: {
      enabled: env('PLACSP_ENABLED', 'false') === 'true',
      maxPages: parseInt(env('PLACSP_MAX_PAGES', '5'), 10),
      delayMs: parseInt(env('PLACSP_DELAY_MS', '500'), 10),
      schedule: env('PLACSP_SCHEDULE', 'false') === 'true',
    },
    national: {
      enabled: env('NATIONAL_ENABLED', 'false') === 'true',
      schedule: env('NATIONAL_SCHEDULE', 'false') === 'true',
      lookbackDays: parseInt(env('NATIONAL_LOOKBACK_DAYS', '14'), 10),
      delayMs: parseInt(env('NATIONAL_DELAY_MS', '500'), 10),
    },
    creem: {
      enabled: env('CREEM_ENABLED', 'false') === 'true',
      apiKey: env('CREEM_API_KEY'),
      webhookSecret: env('CREEM_WEBHOOK_SECRET'),
      productId: env('CREEM_PRODUCT_ID'),
      priceCents: parseInt(env('CREEM_PRICE_CENTS', String(PUBLIC_PLAN_EUR.radarMonthly * 100)), 10),
      plans: {
        radarMonthly: env('CREEM_PRODUCT_ID_RADAR_MONTHLY'),
        radarAnnual: env('CREEM_PRODUCT_ID_RADAR_ANNUAL'),
        proMonthly: env('CREEM_PRODUCT_ID_PRO_MONTHLY'),
        proAnnual: env('CREEM_PRODUCT_ID_PRO_ANNUAL'),
        teamMonthly: env('CREEM_PRODUCT_ID_TEAM_MONTHLY'),
      },
      creditPacks: {
        pack5: env('CREEM_PRODUCT_ID_CREDITS_5'),
        pack10: env('CREEM_PRODUCT_ID_CREDITS_10'),
        pack25: env('CREEM_PRODUCT_ID_CREDITS_25'),
      },
      apiBaseUrl: normalizeCreemApiBaseUrl(env('CREEM_API_BASE_URL')),
    },
    scheduledGenerationEvents: env('SCHEDULED_GENERATION_EVENTS', 'true') === 'true',
    digestEnabled: env('DIGEST_ENABLED', 'false') === 'true',
    digestCron: env('DIGEST_CRON', '0 9 * * 1'),
    digestFromEmail: env('DIGEST_FROM_EMAIL'),
    digestBcc: env('DIGEST_BCC'),
    trialEnabled: env('TRIAL_ENABLED', 'false') === 'true',
    metaPixelId: env('META_PIXEL_ID'),
    metaCapiAccessToken: env('META_CAPI_ACCESS_TOKEN'),
    xPixelId: env('X_PIXEL_ID'),
    xConversionEventId: env('X_CONVERSION_EVENT_ID'),
    calendarBookingUrl: env('CALENDAR_BOOKING_URL'),
  };
}
