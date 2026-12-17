// i18n resolver for the bilingual public site.
//
// Design:
//   - English is the default locale. Human hrefs are bare ("/data/spain", …).
//   - Spanish human hrefs are /es-prefixed (/es/data, /es/pricing, …).
//   - Dev-surface hrefs stay bare on both locales (/docs, /v1/*, /mcp, …).
//   - Additional locales (fr, de, it) can follow the same prefix pattern later.
//
// t():  Hard-fails on a missing key AND on a missing variable (fail-fast).
//       No silent English leak.
//
// href(): EN → passthrough; ES prefixes /es; dev surfaces stay bare.
import { es } from './locales/es.js';
import { en } from './locales/en.js';
import type { Locale } from './locales/types.js';

export type LocaleCode = 'es' | 'en';

export const LOCALES: Record<LocaleCode, Locale> = { es, en };

const DEV_SURFACE_PATTERNS: readonly RegExp[] = [
  /^\/docs(\/|$)/,
  /^\/v1(\/|$)/,
  /^\/mcp(\/|$)/,
  /^\/llms\.txt(\/|$)/,
  /^\/llms-full\.txt(\/|$)/,
  /^\/openapi\.json(\/|$)/,
  /^\/styles\.css(\/|$)/,
  /^\/sitemap\.xml(\/|$)/,
  /^\/robots\.txt(\/|$)/,
  /^\/\.well-known(\/|$)/,
  /^\/health(\/|$)/,
];

function leafAt(obj: Locale, dotPath: string): string {
  const parts = dotPath.split('.');
  let cursor: unknown = obj;
  for (const part of parts) {
    if (cursor == null || typeof cursor !== 'object') {
      throw new Error(`Missing locale key: ${dotPath}`);
    }
    const next = (cursor as Record<string, unknown>)[part];
    if (next === undefined) {
      throw new Error(`Missing locale key: ${dotPath}`);
    }
    cursor = next;
  }
  if (typeof cursor !== 'string') {
    throw new Error(`Missing locale key: ${dotPath}`);
  }
  return cursor;
}

function substitute(template: string, vars?: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_match, token: string) => {
    const value = vars?.[token];
    if (value === undefined) {
      throw new Error(`Missing variable "${token}" in t() call`);
    }
    return String(value);
  });
}

export function t(locale: LocaleCode, key: string, vars?: Record<string, string | number>): string {
  const template = leafAt(LOCALES[locale], key);
  return substitute(template, vars);
}

/**
 * Prefix a path for Spanish readers; passthrough for English (default).
 *
 * Rules:
 *   1. EN → passthrough.
 *   2. `/es` or `/es/…` → passthrough (idempotent).
 *   3. Dev surfaces stay bare.
 *   4. "/" → "/es".
 *   5. "/#…" → "/es" + path.slice(1).
 *   6. Else → "/es" + path.
 */
export function href(locale: LocaleCode, path: string): string {
  if (locale === 'en') return path;
  if (path === '/es' || path.startsWith('/es/')) return path;
  if (DEV_SURFACE_PATTERNS.some((rx) => rx.test(path))) return path;
  if (path === '/') return '/es';
  if (path.startsWith('/#')) return `/es${path.slice(1)}`;
  return `/es${path}`;
}

/** `/es`, `/es/…` → 'es'; everything else → 'en'. */
export function localeFromPath(path: string): LocaleCode {
  if (path === '/es' || path.startsWith('/es/')) return 'es';
  return 'en';
}

export function otherLocale(locale: LocaleCode): LocaleCode {
  return locale === 'es' ? 'en' : 'es';
}

export function languageName(locale: LocaleCode): string {
  return locale === 'es' ? 'Español' : 'English';
}

/** Unprefixed human path for a request path (`/es/radar` → `/radar`, `/radar` → `/radar`). */
export function bareHumanPath(path: string): string {
  const bare = path.split('?')[0] || '/';
  if (bare === '/es' || bare === '/es/') return '/';
  if (bare.startsWith('/es/')) return bare.slice(3) || '/';
  if (bare === '/en' || bare === '/en/') return '/';
  if (bare.startsWith('/en/')) return bare.slice(3) || '/';
  return bare || '/';
}
