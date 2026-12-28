// App-level rate-limit policy (P1): classifies routes into stricter buckets
// than the historical flat 60/min, and prefers prepaid/trial client keys over
// IP when present. Pure helpers — limiters themselves live in ratelimit.ts.

export type RateLimitClass = 'demo' | 'mcp' | 'free' | 'default';

export interface RateLimitClassConfig {
  /** Token-bucket capacity (also the per-minute steady limit). */
  capacity: number;
  refillPerMinute: number;
  /** Human label used in the 429 envelope. */
  label: string;
}

/**
 * Exact thresholds chosen for P1 (origin Fastify, complements Cloudflare P0):
 * - demo POST: 5/min (+ separate 20/hour bucket in the server hook)
 * - MCP transport: 30/min (agents stay usable; no JS challenge here)
 * - free expensive JSON samples: 20/min
 * - paid / operator / discovery / everything else: 60/min
 */
export const RATE_LIMIT_CLASSES: Record<RateLimitClass, RateLimitClassConfig> = {
  demo: { capacity: 5, refillPerMinute: 5, label: '5 requests per minute' },
  mcp: { capacity: 30, refillPerMinute: 30, label: '30 requests per minute' },
  free: { capacity: 20, refillPerMinute: 20, label: '20 requests per minute' },
  default: { capacity: 60, refillPerMinute: 60, label: '60 requests per minute' },
};

/** Separate hour ceiling for public lead capture (email/DB spam). */
export const DEMO_HOUR_LIMIT = {
  capacity: 20,
  refillPerMinute: 20 / 60,
  label: '20 requests per hour',
} as const;

const FREE_EXPENSIVE_PATHS = new Set(['/v1/demo', '/v1/radar/preview']);

/** Classify a request into a rate-limit class from method + path (no query). */
export function classifyRateLimit(method: string, urlPath: string): RateLimitClass {
  const path = urlPath.split('?')[0] || '/';
  const m = method.toUpperCase();
  if (m === 'POST' && (path === '/v1/demo/request' || path === '/v1/trial')) return 'demo';
  if (path === '/mcp' || path.startsWith('/mcp/')) return 'mcp';
  if (m === 'GET' && FREE_EXPENSIVE_PATHS.has(path)) return 'free';
  return 'default';
}

/** Loose header bag (Fastify IncomingHttpHeaders / plain objects). */
export type RateLimitIdentityHeaders = Record<string, string | string[] | undefined>;

function headerString(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value;
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0].length > 0) return value[0];
  return undefined;
}

/**
 * Rate-limit identity priority (P1):
 * 1. X-PAYMENT proof → pay:<sha256[:24]>
 * 2. x-client-key (prepaid credits or trial `lct_` keys) → client:<sha256[:24]>
 * 3. client IP → ip:<req.ip> (requires TRUST_PROXY / correct X-Forwarded-For)
 */
export function rateLimitIdentityKey(
  headers: RateLimitIdentityHeaders,
  ip: string,
  hash: (material: string) => string,
): string {
  const pay = headerString(headers['x-payment']);
  if (pay) return `pay:${hash(pay)}`;
  const clientKey = headerString(headers['x-client-key']);
  if (clientKey) return `client:${hash(clientKey)}`;
  return `ip:${ip}`;
}

/** Parse comma/whitespace-separated deny list from env. */
export function parseDenyIps(raw: string | undefined): Set<string> {
  if (!raw || !raw.trim()) return new Set();
  return new Set(
    raw
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}
