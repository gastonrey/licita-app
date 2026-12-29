// registerWeb(app, config) — discovery surfaces (SPEC §7): /, /docs, /pricing,
// /llms.txt, /robots.txt, the MCP server card and the dev faucet. Plain
// semantic HTML. Customer-facing brand is "EU Tenders AI". The MCP server id stays "licita".
// /openapi.json is served by src/api/server.ts (W2); we only link to it.

import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { CREDIT_PACKS, ENDPOINT_PRICES, type CreditPack } from '../domain/types.js';
import { formatPublicEur, PUBLIC_PLAN_EUR } from '../domain/public-plans.js';
import { SIGNUP_REGION_OPTIONS } from '../domain/regions.js';
import { absoluteUrl, type AppConfig } from '../config.js';
import { creditPackProductId, planProductId, type CreemInterval } from '../pay/creem.js';
import { registerDevFaucet } from '../pay/devProvider.js';
import { HUMAN_CSS } from './site.css.js';

/** Short content hash so a deploy changes the stylesheet URL and bypasses CDN caches. */
export const STYLES_CSS_VERSION = createHash('sha256').update(HUMAN_CSS).digest('hex').slice(0, 8);
import {
  loadEarlyAccessPreviewRows,
  registerMediaRoutes,
  renderEarlyAccessBody,
} from './early-access.js';
import { t, href, otherLocale, languageName, bareHumanPath, type LocaleCode } from './i18n.js';
import type { TrustPageSlug } from './locales/types.js';
import { homeScript, radarScript, signupScript } from './preview-script.js';
import { consentBanner, trackingBoot } from './tracking-script.js';
import { OG_PNG } from './og-image.js';
import type { Db } from '../db/client.js';
import { radarPreviewData } from '../api/routes/radar.js';
import {
  coverageFlags,
  coverageOfferSentence,
  loadSourceMetadata,
  recordsCell,
} from '../domain/coverage.js';
import { contractAmount } from '../domain/amounts.js';
import { LOGO_PNG } from './logo-image.js';
import {
  OG_HOME_PNG,
  OG_PRICING_PNG,
  OG_RADAR_PNG,
  OG_VARIANT_PATHS,
  ogImageAltForPath,
  resolveOgImagePath,
} from './og-variants.js';
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_DESCRIPTION,
  SITEMAP_LASTMOD,
  breadcrumbLd,
  faqLd,
  howToLd,
  jsonLdScript,
  organizationLd,
  pricingProductLd,
  websiteLd,
} from './seo.js';

/** Long-lived cache for versioned-by-deploy static assets (CSS + brand images). */
const STATIC_ASSET_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

const CSS = `
:root { color-scheme: dark; }
main > *:first-child { margin-top: 0; }
`;

/** Escape a string for safe interpolation into HTML attribute values. */
function escapeAttr(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
}

/** Escape a string for safe interpolation into XML text nodes. */
function escapeXml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] ?? c));
}

/**
 * SEO/social head extras for a human page (spec DR3/DR4 + R3): per-locale
 * canonical, hreflang pair (es | en) + x-default→/, og:locale + og:locale:alternate,
 * og:type/site_name/title/description/url/image and twitter:card, all derived from
 * config.baseUrl (root-relative fallback when BASE_URL is unset — dev/test).
 * Single-locale pages (/docs) render canonical + their own og:locale only —
 * no hreflang alternates, no x-default (design: docs opts.switcher=false).
 */
function pageMeta(
  locale: LocaleCode,
  config: AppConfig,
  path: string,
  title: string,
  description?: string,
  opts: { singleLocale?: boolean } = {},
): string {
  const url = escapeAttr(absoluteUrl(config.baseUrl, path));
  const bare = bareHumanPath(path);
  const enHref = absoluteUrl(config.baseUrl, bare);
  const esHref = absoluteUrl(config.baseUrl, href('es', bare));
  const lines = [`<link rel="canonical" href="${url}">`];
  if (!opts.singleLocale) {
    lines.push(
      `<link rel="alternate" hreflang="es" href="${escapeAttr(esHref)}">`,
      `<link rel="alternate" hreflang="en" href="${escapeAttr(enHref)}">`,
      `<link rel="alternate" hreflang="x-default" href="${escapeAttr(absoluteUrl(config.baseUrl, '/'))}">`,
    );
  }
  lines.push(`<meta property="og:locale" content="${locale === 'es' ? 'es_ES' : 'en_US'}">`);
  if (!opts.singleLocale) {
    lines.push(`<meta property="og:locale:alternate" content="${locale === 'es' ? 'en_US' : 'es_ES'}">`);
  }
  const desc = escapeAttr(description ?? SITE_DESCRIPTION);
  const socialTitle = escapeAttr(`${title} — EU Tenders AI`);
  const ogPath = resolveOgImagePath(path);
  const image = escapeAttr(absoluteUrl(config.baseUrl, ogPath));
  const imageAlt = escapeAttr(ogImageAltForPath(path));
  lines.push(
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="EU Tenders AI">',
    `<meta property="og:title" content="${socialTitle}">`,
    `<meta property="og:description" content="${desc}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:width" content="${OG_IMAGE_WIDTH}">`,
    `<meta property="og:image:height" content="${OG_IMAGE_HEIGHT}">`,
    `<meta property="og:image:alt" content="${imageAlt}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${socialTitle}">`,
    `<meta name="twitter:description" content="${desc}">`,
    `<meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:image:alt" content="${imageAlt}">`,
    `<meta name="description" content="${desc}">`,
  );
  return lines.join('\n');
}

function page(
  locale: LocaleCode,
  title: string,
  body: string,
  opts: {
    config?: AppConfig;
    path?: string;
    description?: string;
    switcher?: boolean;
    noindex?: boolean;
    switchSearch?: string;
    graph?: Record<string, unknown>[];
    bodyClass?: string;
  } = {},
): string {
  const meta =
    opts.config && opts.path !== undefined
      ? pageMeta(locale, opts.config, opts.path, title, opts.description, {
          singleLocale: opts.switcher === false,
        })
      : '';
  const description = opts.description ?? SITE_DESCRIPTION;
  const graph =
    opts.config && opts.path !== undefined
      ? [organizationLd(opts.config, locale), websiteLd(opts.config, locale, opts.path, description), ...(opts.graph ?? [])]
      : [
          {
            '@type': 'WebSite',
            name: 'EU Tenders AI',
            inLanguage: locale,
            description: opts.description ?? t(locale, 'jsonLd.description'),
          },
        ];
  const jsonLd = jsonLdScript(graph);
  const bodyClass = publicThemeClass(opts.bodyClass);
  const bodyAttr = ` class="${escapeAttr(bodyClass)}"`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0F172A">
${opts.noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="stylesheet" href="/styles.css?v=${STYLES_CSS_VERSION}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,500&family=Public+Sans:wght@400;500;600&family=Azeret+Mono:wght@400;500;600&display=optional">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,500&family=Public+Sans:wght@400;500;600&family=Azeret+Mono:wght@400;500;600&display=optional">
${meta}
${jsonLd}
<title>${title} — EU Tenders AI</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23081224'/%3E%3Ctext x='16' y='21' text-anchor='middle' font-family='Arial,sans-serif' font-size='13' font-weight='700' fill='%23FFFFFF'%3EEU%3C/text%3E%3Ccircle cx='25' cy='25' r='3.2' fill='%230B5FFF'/%3E%3C/svg%3E">
<style>${CSS}</style>
</head>
<body${bodyAttr}>
${consentBanner(locale)}
${nav(locale, opts.path ?? '/', opts.switcher !== false, opts.switchSearch ?? '', bodyClass)}
<main id="main-content" tabindex="-1">
${body}
</main>
${footer(locale, bodyClass)}
${trackingBoot(opts.config)}
<script>(function(){var h=document.querySelector('.site-header');if(h){var onScroll=function(){h.classList.toggle('is-scrolled',window.scrollY>12);};onScroll();window.addEventListener('scroll',onScroll,{passive:true});}var b=document.getElementById('burger'),n=document.getElementById('primary-nav');if(b&&n){function setOpen(o){n.classList.toggle('open',o);b.setAttribute('aria-expanded',o?'true':'false');b.textContent=o?'✕':'☰';}b.addEventListener('click',function(){setOpen(!n.classList.contains('open'));});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&n.classList.contains('open')){setOpen(false);b.focus();}});}document.querySelectorAll('a.lang-switch').forEach(function(a){a.addEventListener('click',function(e){if(!location.hash)return;e.preventDefault();var href=a.getAttribute('href')||'/';var hash=location.hash;location.href=href.split('#')[0]+hash;});});if(location.hash==='#alta'){var email=document.getElementById('demo-request-email')||document.querySelector('#alta input[type=email]');if(email)setTimeout(function(){email.focus();},0);}document.querySelectorAll('a[href*="#alta"]').forEach(function(a){a.addEventListener('click',function(){setTimeout(function(){var email=document.getElementById('demo-request-email')||document.querySelector('#alta input[type=email]');if(email)email.focus();},0);});});})();</script>
</body></html>`;
}

const BRAND_MARK_SVG = `<svg class="brand-mark" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 18A11 11 0 0 1 18 4" stroke="currentColor" stroke-width="2.1" stroke-linecap="square"/><path d="M8.5 18A6.5 6.5 0 0 1 18 8.5" stroke="#0B5FFF" stroke-width="2.1" stroke-linecap="square"/><circle cx="17.5" cy="17.5" r="2.6" fill="#0B5FFF"/></svg>`;

/** Every public HTML page uses the dark editorial theme. The homepage keeps the landing chrome. */
function publicThemeClass(bodyClass?: string): string {
  const parts = (bodyClass ?? '').split(/\s+/).filter(Boolean);
  if (!parts.includes('early-access-landing')) parts.unshift('early-access-landing');
  if (bodyClass !== 'early-access-landing' && !parts.includes('docs-page')) parts.push('docs-page');
  return parts.join(' ');
}

/**
 * Header Charlie (static, single header) — shared across every public page.
 * `path` is the page's own route (used to keep the locale switcher on the
 * same page); `withSwitch` renders the path-preserving `.lang-switch` link.
 */
function nav(locale: LocaleCode, path: string, withSwitch: boolean, search = '', bodyClass = ''): string {
  const minimal = bodyClass.includes('early-access-landing') && !bodyClass.includes('docs-page');
  const docsNav = bodyClass.includes('docs-page');
  const l = locale;
  const target = otherLocale(l);
  const bare = bareHumanPath(path);
  const switchPath = l === 'en' ? href('es', bare) : bare;
  const switchHref = escapeAttr(`${switchPath}${search}`);
  const switcher = withSwitch
    ? `\n<a class="lang-switch" lang="${target}" hreflang="${target}" href="${switchHref}">${languageName(target)}</a>`
    : '';
  const homePath = href(l, '/');
  const normalized = path.split('?')[0] || '/';
  const onHome = normalized === '/' || normalized === '/es' || normalized === homePath;
  const homeCurrent = onHome ? ' aria-current="page"' : '';
  if (docsNav) {
    const home = href(l, '/');
    const pricing = href(l, '/pricing');
    const homeLabel = l === 'es' ? 'Inicio' : 'Home';
    const plans = l === 'es' ? 'Precios' : 'Pricing';
    const access = l === 'es' ? 'Trial gratis 14 días' : 'Start 14-day trial';
    const pricingCurrent = bare === '/pricing' ? ' aria-current="page"' : '';
    const docsCurrent = bare === '/docs' ? ' aria-current="page"' : '';
    return `<a class="skip-link" href="#main-content">${t(l, 'nav.skipToContent')}</a>
<header class="site-header site-header-minimal">
<div class="header-bar">
<a class="site-brand" href="${home}">${BRAND_MARK_SVG}<span>${t(l, 'nav.brand')}</span></a>
<nav class="site-nav ea-header-nav" id="primary-nav" aria-label="${t(l, 'nav.navLabel')}"><a href="${home}">${homeLabel}</a><a href="${pricing}"${pricingCurrent}>${plans}</a><a href="/docs"${docsCurrent}>Docs</a>${switcher}</nav>
<div class="header-actions">
<span class="header-cta"><a class="btn btn-sm" href="${home}#alta">${access}</a></span>
</div>
</div>
</header>`;
  }
  if (minimal) {
    const signals = l === 'es' ? 'Señales' : 'Signals';
    const access = l === 'es' ? 'Trial gratis 14 días' : 'Start 14-day trial';
    return `<a class="skip-link" href="#main-content">${t(l, 'nav.skipToContent')}</a>
<header class="site-header site-header-minimal">
<div class="header-bar">
<a class="site-brand" href="${homePath}">${BRAND_MARK_SVG}<span>${t(l, 'nav.brand')}</span></a>
<nav class="site-nav ea-header-nav" id="primary-nav" aria-label="${t(l, 'nav.navLabel')}"><a href="#demo-stage">Demo</a><a href="#signals">${signals}</a><a href="#mcp">MCP</a></nav>
<div class="header-actions">${switcher}
<span class="header-cta"><a class="btn btn-sm" href="#alta">${access}</a></span>
</div>
</div>
</header>`;
  }
  return `<a class="skip-link" href="#main-content">${t(l, 'nav.skipToContent')}</a>
<header class="site-header">
<div class="header-bar">
<a class="site-brand" href="${homePath}">${BRAND_MARK_SVG}<span>${t(l, 'nav.brand')}</span></a>
<nav class="site-nav" id="primary-nav" aria-label="${t(l, 'nav.navLabel')}"><a href="${homePath}"${homeCurrent}>${t(l, 'nav.home')}</a><a href="${href(l, '/radar')}">${t(l, 'nav.radar')}</a><a href="${href(l, '/use-cases')}">${t(l, 'nav.useCases')}</a><a href="${href(l, '/pricing')}">${t(l, 'nav.pricing')}</a><a href="${href(l, '/data')}">${t(l, 'nav.coverageAndMethodology')}</a><a href="${href(l, '/developers')}">${t(l, 'nav.developers')}</a><a class="nav-alta" href="${href(l, '/#alta')}">${t(l, 'nav.requestDemo')}</a></nav>
<button class="burger" id="burger" type="button" aria-expanded="false" aria-controls="primary-nav" aria-label="${t(l, 'nav.toggleMenu')}">☰</button>
<span class="header-cta"><a class="btn btn-sm" href="${href(l, '/#alta')}">${t(l, 'nav.requestDemo')}</a></span>${switcher}
</div>
</header>`;
}

/** ENDPOINT_PRICES rows (Research is config-owned and rendered separately). */
function endpointRows(locale: LocaleCode): string {
  return Object.entries(ENDPOINT_PRICES)
    .map(
      ([endpoint, price]) =>
        `<tr><td><code>${endpoint}</code></td><td class="num">${
          price === '0.00' ? `<span class="tag">${t(locale, 'pricing.priceTable.freeTag')}</span>` : `$${price}`
        }</td></tr>`,
    )
    .join('\n');
}

/** Price table: POST /v1/research (config-driven price) above the fixed ladder. */
function priceTable(config: AppConfig, locale: LocaleCode): string {
  const researchRow = `<tr><td><code>POST /v1/research</code></td><td class="num">$${config.researchPriceUsd}</td></tr>`;
  return `<table>
<thead><tr><th>${t(locale, 'pricing.priceTable.endpointHeader')}</th><th>${t(locale, 'pricing.priceTable.priceHeader')}</th></tr></thead>
<tbody>
${researchRow}
${endpointRows(locale)}
</tbody>
</table>`;
}

/** Placeholder (never real paid data) demo of POST /v1/research: request → response. */
const RESEARCH_EXAMPLE = `# POST /v1/research — pay per call (from prepaid credits)
{"query": "health sector IT services", "limit": 5}

→ 200 OK
{
  "data": {
    "topic": "health sector IT services",
    "confidence": "high",
    "summary": "Recent EU procurement activity for \\"health sector IT services\\": 3 tender(s) published in the last 90 day(s), 2 renewal signal(s), 1 company opportunity, 2 active buyer(s).",
    "findings": [
      {
        "type": "tender",
        "title": "Servicios de ciberseguridad para hospitales públicos",
        "detail": "Tender 13001: 72000000; estimated value EUR 180000.",
        "source": "ted",
        "source_ref": "130001-2026",
        "timestamp": "2026-06-20",
        "evidence": ["tender: Servicios de ciberseguridad para hospitales públicos"]
      },
      {
        "type": "renewal",
        "title": "Renewal signal: Marco de servicios cloud hospitalario",
        "detail": "framework_expiry; renewal window 2026-09-01 to 2027-09-01; incumbent ACME S.A.; buyer Servicio Andaluz de Salud.",
        "source": "signal",
        "source_ref": "https://ted.europa.eu/udl?uri=TED:NOTICE:222-2026:TEXT:EN:HTML",
        "timestamp": "2026-08-18",
        "evidence": ["confidence: high", "basis: {\\"window_start\\":\\"2026-09-01\\"}"]
      }
    ],
    "windows": {"tenders_days": 90, "renewals_days": 365}
  },
  "meta": {
    "request_id": "7f3c9e21-1234-4a00-8000-000000000000",
    "price_usd": "0.50",
    "paid": true,
    "provenance": [
      {"source": "ted", "source_ref": "130001-2026"},
      {"source": "signal", "source_ref": "https://ted.europa.eu/udl?uri=TED:NOTICE:222-2026:TEXT:EN:HTML"}
    ],
    "generated_at": "2026-08-18T10:00:00.000Z",
    "methodology": "Deterministic high-level EU procurement intelligence over the EU Tenders AI database — NOT a probability estimate."
  }
}`;

const MCP_TOOLS = [
  'search_tenders',
  'get_tender',
  'get_company',
  'get_company_awards',
  'get_company_opportunities',
  'get_buyer_history',
  'get_renewals',
  'get_pricing',
  'research',
  'billing_get_balance',
  'billing_purchase_credits',
];

// Demand-capture CTA: role inbox on the public host (eutendersai.com).
const CONTACT_EMAIL = 'hola@eutendersai.com';

/** Optional booking URL, accepted only when it is an absolute https link. */
function safeCalendarUrl(config: AppConfig): string {
  return /^https:\/\//i.test(config.calendarBookingUrl) ? config.calendarBookingUrl : '';
}

/** Footer Alfa (paper) — shared across every public page. */
function footer(locale: LocaleCode, bodyClass = ''): string {
  if (bodyClass.includes('early-access-landing') || bodyClass.includes('docs-page')) {
    const l = locale;
    const year = String(new Date().getFullYear());
    const privacy = l === 'es' ? 'Privacidad' : 'Privacy';
    const terms = l === 'es' ? 'Términos' : 'Terms';
    return `<footer class="site-footer site-footer-minimal">
<div class="footer-top footer-minimal-row">
  <div>
    <div class="footer-brand">${t(l, 'nav.brand')}</div>
    <p class="footer-desc"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
  </div>
  <nav class="footer-minimal-links" aria-label="Legal">
    <a href="${href(l, '/privacy')}">${privacy}</a>
    <a href="${href(l, '/terms')}">${terms}</a>
    <a href="/docs">MCP Docs</a>
    <button type="button" class="footer-link-btn" data-consent-open>${t(l, 'consent.settings')}</button>
  </nav>
</div>
<div class="footer-bottom">
  <span>${t(l, 'footer.copyright', { year })}</span>
</div>
<p class="footer-disclaimer">${t(l, 'footer.disclaimer')}</p>
</footer>`;
  }
  const l = locale;
  const year = String(new Date().getFullYear());
  return `<footer class="site-footer">
<div class="footer-top">
  <div>
    <div class="footer-brand">${t(l, 'nav.brand')}</div>
    <p class="footer-desc">${t(l, 'footer.desc')}</p>
  </div>
  <div class="footer-col">
    <h3>${t(l, 'footer.product')}</h3>
    <ul>
      <li><a href="${href(l, '/radar')}">${t(l, 'nav.radar')}</a></li>
      <li><a href="${href(l, '/use-cases')}">${t(l, 'footer.useCases')}</a></li>
      <li><a href="${href(l, '/use-cases/tender-intelligence')}">${t(l, 'footer.tenderIntelligence')}</a></li>
      <li><a href="${href(l, '/glossary')}">${t(l, 'glossary.title')}</a></li>
      <li><a href="${href(l, '/guides/prioritize-public-it-renewals')}">${t(l, 'guidePrioritize.metaTitle')}</a></li>
      <li><a href="${href(l, '/pricing')}">${t(l, 'footer.pricing')}</a></li>
      <li><a href="${href(l, '/developers')}">${t(l, 'nav.developers')}</a></li>
      <li><a href="${href(l, '/docs')}">${t(l, 'footer.docs')}</a></li>
      <li><a href="${href(l, '/developers')}">${t(l, 'footer.mcp')}</a></li>
      <li><a href="${href(l, '/data')}">${t(l, 'footer.coverageAndMethodology')}</a></li>
    </ul>
  </div>
  <div class="footer-col">
    <h3>${t(l, 'footer.company')}</h3>
    <ul>
      <li><a href="${href(l, '/about')}">${t(l, 'footer.about')}</a></li>
      <li><a href="${href(l, '/methodology')}">${t(l, 'footer.methodology')}</a></li>
      <li><a href="${href(l, '/security')}">${t(l, 'footer.security')}</a></li>
      <li><a href="${href(l, '/privacy')}">${t(l, 'footer.privacy')}</a></li>
      <li><a href="${href(l, '/terms')}">${t(l, 'footer.terms')}</a></li>
      <li><a href="${href(l, '/status')}">${t(l, 'footer.status')}</a></li>
      <li><button type="button" class="footer-link-btn" data-consent-open>${t(l, 'consent.settings')}</button></li>
    </ul>
  </div>
  <div class="footer-col">
    <h3>${t(l, 'footer.contact')}</h3>
    <ul>
      <li><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></li>
    </ul>
  </div>
</div>
<div class="footer-bottom">
  <span>${t(l, 'footer.copyright', { year })}</span>
  <span>${t(l, 'footer.provenance')}</span>
  <span class="footer-machine"><a href="${href(l, '/llms.txt')}">llms.txt</a> · <a href="${href(l, '/llms-full.txt')}">llms-full.txt</a> · <a href="${href(l, '/openapi.json')}">OpenAPI</a> · <a href="${href(l, '/v1/pricing')}">/v1/pricing</a></span>
</div>
<p class="footer-disclaimer">${t(l, 'footer.disclaimer')}</p>
</footer>`;
}


/** Real TED award used only as a labeled historical anatomy example (not a live signal). */
const HISTORICAL_TED = {
  notice: '618052-2024',
  url: 'https://ted.europa.eu/udl?uri=TED:NOTICE:618052-2024:TEXT:ES:HTML',
} as const;

/**
 * Citation-friendly static empty state for crawlers / noscript. Never paints a
 * fabricated "No consta" data row — that looked like a broken live sample.
 */
function ssrEvidenceSample(locale: LocaleCode, coverage: string): string {
  const l = locale;
  return `<div class="ssr-evidence citation-sample empty-state-rich" data-live="empty">
${renewalEmptyState(l, coverage)}
</div>`;
}

function ssrLoadingSample(locale: LocaleCode): string {
  return `<div class="ssr-evidence citation-sample" data-live="loading"><p class="empty-note">${t(locale, 'home.renewalTable.loading')}</p></div>`;
}

function moneyCell(locale: LocaleCode, value: unknown, currency: unknown, ceiling: boolean): string {
  const amount = contractAmount(value);
  if (amount === null) return t(locale, 'home.renewalTable.notReported');
  const formatted = new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
    style: typeof currency === 'string' && currency ? 'currency' : 'decimal',
    currency: typeof currency === 'string' && currency ? currency : undefined,
    maximumFractionDigits: 0,
  }).format(amount);
  if (!ceiling) return formatted;
  return `${formatted} · ${locale === 'es' ? 'techo' : 'ceiling'}`;
}

function extensionNote(locale: LocaleCode, value: unknown): string {
  const extension = value as { allowed?: boolean; max_extensions?: number | null; latest_end_date?: string | null } | null | undefined;
  if (!extension) return '';
  const label = (key: string) => t(locale, `home.renewalTable.extension${key}`);
  let text = label('Yes');
  if (!extension.allowed) text = label('None');
  else if (extension.latest_end_date) text = `${label('Until')} ${dayLabel(locale, extension.latest_end_date)}`;
  else if (extension.max_extensions) text += ` (${label('Max')} ${extension.max_extensions})`;
  return `<span class="row-meta">${escapeAttr(text)}</span>`;
}

function ssrLiveSample(locale: LocaleCode, rows: Array<Record<string, unknown>>): string {
  const h = (key: string) => t(locale, `home.renewalTable.headers.${key}`);
  const body = rows
    .map((row) => {
      const contract = row.contract as { title?: string | null; value?: number | null; currency?: string | null; value_kind?: string | null; end_date?: string | null; end_date_kind?: string | null; extension?: unknown } | null;
      const buyer = row.buyer as { name?: string | null } | null;
      const holder = row.incumbent as { name?: string | null } | null;
      const title = contract?.title ?? String(row.signal_type ?? '');
      return `<tr>
      <td data-label="${escapeAttr(h('contract'))}"><span class="row-title">${escapeAttr(title || t(locale, 'home.renewalTable.notReported'))}</span></td>
      <td data-label="${escapeAttr(h('buyer'))}">${escapeAttr(buyer?.name ?? t(locale, 'home.renewalTable.notReported'))}</td>
      <td data-label="${escapeAttr(h('holder'))}">${escapeAttr(holder?.name ?? t(locale, 'home.renewalTable.notReported'))}</td>
      <td class="num" data-label="${escapeAttr(h('value'))}">${escapeAttr(moneyCell(locale, contract?.value, contract?.currency, contract?.value_kind === 'ceiling'))}</td>
      <td data-label="${escapeAttr(h('end'))}">${escapeAttr(dayLabel(locale, contract?.end_date))}${contract?.end_date && contract.end_date_kind === 'estimated' ? `<span class="row-meta">${t(locale, 'home.renewalTable.estimated')}</span>` : ''}${extensionNote(locale, contract?.extension)}</td>
      <td data-label="${escapeAttr(h('source'))}">${escapeAttr(String(row.source ?? '').toUpperCase() || t(locale, 'home.renewalTable.notReported'))}</td>
    </tr>`;
    })
    .join('');
  return `<div class="ssr-evidence citation-sample" data-live="live">
<table class="data-table stack">
  <caption class="visually-hidden">${t(locale, 'home.renewalTable.title')}</caption>
  <thead><tr>
    <th scope="col">${h('contract')}</th>
    <th scope="col">${h('buyer')}</th>
    <th scope="col">${h('holder')}</th>
    <th scope="col" class="num">${h('value')}</th>
    <th scope="col">${h('end')}</th>
    <th scope="col">${h('source')}</th>
  </tr></thead>
  <tbody>${body}</tbody>
</table>
</div>`;
}

async function liveOffer(config: AppConfig, locale: LocaleCode, db?: Db): Promise<string> {
  if (!db) return coverageOfferSentence(null, locale);
  try {
    return coverageOfferSentence(await loadSourceMetadata(db, coverageFlags(config)), locale);
  } catch {
    return coverageOfferSentence(null, locale);
  }
}

function moneyLabel(locale: LocaleCode, value: unknown, currency: unknown): string {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return t(locale, 'home.renewalTable.notReported');
  const code = typeof currency === 'string' && currency ? currency : '';
  try {
    return new Intl.NumberFormat(locale === 'es' ? 'es' : 'en', code
      ? { style: 'currency', currency: code, maximumFractionDigits: 0 }
      : { maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${n} ${code}`.trim();
  }
}

function dayLabel(locale: LocaleCode, iso: unknown): string {
  if (!iso) return t(locale, 'home.renewalTable.notReported');
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat(locale === 'es' ? 'es' : 'en', { dateStyle: 'medium' }).format(d);
}

function roiSection(locale: LocaleCode, row: Record<string, unknown> | null): string {
  const l = locale;
  if (!row) {
    return `<section class="band band-surface" id="roi-evidence" aria-labelledby="roi-heading">
  <div class="band-inner">
    <h2 id="roi-heading">${t(l, 'roi.title')}</h2>
    <p class="empty-note">${t(l, 'roi.empty')}</p>
  </div>
</section>`;
  }
  const contract = (row.contract ?? {}) as Record<string, unknown>;
  const buyer = (row.buyer ?? {}) as Record<string, unknown>;
  const value = contract.value;
  const country = buyer.country ? String(buyer.country) : t(l, 'home.renewalTable.notReported');
  return `<section class="band band-surface" id="roi-evidence" aria-labelledby="roi-heading">
  <div class="band-inner">
    <h2 id="roi-heading">${t(l, 'roi.title')}</h2>
    <p class="band-lead">${t(l, 'roi.lead')}</p>
    <dl class="roi-grid">
      <div><dt>${t(l, 'roi.value')}</dt><dd>${escapeAttr(moneyLabel(l, value, contract.currency))}</dd></div>
      <div><dt>${t(l, 'roi.country')}</dt><dd>${escapeAttr(country)}</dd></div>
      <div><dt>${t(l, 'roi.window')}</dt><dd>${escapeAttr(dayLabel(l, contract.end_date))}${contract.end_date && contract.end_date_kind === 'estimated' ? ` (${t(l, 'home.renewalTable.estimated').toLowerCase()})` : ''}</dd></div>
      <div><dt>${t(l, 'roi.price')}</dt><dd>${t(l, 'roi.priceValue')}</dd></div>
    </dl>
  </div>
</section>`;
}

function acquisitionSection(locale: LocaleCode): string {
  const l = locale;
  return `<section class="band band-canvas" id="acquisition-cases" aria-labelledby="acquisition-heading">
  <div class="band-inner">
    <h2 id="acquisition-heading">${t(l, 'acquisition.title')}</h2>
    <ul class="acquisition-list">
      <li><h3>${t(l, 'acquisition.expireTitle')}</h3><p>${t(l, 'acquisition.expireBody')}</p></li>
      <li><h3>${t(l, 'acquisition.competitorsTitle')}</h3><p>${t(l, 'acquisition.competitorsBody')}</p></li>
      <li><h3>${t(l, 'acquisition.bidsTitle')}</h3><p>${t(l, 'acquisition.bidsBody')}</p></li>
    </ul>
  </div>
</section>`;
}

async function roiRow(db?: Db): Promise<Record<string, unknown> | null> {
  if (!db) return null;
  try {
    const data = await radarPreviewData(db, { cpv: '72', window_months: 12 });
    const rows = (data.renewals as { rows: Array<Record<string, unknown>> }).rows;
    return rows.find((row) => {
      const contract = row.contract as { value?: unknown } | null;
      const n = Number(contract?.value);
      return Number.isFinite(n) && n > 0;
    }) ?? null;
  } catch {
    return null;
  }
}

async function homeSampleHtml(locale: LocaleCode, coverage: string, db?: Db): Promise<string> {
  if (!db) return ssrLoadingSample(locale);
  try {
    const data = await radarPreviewData(db, { cpv: '72', window_months: 12 });
    const rows = (data.renewals as { rows: Array<Record<string, unknown>> }).rows;
    if (rows.length === 0) return ssrEvidenceSample(locale, coverage);
    return ssrLiveSample(locale, rows);
  } catch {
    return ssrLoadingSample(locale);
  }
}

function renewalEmptyState(locale: LocaleCode, coverage: string): string {
  const l = locale;
  const h = (key: string) => t(l, `home.renewalTable.headers.${key}`);
  return `<p class="empty-note">${t(l, 'home.renewalTable.empty')}</p>
<p class="ingestion-meta" data-live="empty"><span class="live-dot live-dot--neutral" aria-hidden="true"></span>${t(l, 'home.renewalTable.lastIngestionUnknown')}</p>
<p class="coverage-line">${t(l, 'home.renewalTable.coverageLine', { coverage })}</p>
<figure class="historical-example">
  <figcaption>${t(l, 'home.renewalTable.historicalLabel')}</figcaption>
  <table class="data-table stack historical-row">
    <caption class="visually-hidden">${t(l, 'home.renewalTable.historicalTitle')}</caption>
    <thead><tr>
      <th scope="col">${h('contract')}</th>
      <th scope="col">${h('buyer')}</th>
      <th scope="col">${h('holder')}</th>
      <th scope="col" class="num">${h('value')}</th>
      <th scope="col">${h('window')}</th>
      <th scope="col">${h('source')}</th>
    </tr></thead>
    <tbody><tr>
      <td data-label="${escapeAttr(h('contract'))}"><span class="row-title">${t(l, 'home.renewalTable.historicalTitle')}</span><span class="row-meta">CPV 72000000</span></td>
      <td data-label="${escapeAttr(h('buyer'))}">${t(l, 'home.renewalTable.historicalBuyer')}</td>
      <td data-label="${escapeAttr(h('holder'))}">${t(l, 'home.renewalTable.historicalHolder')}</td>
      <td class="num" data-label="${escapeAttr(h('value'))}">${t(l, 'home.renewalTable.historicalValue')}</td>
      <td data-label="${escapeAttr(h('window'))}">${t(l, 'home.renewalTable.historicalWindow')}</td>
      <td data-label="${escapeAttr(h('source'))}"><span class="source-badge">TED</span> <a href="${HISTORICAL_TED.url}" rel="noreferrer">TED:NOTICE:${HISTORICAL_TED.notice}</a></td>
    </tr></tbody>
  </table>
  <p class="historical-note">${t(l, 'home.renewalTable.historicalNote')}</p>
</figure>
<p class="empty-cta"><a class="btn" href="${href(l, '/#alta')}">${t(l, 'home.renewalTable.emptyCta')}</a></p>`;
}

// Homepage sample script is byte-identical on both locales (labels live in data-*).
function renewalShell(locale: LocaleCode, id: string, coverage: string, sampleHtml?: string): string {
  const l = locale;
  const d = (key: string) => escapeAttr(t(l, key));
  return `<div id="${id}" class="table-slot" data-state="loading" aria-live="polite" aria-busy="true"
    data-loading="${d('home.renewalTable.loading')}"
    data-empty="${d('home.renewalTable.empty')}"
    data-empty-html="${escapeAttr(renewalEmptyState(l, coverage))}"
    data-error="${d('home.renewalTable.error')}"
    data-retry="${d('home.renewalTable.retry')}"
    data-not-reported="${d('home.renewalTable.notReported')}"
    data-count-mid="${d('home.renewalTable.countMid')}"
    data-caption="${d('home.renewalTable.title')}"
    data-h-contract="${d('home.renewalTable.headers.contract')}"
    data-h-buyer="${d('home.renewalTable.headers.buyer')}"
    data-h-holder="${d('home.renewalTable.headers.holder')}"
    data-h-value="${d('home.renewalTable.headers.value')}"
    data-h-end="${d('home.renewalTable.headers.end')}"
    data-estimated="${d('home.renewalTable.estimated')}"
    data-ext-until="${d('home.renewalTable.extensionUntil')}"
    data-ext-yes="${d('home.renewalTable.extensionYes')}"
    data-ext-max="${d('home.renewalTable.extensionMax')}"
    data-ext-none="${d('home.renewalTable.extensionNone')}"
    data-awards="${d('home.renewalTable.awards')}"
    data-more="${d('home.renewalTable.more')}"
    data-h-confidence="${d('home.renewalTable.headers.confidence')}"
    data-h-source="${d('home.renewalTable.headers.source')}"
    data-h-calculation="${d('home.renewalTable.headers.calculation')}"
    data-sig-duration="${d('home.renewalTable.signals.duration')}"
    data-sig-framework="${d('home.renewalTable.signals.framework')}"
    data-sig-recurrence="${d('home.renewalTable.signals.recurrence')}"
    data-conf-low="${d('home.renewalTable.confidence.low')}"
    data-conf-medium="${d('home.renewalTable.confidence.medium')}"
    data-conf-high="${d('home.renewalTable.confidence.high')}"
  >${sampleHtml ?? ssrLoadingSample(l)}<p hidden>${t(l, 'home.renewalTable.loading')}</p></div>`;
}

type PlanKey = 'free' | 'radar' | 'pro' | 'team';

function billingIntervalFor(plan: string, requested: CreemInterval): CreemInterval {
  if (plan === 'radar' || plan === 'pro') return requested;
  return 'monthly';
}

function planIsCheckout(config: AppConfig, plan: string, interval: CreemInterval): boolean {
  if (!config.creem.enabled) return false;
  if (plan !== 'radar' && plan !== 'pro' && plan !== 'team') return false;
  return planProductId(config.creem, plan, interval).length > 0;
}

function choiceText(locale: LocaleCode, plan: PlanKey, interval: CreemInterval, paying: boolean): string {
  if (!paying || plan === 'free') return t(locale, CHOSEN_PLAN_KEY[plan]);
  if (plan === 'radar') return t(locale, interval === 'annual' ? 'plans.payRadarAnnual' : 'plans.payRadarMonthly');
  if (plan === 'pro') return t(locale, interval === 'annual' ? 'plans.payProAnnual' : 'plans.payProMonthly');
  return t(locale, 'plans.payTeamMonthly');
}

function intervalChooser(
  locale: LocaleCode,
  plan: 'radar' | 'pro',
  current: { plan: string; interval: CreemInterval } | null,
): string {
  // Kept for /pricing detail cards that still deep-link a specific plan interval.
  const label = `${t(locale, 'plans.intervalLabel')} ${t(locale, `plans.${plan}.name`)}`;
  const copy = {
    radar: { monthly: 'plans.monthlyRadar', annual: 'plans.annualRadar' },
    pro: { monthly: 'plans.monthlyPro', annual: 'plans.annualPro' },
  } as const;
  const links = (['monthly', 'annual'] as const)
    .map((interval) => {
      const hrefValue = `${href(locale, '/pricing')}?plan=${plan}&interval=${interval}#alta`;
      const currentAttr = current && current.plan === plan && current.interval === interval ? ' aria-current="true"' : '';
      return `<a href="${escapeAttr(hrefValue)}"${currentAttr}>${t(locale, copy[plan][interval])}</a>`;
    })
    .join('');
  return `<div class="plan-intervals" role="group" aria-label="${escapeAttr(label)}">${links}</div>`;
}

function billingSwitch(locale: LocaleCode, current: CreemInterval = 'monthly'): string {
  const l = locale;
  const monthlyCurrent = current === 'monthly' ? ' aria-pressed="true"' : ' aria-pressed="false"';
  const annualCurrent = current === 'annual' ? ' aria-pressed="true"' : ' aria-pressed="false"';
  return `<div class="billing-interval-switch" role="group" aria-label="${escapeAttr(t(l, 'plans.intervalLabel'))}" data-interval="${current}">
<button type="button" class="billing-opt" data-interval="monthly"${monthlyCurrent}>${t(l, 'plans.billingMonthly')}</button>
<button type="button" class="billing-opt" data-interval="annual"${annualCurrent}>${t(l, 'plans.billingAnnual')} <span class="save-badge">${t(l, 'plans.saveBadge')}</span></button>
</div>`;
}

function publicPlanAmounts(locale: LocaleCode, key: 'free' | 'radar' | 'pro' | 'team'): {
  monthly: string;
  annual: string;
} {
  if (key === 'free') return { monthly: formatPublicEur(PUBLIC_PLAN_EUR.free, locale), annual: '' };
  if (key === 'radar') {
    return {
      monthly: formatPublicEur(PUBLIC_PLAN_EUR.radarMonthly, locale),
      annual: formatPublicEur(PUBLIC_PLAN_EUR.radarAnnual, locale),
    };
  }
  if (key === 'pro') {
    return {
      monthly: formatPublicEur(PUBLIC_PLAN_EUR.proMonthly, locale),
      annual: formatPublicEur(PUBLIC_PLAN_EUR.proAnnual, locale),
    };
  }
  return { monthly: formatPublicEur(PUBLIC_PLAN_EUR.teamMonthly, locale), annual: '' };
}

function planGrid(
  locale: LocaleCode,
  current: { plan: string; interval: CreemInterval } | null = null,
  opts: { landing?: boolean } = {},
): string {
  const l = locale;
  const keys = ['free', 'radar', 'pro', 'team'] as const;
  const interval = current?.interval ?? 'monthly';
  const switcher = opts.landing ? `${billingSwitch(l, interval)}\n` : '';
  const periodAnnual = t(l, 'plans.periodAnnual');
  return `${switcher}<div class="pricing-grid" id="planes" data-billing="${interval}">
${keys
  .map((key) => {
    const featured = key === 'radar' ? ' featured' : '';
    const planInterval = billingIntervalFor(key, current?.plan === key ? current.interval : interval);
    const target =
      key === 'free'
        ? href(l, '/#alta')
        : escapeAttr(`${href(l, '/pricing')}?plan=${key}&interval=${planInterval}#alta`);
    const chooser = !opts.landing && (key === 'radar' || key === 'pro') ? intervalChooser(l, key, current) : '';
    const vat = opts.landing || key === 'free' ? '' : `<span class="u">${t(l, 'plans.vatSuffix')}</span>`;
    const amounts = publicPlanAmounts(l, key);
    const showAnnual = opts.landing && planInterval === 'annual' && amounts.annual;
    const price = opts.landing
      ? showAnnual
        ? amounts.annual
        : amounts.monthly
      : t(l, `plans.${key}.price`);
    const periodMonthly = t(l, `plans.${key}.period`);
    const period = showAnnual ? periodAnnual : periodMonthly;
    const priceAttrs = opts.landing
      ? ` data-price-monthly="${escapeAttr(amounts.monthly)}" data-price-annual="${escapeAttr(amounts.annual)}" data-period-monthly="${escapeAttr(periodMonthly)}" data-period-annual="${escapeAttr(amounts.annual ? periodAnnual : '')}"`
      : '';
    return `<article class="price-card${featured}" data-plan="${key}"${priceAttrs}>
<h3 class="plan">${t(l, `plans.${key}.name`)}</h3>
<div class="amount"><span class="n">${price}</span>${vat}<span class="u" data-period>${period}</span></div>
<p class="desc">${t(l, `plans.${key}.desc`)}</p>
${chooser}
<a class="btn${key === 'free' || key === 'radar' ? '' : ' btn-secondary'}" href="${target}" data-plan-cta="${key}">${t(l, `plans.${key}.cta`)}</a>
</article>`;
  })
  .join('\n')}
</div>
<p class="pricing-note">${t(l, opts.landing ? 'plans.vatLanding' : 'plans.vat')}</p>`;
}

function signupForm(
  locale: LocaleCode,
  coverage: string,
  opts: {
    id: string;
    messageId: string;
    source: 'homepage' | 'pricing' | 'radar';
    plan?: string;
    interval?: CreemInterval;
    checkout?: boolean;
    calendarUrl?: string;
  },
): string {
  const l = locale;
  const prefix = opts.id;
  const extra = opts.source === 'homepage' ? '' : ` data-signup-source="${opts.source}"`;
  const messageAttr = opts.source === 'homepage' ? '' : ' data-signup-message="1"';
  const checkoutAttr = opts.checkout ? ' data-checkout="1"' : '';
  const isPlanInterest = Boolean(opts.plan && opts.plan !== 'free' && !opts.checkout);
  const buttonKey = opts.checkout ? 'plans.payCta' : opts.plan ? 'plans.interestCta' : 'home.ctaDemo.submit';
  const regionOption = (opt: (typeof SIGNUP_REGION_OPTIONS)[number]) =>
    `<option value="${escapeAttr(opt.code)}">${escapeAttr(l === 'en' ? opt.en : opt.es)}</option>`;
  const spainOptions = SIGNUP_REGION_OPTIONS.filter((opt) => opt.group === 'spain').map(regionOption).join('');
  const euOptions = SIGNUP_REGION_OPTIONS.filter((opt) => opt.group === 'eu').map(regionOption).join('');
  const regionOptions = [
    `<option value="">${t(l, 'home.signupExtra.regionAny')}</option>`,
    `<optgroup label="${escapeAttr(t(l, 'home.signupExtra.regionGroupSpain'))}">${spainOptions}</optgroup>`,
    `<optgroup label="${escapeAttr(t(l, 'home.signupExtra.regionGroupEu'))}">${euOptions}</optgroup>`,
  ].join('');
  const successTemplate = isPlanInterest
    ? t(l, 'plans.interestSuccess', { plan: t(l, `plans.${opts.plan}.name`), email: '{email}' })
    : t(l, 'home.ctaDemo.successDetail', { email: '{email}', cpv: '{cpv}', date: '{date}' });
  const successOutsideTemplate = isPlanInterest
    ? ''
    : t(l, 'home.signupExtra.successOutside', {
        email: '{email}',
        cpv: '{cpv}',
        date: '{date}',
        region: '{region}',
      });
  return `<form id="${opts.id}" class="cta-form signup-form" method="post" action="/v1/demo/request"${extra}${checkoutAttr}
 data-pending="${escapeAttr(t(l, 'home.signupExtra.pending'))}"
 data-success="${escapeAttr(successTemplate)}"
 data-success-outside="${escapeAttr(successOutsideTemplate)}"
 data-success-fallback="${escapeAttr(t(l, 'home.ctaDemo.success'))}"
 data-error="${escapeAttr(t(l, 'home.signupExtra.error'))}"
 data-email-error="${escapeAttr(t(l, 'home.signupExtra.emailError'))}"
 data-region-error="${escapeAttr(t(l, 'home.signupExtra.regionError'))}"
 data-network-error="${escapeAttr(t(l, 'home.signupExtra.networkError'))}"
 data-rate-limit-error="${escapeAttr(t(l, 'home.signupExtra.rateLimitError'))}"${opts.calendarUrl ? ` data-calendar-url="${escapeAttr(opts.calendarUrl)}" data-calendar-offer="${escapeAttr(t(l, 'calendar.offer'))}" data-calendar-cta="${escapeAttr(t(l, 'calendar.cta'))}"` : ''}>
<div class="form-field">
<label for="${prefix}-email">${t(l, 'home.ctaDemo.emailLabel')}</label>
<input id="${prefix}-email" name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" required placeholder="${escapeAttr(t(l, 'home.ctaDemo.emailPlaceholder'))}" aria-describedby="${prefix}-email-error" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+">
<p id="${prefix}-email-error" class="field-error" hidden></p>
</div>
<div class="form-row-split">
<div class="form-field">
<label for="${prefix}-cpv">${t(l, 'home.signupExtra.cpvLabel')}</label>
<select id="${prefix}-cpv" name="cpv">
<option value="">${t(l, 'home.signupExtra.cpvBoth')}</option>
<option value="72" selected>${t(l, 'home.signupExtra.cpvIt')}</option>
<option value="48">${t(l, 'home.signupExtra.cpvSoftware')}</option>
</select>
</div>
<div class="form-field">
<label for="${prefix}-region">${t(l, 'home.signupExtra.regionLabel')}</label>
<select id="${prefix}-region" name="region" aria-describedby="${prefix}-region-error">
${regionOptions}
</select>
<p id="${prefix}-region-error" class="field-error" hidden></p>
</div>
</div>
<p class="field-hint">${t(l, 'home.signupExtra.regionNote', { coverage })}</p>
${opts.plan ? `<input type="hidden" name="plan" value="${escapeAttr(opts.plan)}">` : '<input type="hidden" name="plan" value="">'}
<input type="hidden" name="locale" value="${l}">
<input type="hidden" name="interval" value="${opts.interval ?? 'monthly'}">
<button class="btn btn-lg" type="submit">${t(l, buttonKey)}</button>
<p id="${opts.messageId}" class="cta-message" role="status" aria-live="polite"${messageAttr}></p>
</form>`;
}

function heroHorizonSvg(locale: LocaleCode): string {
  const l = locale;
  const aria = escapeAttr(t(l, 'home.heroVisual.aria'));
  const axisStart = escapeXml(t(l, 'home.heroVisual.axisStart'));
  const axisMid = escapeXml(t(l, 'home.heroVisual.axisMid'));
  const axisWindow = escapeXml(t(l, 'home.heroVisual.axisWindow'));
  const axisTender = escapeXml(t(l, 'home.heroVisual.axisTender'));
  const windowLabel = escapeXml(t(l, 'home.heroVisual.windowLabel'));
  const frameworkLabel = escapeXml(t(l, 'home.heroVisual.frameworkLabel'));
  return `<figure class="hero-visual">
<svg viewBox="0 0 680 430" role="img" aria-label="${aria}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="horizonBeam" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0B5FFF" stop-opacity="0"/>
      <stop offset="72%" stop-color="#0B5FFF" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0B5FFF" stop-opacity="0.42"/>
    </linearGradient>
    <linearGradient id="arcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0B5FFF" stop-opacity="0.18"/>
      <stop offset="55%" stop-color="#0B5FFF" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#047857" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="windowWash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0B5FFF" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0B5FFF" stop-opacity="0.01"/>
    </linearGradient>
  </defs>

  <!-- Subtle architectural meridian arcs integrated into full-bleed canvas (below annotation sky) -->
  <path d="M 88 344 A 228 228 0 0 1 544 344" stroke="#C7D6EA" stroke-opacity="0.7" stroke-width="1" stroke-dasharray="3 6"/>
  <path d="M 150 344 A 166 166 0 0 1 482 344" stroke="#C7D6EA" stroke-opacity="0.75" stroke-width="1"/>
  <path d="M 212 344 A 104 104 0 0 1 420 344" stroke="#D7E2F0" stroke-opacity="0.8" stroke-width="1"/>

  <!-- Focus window architectural zone (below annotation header, zero line/text collision) -->
  <rect x="348" y="130" width="184" height="214" fill="url(#windowWash)"/>
  <line x1="348" y1="130" x2="348" y2="344" stroke="#0B5FFF" stroke-width="1.25" stroke-dasharray="4 4"/>
  <line x1="532" y1="130" x2="532" y2="344" stroke="#047857" stroke-width="1.5"/>

  <!-- Animated scan sweep across the renewal horizon -->
  <g class="horizon-sweep">
    <rect x="52" y="130" width="112" height="214" fill="url(#horizonBeam)"/>
    <line x1="164" y1="130" x2="164" y2="344" stroke="#0B5FFF" stroke-width="1.75"/>
  </g>

  <!-- Contract trajectory curves converging on re-tender publication -->
  <path d="M 48 298 C 166 290, 232 184, 378 172 C 440 166, 492 182, 532 198" stroke="url(#arcGrad)" stroke-width="2.4"/>
  <path d="M 68 326 C 186 318, 266 254, 424 244 C 474 240, 504 252, 532 262" stroke="#0B5FFF" stroke-opacity="0.6" stroke-width="1.7"/>
  <path d="M 110 340 C 224 336, 298 308, 456 300 C 492 298, 514 302, 532 308" stroke="#047857" stroke-opacity="0.68" stroke-width="1.5"/>

  <!-- Signal nodes along the focus window -->
  <g class="signal-node signal-node-1">
    <circle cx="378" cy="172" r="14" fill="#0B5FFF" fill-opacity="0.14"/>
    <circle cx="378" cy="172" r="5" fill="#0B5FFF"/>
  </g>
  <g class="signal-node signal-node-2">
    <circle cx="424" cy="244" r="11" fill="#0B5FFF" fill-opacity="0.12"/>
    <circle cx="424" cy="244" r="4.4" fill="#0B5FFF"/>
  </g>
  <g class="signal-node signal-node-3">
    <circle cx="532" cy="198" r="11" fill="#047857" fill-opacity="0.16"/>
    <circle cx="532" cy="198" r="4.6" fill="#047857"/>
  </g>

  <!-- Crisp vector coordinate annotations in completely clear sky (zero arc/line/curve collision) -->
  <line x1="378" y1="172" x2="378" y2="108" stroke="#0B5FFF" stroke-opacity="0.45" stroke-width="1"/>
  <text class="hero-svg-label" x="386" y="84" fill="#0B1324" font-family="'Azeret Mono', ui-monospace, monospace" font-size="13.5" font-weight="600">CPV 72 · TED</text>
  <text class="hero-svg-label" x="386" y="102" fill="#475569" font-family="'Azeret Mono', ui-monospace, monospace" font-size="12">${frameworkLabel}</text>

  <polyline points="424,244 550,244 570,196" stroke="#0B5FFF" stroke-opacity="0.42" stroke-width="1" stroke-dasharray="3 3" fill="none"/>
  <text class="hero-svg-label" x="576" y="188" fill="#0B1324" font-family="'Azeret Mono', ui-monospace, monospace" font-size="13" font-weight="600">CPV 48 · TED</text>
  <text class="hero-svg-label" x="576" y="205" fill="#475569" font-family="'Azeret Mono', ui-monospace, monospace" font-size="12">${l === 'es' ? 'Índice UE' : 'EU index'}</text>

  <text class="hero-svg-label" x="48" y="38" fill="#475569" font-family="'Azeret Mono', ui-monospace, monospace" font-size="12.5" font-weight="600" letter-spacing="0.04em">${windowLabel}</text>

  <!-- Horizontal baseline horizon axis -->
  <line x1="36" y1="344" x2="648" y2="344" stroke="#0B1324" stroke-width="1.5"/>
  <line x1="48" y1="338" x2="48" y2="352" stroke="#0B1324" stroke-width="1.5"/>
  <line x1="204" y1="338" x2="204" y2="352" stroke="#0B1324" stroke-width="1.5"/>
  <line x1="348" y1="338" x2="348" y2="354" stroke="#0B5FFF" stroke-width="2"/>
  <line x1="532" y1="338" x2="532" y2="354" stroke="#047857" stroke-width="2"/>

  <text class="hero-svg-axis" x="48" y="378" fill="#475569" font-family="'Azeret Mono', ui-monospace, monospace" font-size="12.5">${axisStart}</text>
  <text class="hero-svg-axis" x="204" y="378" fill="#475569" font-family="'Azeret Mono', ui-monospace, monospace" font-size="12.5">${axisMid}</text>
  <text class="hero-svg-axis" x="348" y="378" fill="#0B5FFF" font-family="'Azeret Mono', ui-monospace, monospace" font-size="13" font-weight="600">${axisWindow}</text>
  <text class="hero-svg-axis" x="532" y="378" fill="#047857" font-family="'Azeret Mono', ui-monospace, monospace" font-size="13" font-weight="600">${axisTender}</text>
</svg>
<ul class="hero-visual-legend" aria-hidden="true">
  <li><strong>CPV 72 · TED</strong> — ${escapeXml(t(l, 'home.heroVisual.frameworkLabel'))}</li>
  <li><strong>CPV 48 · TED</strong> — ${l === 'es' ? 'Índice UE' : 'EU index'}</li>
  <li>${escapeXml(t(l, 'home.heroVisual.axisWindow'))} → ${escapeXml(t(l, 'home.heroVisual.axisTender'))}</li>
</ul>
</figure>`;
}

type CheckoutReturn = 'plan' | 'credits' | null;

/** What a buyer sees on return from Creem. The webhook, not this page, confirms the payment. */
function checkoutReturnNotice(l: LocaleCode, kind: CheckoutReturn): string {
  if (!kind) return '';
  const link = kind === 'plan' ? href(l, '/radar') : '/docs';
  return `<section class="checkout-return" id="checkout-return" role="status">
  <h2>${t(l, `home.checkoutReturn.${kind}Title`)}</h2>
  <p>${t(l, `home.checkoutReturn.${kind}Body`)}</p>
  <p>${t(l, 'home.checkoutReturn.help', { email: CONTACT_EMAIL })}</p>
  <a class="btn btn-secondary" href="${link}">${t(l, `home.checkoutReturn.${kind}Cta`)}</a>
</section>
`;
}

function homePage(config: AppConfig, locale: LocaleCode, demoStatus = false, sampleHtml?: string, coverage = coverageOfferSentence(null, locale), roiHtml = roiSection(locale, null), checkoutReturn: CheckoutReturn = null): string {
  const l = locale;
  const path = href(l, '/');
  const vars = { email: CONTACT_EMAIL, year: String(new Date().getFullYear()) };
  const faqItems = [
    {
      question: t(l, 'home.faq.items.whatRelicitaDoes.question'),
      answer: t(l, 'home.faq.items.whatRelicitaDoes.answer'),
    },
    {
      question: t(l, 'home.faq.items.renewalSignal.question'),
      answer: t(l, 'home.faq.items.renewalSignal.answer'),
    },
    {
      question: t(l, 'home.faq.items.tedVsPlacsp.question'),
      answer: t(l, 'home.faq.items.tedVsPlacsp.answer', { coverage }),
    },
    {
      question: t(l, 'home.faq.items.confidenceHonesty.question'),
      answer: t(l, 'home.faq.items.confidenceHonesty.answer'),
    },
    {
      question: t(l, 'home.faq.items.demoRetention.question'),
      answer: t(l, 'home.faq.items.demoRetention.answer'),
    },
  ];
  const workflowSteps = [0, 1, 2]
    .map(
      (i) => `<li class="workflow-step">
  <span class="step-num">${t(l, `home.workflow.steps.${i}.num`)}</span>
  <h3>${t(l, `home.workflow.steps.${i}.title`)}</h3>
  <p>${t(l, `home.workflow.steps.${i}.body`)}</p>
</li>`,
    )
    .join('\n');
  const howTo = howToLd(
    t(l, 'home.workflow.title'),
    t(l, 'home.workflow.intro', { coverage }),
    [0, 1, 2].map((i) => ({
      name: t(l, `home.workflow.steps.${i}.title`),
      text: t(l, `home.workflow.steps.${i}.body`),
    })),
  );

  const placspEnabled = config.placsp.enabled;
  const placspLabel = placspEnabled
    ? t(l, 'home.trustStrip.es.labelActive')
    : t(l, 'home.trustStrip.es.labelSoon');

  return page(
    l,
    t(l, 'home.title'),
    `
${checkoutReturnNotice(l, checkoutReturn)}<section class="landing-hero" aria-labelledby="hero-heading">
  <div class="landing-hero-inner">
    <div class="hero-copy">
      <h1 id="hero-heading">${t(l, 'home.heroTitle')}</h1>
      <p class="hero-subtitle">${t(l, 'home.heroSubtitle', { coverage })}</p>
      <div class="hero-ctas">
        <a class="btn btn-lg btn-primary-arrow" href="${href(l, '/#alta')}"><span>${t(l, 'home.heroCtas.demo')}</span><span class="arrow" aria-hidden="true">→</span></a>
        <a class="btn btn-secondary btn-lg" href="${href(l, '/radar')}">${t(l, 'home.heroCtas.sample')}</a>
      </div>
      <p class="hero-caption">${t(l, 'home.heroCaption')}</p>
    </div>
    ${heroHorizonSvg(l)}
  </div>
</section>
<p class="sticky-alta-cta"><a class="btn" href="${href(l, '/#alta')}">${t(l, 'home.stickyAlta')}</a></p>

${roiHtml}
${acquisitionSection(l)}

<section class="band band-surface" id="renovaciones">
  <div class="band-inner">
    <div class="band-head">
      <h2>${t(l, 'home.renewalTable.title')}</h2>
      <p class="band-lead">${t(l, 'home.renewalTable.intro')}</p>
      <details class="methodology-details">
        <summary>${t(l, 'home.renewalTable.methodologySummary')}</summary>
        <p>${t(l, 'home.renewalTable.methodologyDetails')}</p>
      </details>
    </div>
    ${renewalShell(l, 'renewal-table', coverage, sampleHtml)}
    <p class="pricing-note">${t(l, 'home.renewalTable.sampleNote')} <a href="${href(l, '/radar')}">${t(l, 'home.renewalTable.openRadar')}</a></p>
  </div>
</section>

<section class="band band-canvas band-workflow reveal">
  <div class="band-inner">
    <div class="band-head">
      <h2>${t(l, 'home.workflow.title')}</h2>
      <p class="band-lead">${t(l, 'home.workflow.intro', { coverage })}</p>
    </div>
    <ol class="workflow-steps">
${workflowSteps}
    </ol>
  </div>
</section>

<section class="band band-obsidian band-evidence reveal">
  <div class="band-inner">
    <div class="evidence-copy">
      <h2>${t(l, 'home.evidencePromise.title')}</h2>
      <p>${t(l, 'home.evidencePromise.body')}</p>
    </div>
    <article id="demo-sample" class="evidence-body evidence-rail visually-hidden" hidden data-state="idle" aria-live="polite" aria-busy="false"
 data-buyer="${escapeAttr(t(l, 'home.renewalTable.headers.buyer'))}"
 data-value="${escapeAttr(t(l, 'home.renewalTable.headers.value'))}"
 data-published="${escapeAttr(t(l, 'radarPage.oppHeaders.published'))}"
 data-renewal="${escapeAttr(t(l, 'home.renewalTable.headers.calculation'))}"
 data-upstream="${escapeAttr(t(l, 'home.evidenceCard.upstream'))}"
 data-loading="${escapeAttr(t(l, 'home.evidenceCard.loading'))}"
 data-empty="${escapeAttr(t(l, 'home.evidenceCard.empty'))}"
 data-error="${escapeAttr(t(l, 'home.evidenceCard.error'))}"
 data-retry="${escapeAttr(t(l, 'home.evidenceCard.retry'))}"
 data-not-reported="${escapeAttr(t(l, 'home.evidenceCard.notReported'))}"
 data-source-stamp="${escapeAttr(t(l, 'home.evidenceCard.sourceStamp'))}"
 data-live="empty"
></article>
  </div>
</section>

<section class="band band-surface band-sources reveal">
  <div class="band-inner">
    <div class="band-head">
      <h2>${t(l, 'home.builtOn')}</h2>
    </div>
    <div class="source-ledger">
      <a class="ledger-item" href="${href(l, '/data/eu')}"><span class="ledger-kicker">${t(l, 'home.trustStrip.eu.kicker')}</span><span class="ledger-label">${t(l, 'home.trustStrip.eu.label')}</span><span class="ledger-arrow" aria-hidden="true">→</span></a>
      <a class="ledger-item" href="${href(l, '/data/spain')}"><span class="ledger-kicker">${t(l, 'home.trustStrip.es.kicker')}</span><span class="ledger-label">${t(l, 'home.trustStrip.es.label')} — ${placspLabel}</span><span class="ledger-arrow" aria-hidden="true">→</span></a>
      <a class="ledger-item" href="${href(l, '/data')}"><span class="ledger-kicker">${t(l, 'home.trustStrip.dates.kicker')}</span><span class="ledger-label">${t(l, 'home.trustStrip.dates.label')}</span><span class="ledger-arrow" aria-hidden="true">→</span></a>
      <a class="ledger-item" href="${href(l, '/status')}"><span class="ledger-kicker">${t(l, 'home.trustStrip.status.kicker')}</span><span class="ledger-label">${t(l, 'home.trustStrip.status.label')}</span><span class="ledger-arrow" aria-hidden="true">→</span></a>
    </div>
    <div class="coverage-inline">
      <h3>${t(l, 'home.coverage.title')}</h3>
      <p class="muted">${t(l, 'home.coverage.body', { coverage })}</p>
      <p class="muted coverage-links">${t(l, 'home.coverage.dataLinks')}</p>
    </div>
  </div>
</section>

<section class="band band-surface band-plans reveal">
  <div class="band-inner">
    <div class="band-head">
      <h2>${t(l, 'home.plansIntro.title')}</h2>
      <p class="band-lead">${t(l, 'home.plansIntro.body')}</p>
    </div>
    ${planGrid(l, null, { landing: true })}
    <p class="plans-foot"><a href="${href(l, '/pricing')}">${t(l, 'nav.pricing')}</a> · <a href="${href(l, '/developers')}">${t(l, 'nav.developers')}</a></p>
    <p class="api-inline"><a href="${href(l, '/developers')}">${t(l, 'home.apiInline')}</a> · <a href="/docs">${t(l, 'home.apiGateway.secondaryCta')}</a> · <code>POST /mcp</code></p>
  </div>
</section>

<section class="band band-obsidian cta-section band-cta reveal" id="alta">
  <div class="band-inner split-cta">
    <div class="cta-copy">
      <h2>${t(l, 'home.ctaDemo.title')}</h2>
      <p>${t(l, 'home.ctaDemo.body')}</p>
      <p class="privacy-line muted">${t(l, 'home.ctaDemo.privacyLine')}</p>
      <p id="demo-server-status" class="cta-message" role="status">${demoStatus ? t(l, 'home.ctaDemo.success') : ''}</p>
      <noscript><p>${t(l, 'home.ctaDemo.noscript', vars)}</p></noscript>
    </div>
    <div class="cta-form-shell">
      ${signupForm(l, coverage, { id: 'demo-request', messageId: 'demo-message', source: 'homepage', calendarUrl: safeCalendarUrl(config) })}
    </div>
  </div>
</section>

<section class="band band-canvas band-faq reveal" id="faq">
  <div class="band-inner split-faq">
    <div class="faq-head">
      <h2>${t(l, 'home.faq.title')}</h2>
      <p class="muted"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
    </div>
    <div class="faq-list">
${faqItems
  .map(
    (item, index) => `      <details class="faq-item"${index === 0 ? ' open' : ''}>
        <summary>${item.question}<span class="chev" aria-hidden="true">▾</span></summary>
        <p class="answer">${item.answer}</p>
      </details>`,
  )
  .join('\n')}
    </div>
  </div>
</section>

${homeScript()}`,
    {
      config,
      path,
      description: t(l, 'home.metaDescription'),
      graph: [faqLd(faqItems), howTo],
      bodyClass: 'page-home',
    },
  );
}


const docsCurlSamples = (base: string): string => `# 1. Buy a prepaid credit pack ($5, $10 or $25) by card via Creem -> checkout URL
curl -s -X POST '${absoluteUrl(base, '/v1/creem/checkout')}' \\
  -H 'content-type: application/json' \\
  -d '{"email":"you@example.com","credits":"10"}'
# -> 303 {"data":{"url":"https://checkout.creem.io/..."}}

# 2. Complete the card payment on Creem. Creem calls POST /v1/creem/webhook
#    (signature-verified); credits are added and your API key is emailed.

# 3. Call any priced endpoint with the API key emailed after payment
curl -s '${absoluteUrl(base, '/v1/search?q=software&type=award')}' \\
  -H "x-client-key: lct_<your key>"
# -> {"data":[...],"meta":{"paid":true,"price_usd":"0.02",...}}

# 4. Check your prepaid balance at any time (free)
curl -s '${absoluteUrl(base, '/v1/billing')}' -H "x-client-key: lct_<your key>"`;

function docsPage(config: AppConfig, coverage = coverageOfferSentence(null, 'en')): string {
  const radarNet = PUBLIC_PLAN_EUR.radarMonthly;
  return page(
    'en',
    'Tender API docs: prepaid credits, MCP and discovery',
    `
<h1>Docs — EU Tenders AI</h1>

<h2>Discovery order (for agents)</h2>
<ol>
<li><code>GET /llms.txt</code> — concise machine-readable service description.</li>
<li><code>GET /openapi.json</code> — full REST schema.</li>
<li><code>GET /v1/pricing</code> — machine-readable price ladder + payment flow.</li>
<li>Call paid endpoints, paying per call (below), or use MCP at <code>/mcp</code>.</li>
</ol>

<h2>Research — POST /v1/research</h2>
<p>One paid call (<code>$${config.researchPriceUsd}</code> from prepaid credits, config-driven) turns a topic
into a deterministic research brief. NO LLM and no external APIs: every finding comes from the EU Tenders AI
database through the same builders as the raw endpoints, so it is reproducible and fully auditable.</p>
<ul>
<li><strong>Contract</strong> — body <code>{ "query": "&lt;topic&gt;", "limit": 1–10 }</code>; returns
<code>data.topic</code>, <code>data.confidence</code>, <code>data.summary</code>,
<code>data.findings[]</code> and <code>data.windows</code> in the standard envelope.</li>
<li><strong>Finding types</strong> — <code>tender</code>, <code>renewal</code>, <code>opportunity</code>,
<code>buyer</code>; each carries <code>evidence[]</code> plus <code>source</code>/<code>source_ref</code>.
<code>limit</code> is shared between types, and tenders are those published in the last 90 days.</li>
<li><strong>Confidence rule</strong> — evidence-strength heuristic: ≥2 distinct returned finding types
with a finding within the last 90 days → <code>high</code>; exactly 1 → <code>medium</code>; else
<code>low</code>. A renewal counts only when its own signal confidence is medium or high. Deterministic and explainable, <em>not</em> a probability estimate.
<code>meta.methodology</code> states this framing explicitly.</li>
<li><strong>Evidence &amp; provenance</strong> — each finding lists its evidence lines; the envelope
exposes <code>meta.provenance</code> (deduped <code>{ source, source_ref }</code>, up to 10) and
<code>meta.generated_at</code>.</li>
</ul>
<p class="muted">Example: <code>POST /v1/research {"query": "health sector IT services", "limit": 5}</code>
→ a brief with confidence, summary and findings (see the homepage for the full shape).</p>

<h2>Demo — GET /v1/demo</h2>
<p>Free, zero-cost sample of what the paid API returns: the single most recent tender and the single
most recent renewal signal, each under an explicit <code>sample: true</code> marker, plus the list of
currently priced endpoints. Values are real rows — never fabricated. Use it to validate EU Tenders AI data
before paying.</p>

<h2>Payment flow — prepaid credits by card (Creem)</h2>
<p>Priced endpoints are paid from a prepaid credit balance bought by card through Creem
(Merchant of Record). Unpaid or underfunded requests get <code>HTTP 402</code> with a plain JSON
<code>{"error":{"code":"payment_required","message":...,"hint":...}}</code> body; no crypto wallet or
per-call proof is needed.</p>
<ol>
<li>Buy a $5, $10 or $25 credit pack: <code>POST /v1/creem/checkout</code> with
<code>{"email":"you@example.com","credits":"5"|"10"|"25"}</code> returns a Creem checkout URL
(<code>303 {"data":{"url":"..."}}</code>).</li>
<li>Creem processes the card payment and calls <code>POST /v1/creem/webhook</code>
(signature-verified). The credit pack is added to your account and your API key is emailed on first
purchase.</li>
<li>Call any priced endpoint with header <code>x-client-key: &lt;your API key&gt;</code>; each call
atomically debits the amount from your balance.</li>
<li>Check your balance with <code>GET /v1/billing</code> and the same header. Insufficient balance
returns <code>402</code> with a hint to buy more credits via <code>POST /v1/creem/checkout</code>.</li>
</ol>
<pre>${escapeAttr(docsCurlSamples(config.baseUrl || 'http://localhost:3000'))}</pre>

<h2>Billing — prepaid credits &amp; the Creem MoR subscription arm</h2>
<p>Prepaid <strong>credit packs</strong> ($5/$10/$25, one-time card purchase via Creem) cover paid API
calls: send <code>x-client-key</code> on every priced request and calls debit the balance
(<code>GET /v1/billing</code> reads it). Credits never expire. The monthly plans are independent of
API credits and do not include any.</p>
<p>Public plan prices (Radar, Pro and Team) exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout (Radar €${radarNet}/month).</p>
${
  config.creem.enabled
    ? `<p><strong>Monthly subscription (Creem)</strong>: <code>POST /v1/creem/checkout</code>
with an email and <code>plan</code> opens a Creem Checkout session for the chosen plan
(Radar €${radarNet}/month + VAT); without <code>plan</code> it charges the configured single product at
<code>€${(config.creem.priceCents / 100).toFixed(2)}/month + VAT</code>. The public plans are on <a href="/pricing">/pricing</a>. After payment,
Creem calls <code>POST /v1/creem/webhook</code> (signature-verified) and the account is marked
<code>kind=creem</code> for the paid period, which every <code>subscription.paid</code> renewal extends.
The checkout email joins the weekly radar with the optional <code>cpv</code>, <code>region</code> and
<code>locale</code> sent to checkout. A new subscriber's API key (<code>lct_...</code>) is generated
and emailed to the checkout email right after payment — send it as <code>x-client-key</code> on the plan routes, or to consume
credits, which are purchased separately with the credit packs above.</p>
<p class="muted">Creem handles the payment itself; EU Tenders AI never sees a card number.</p>`
    : `<p class="muted">Creem billing is <strong>not enabled</strong> on this deployment
(<code>CREEM_ENABLED=false</code>), so no card checkout is advertised here and
<code>/v1/creem/*</code> answers <code>404</code>.</p>`
}
${
  config.trialEnabled
    ? `<p class="muted"><strong>Known trade-off for trial keys (B1)</strong>: a trial key's quota is
<code>calls_remaining</code> (25 calls), but the guard that prevents double-spending against credits
also blocks the very last call — the 25th call answers <code>403 trial_exhausted</code> with 0 calls
left. Effectively 24 of the 25 calls are usable; this is a conservative safety choice, documented openly.</p>`
    : `<p class="muted">Trial/pro keys are <strong>not enabled</strong> on this deployment
(<code>TRIAL_ENABLED=false</code>), so no trial quota branch is documented here. Creem API keys
(<code>kind=creem</code>) are unaffected — they are purchased, not granted.</p>`
}

<h2>Endpoints</h2>
${priceTable(config, 'en')}
<p class="muted"><code>GET /v1/stats</code> additionally requires header
<code>x-operator-key</code>. Common query params: <code>page</code>, <code>size</code> (≤100),
<code>cpv</code> (prefix), <code>region</code> (NUTS place-of-performance), <code>from</code>/<code>to</code> (YYYY-MM-DD).</p>
<p><strong>Live coverage</strong> — ${coverage} TED award notices cover EU member-state buyers above threshold, plus open TED contract notices with submission deadlines. The United Kingdom is not covered. Live national counts are on <a href="/status">/status</a> and in <code>GET /v1/demo</code> <code>source_metadata</code>. Omit <code>region</code> (and buyer/company filters) to search all Europe in one shot. The <code>region</code> filter uses <code>place-of-performance</code> NUTS (execution location), not buyer country: a code like <code>DE</code> matches contracts executed in Germany.</p>
<p><strong>Open-tender prospecting</strong> — <code>from</code>/<code>to</code> filter publication/award dates, <strong>not</strong> submission deadlines. To prospect open tenders in the next 6 months use <code>type=tender</code> with <code>deadline_from=YYYY-MM-DD</code> and <code>deadline_to=YYYY-MM-DD</code> (omit <code>region</code> for all Europe in one shot). Search rows include <code>deadline</code>, <code>notice_type</code> and <code>status</code> (<code>open</code>|<code>closed</code>). Example: <code>GET /v1/search?type=tender&amp;cpv=72&amp;deadline_from=2026-12-18&amp;deadline_to=2027-06-18</code>.</p>

<h2>MCP</h2>
<p>Streamable-HTTP MCP server at <code>POST /mcp</code> (transport is free; tools are
priced like their REST equivalents). Paid tools accept a <code>client_key</code> argument — the
API key emailed after a Creem credit-pack purchase (the same value sent as <code>x-client-key</code>
on REST). Unpaid calls return
<code>{"payment_required": true, "price_usd": "...", "how_to_pay": {...}}</code>
as normal content (not an error) — follow the steps to buy credits by card, then retry with
<code>client_key</code> set. Use <code>billing_purchase_credits</code> to create a Creem checkout for
a $5/$10/$25 pack and <code>billing_get_balance</code> to read the balance.</p>
<pre># tools/list then e.g.
{"jsonrpc":"2.0","id":1,"method":"tools/call",
 "params":{"name":"search_tenders",
           "arguments":{"q":"software","type":"award","client_key":"lct_&lt;your key&gt;"}}}
# open tenders in the next 6 months, all Europe in one shot (no region):
{"jsonrpc":"2.0","id":2,"method":"tools/call",
 "params":{"name":"search_tenders",
           "arguments":{"type":"tender","cpv":"72","deadline_from":"2026-12-18","deadline_to":"2027-06-18","client_key":"lct_&lt;your key&gt;"}}}</pre>

<h2>Discovery — pricing &amp; the server card</h2>
<ul>
<li><strong>Pricing ladder</strong> — <code>GET /v1/pricing</code> (free) publishes the price ladder,
the available prepaid credit packs and the card checkout flow.</li>
<li><strong>Server card</strong> — static MCP server card at
<a href="/.well-known/mcp/server-card.json">/.well-known/mcp/server-card.json</a>: identity,
streamable-HTTP transport URL and the 11 tools with descriptions and input schemas, for directory crawlers that prefer
a static card over a live scan.</li>

</ul>

<h2>Conventions</h2>
<ul>
<li>Envelope: <code>{"data": ..., "meta": {"request_id", "price_usd", "paid", "provenance": [...]}}</code>.</li>
<li>Errors: <code>{"error": {"code", "message", "hint"}}</code> — the hint is agent-actionable.</li>
<li>Nulls are never fabricated: unknown values stay <code>null</code>.</li>
<li>Framework agreement values are ceiling amounts, not actual spend.</li>
<li>Renewal signals (<code>GET /v1/renewals</code>) are deterministic heuristics over historical awards
and contract dates with confidence <code>low</code>/<code>medium</code>/<code>high</code> — not calibrated
probabilities. <code>duration_expiry</code> and <code>framework_expiry</code> are contract-end signals;
<code>recurrence</code> is a buyer award pattern, not a contract expiry. Rows rank by signal type, then
window closeness. Zero or negative amounts are null; a framework amount is a ceiling. Each signal
exposes its full evidence in <code>basis</code>.</li>
<li>Radar rows (<code>GET /v1/radar/preview</code>, free, and <code>GET /v1/radar/list</code>, with a plan)
are contracts ending in 6 to 12 months, nearest first, with one row per procedure;
<code>window_months=6</code> returns those ending within 6 months. <code>min_confidence=low|medium|high</code>
(default <code>medium</code>) filters by signal confidence; <code>low</code> includes estimated dates.
The public preview omits trial-gated columns (incumbent, verified extension terms, buyer history); a trial
or plan key on <code>GET /v1/radar/list</code> and <code>GET /v1/renewals</code> returns the full rows. Contracts under EUR 15,000 or shorter
than 6 months are left out when the source reports it; unknown amounts, other currencies and unknown
lengths stay. <code>GET /v1/renewals</code> does not apply these rules.</li>
<li>In a radar row, <code>contract.end_date</code> is the best-evidence date.
<code>contract.end_date_kind</code> is <code>verified</code> (PDF clause), <code>reported</code> (notice) or <code>estimated</code>.
<code>contract.extension</code> says whether the source allows extending the contract, how many times, and
which notice says so; null means the source did not report it. High confidence requires explicit extension
evidence in that payload. <code>latest_end_date</code> is calculated,
and only when the notice states the length clearly. Extensions do not change which contracts are listed.</li>
<li>Radar, Pro and Team subscriptions authenticate plan routes with <code>x-client-key</code>:
<code>GET /v1/radar/list</code> (fuller market list), Pro <code>GET /v1/plans/buyers/:id</code> and
<code>GET /v1/plans/companies/:id</code>, Team <code>POST /v1/team/invites</code> (five seats) plus a
read key. These plan routes do not debit prepaid API credits. Team read access is capped.</li>
</ul>`,
    {
      config,
      path: '/docs',
      description:
        'How to call the EU Tenders AI tender API: discovery order, prepaid credits by card via Creem, MCP tools and response conventions.',
      switcher: false,
      bodyClass: 'early-access-landing docs-page',
    },
  );
}

const CHOSEN_PLAN_KEY = {
  free: 'plans.chosenFree',
  radar: 'plans.chosenRadar',
  pro: 'plans.chosenPro',
  team: 'plans.chosenTeam',
} as const;

type ChosenPlan = keyof typeof CHOSEN_PLAN_KEY;

function chosenPlan(req: FastifyRequest): '' | ChosenPlan {
  const plan = (req.query as { plan?: string }).plan;
  if (plan === 'free' || plan === 'radar' || plan === 'pro' || plan === 'team') return plan;
  return '';
}

function chosenInterval(req: FastifyRequest): CreemInterval {
  return (req.query as { interval?: string }).interval === 'annual' ? 'annual' : 'monthly';
}

function creditPackCheckoutForm(locale: LocaleCode, config: AppConfig): string {
  const l = locale;
  const packs = (Object.keys(CREDIT_PACKS) as CreditPack[]).filter(
    (pack) => config.creem?.enabled === true && creditPackProductId(config.creem, pack).length > 0,
  );
  if (packs.length === 0) {
    return `<p class="muted" id="credit-pack-unavailable">${t(l, 'pricing.creditPack.unavailable')}</p>`;
  }
  const options = packs
    .map((pack) => `<option value="${pack}">${t(l, `pricing.creditPack.option${pack}`)}</option>`)
    .join('');
  return `<form id="credit-pack" class="credit-pack-form signup-form" method="post" action="/v1/creem/checkout"
 data-signup-source="credits" data-credit-pack="1"
 data-pending="${escapeAttr(t(l, 'pricing.creditPack.pending'))}"
 data-success="${escapeAttr(t(l, 'pricing.creditPack.success'))}"
 data-error="${escapeAttr(t(l, 'pricing.creditPack.error'))}">
<div class="form-field">
<label for="credit-pack-email">${t(l, 'pricing.creditPack.emailLabel')}</label>
<input id="credit-pack-email" name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" required placeholder="${escapeAttr(t(l, 'pricing.creditPack.emailPlaceholder'))}" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+">
</div>
<div class="form-field">
<label for="credit-pack-amount">${t(l, 'pricing.creditPack.amountLabel')}</label>
<select id="credit-pack-amount" name="credits">${options}</select>
</div>
<button type="submit" class="btn">${t(l, 'pricing.creditPack.submit')}</button>
<p class="cta-message" data-signup-message="1" aria-live="polite"></p>
<p class="muted">${t(l, 'pricing.creditPack.note')}</p>
</form>`;
}

function pricingPage(config: AppConfig, locale: LocaleCode, plan: '' | ChosenPlan = '', requestedInterval: CreemInterval = 'monthly', coverage = coverageOfferSentence(null, locale)): string {
  const l = locale;
  const vars = {
    creemPrice: (config.creem.priceCents / 100).toFixed(2),
    radarMonthly: formatPublicEur(PUBLIC_PLAN_EUR.radarMonthly, l),
    researchPrice: config.researchPriceUsd,
    paymentsMode: config.paymentsMode,
    email: CONTACT_EMAIL,
    year: String(new Date().getFullYear()),
    mcpEndpoint: absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp'),
  };
  const bundles = Object.entries(CREDIT_PACKS)
    .map(
      ([pack, cents]) =>
        `<tr><td>${t(l, `pricing.creditPack.option${pack}`)}</td><td class="num">$${(cents / 100).toFixed(2)}</td></tr>`,
    )
    .join('\n');
  return page(
    l,
    t(l, 'pricing.metaTitle'),
    `
<h1>${t(l, 'pricing.title')}</h1>
<p class="pricing-trial"><a class="btn" href="${href(l, '/#alta')}">${l === 'es' ? 'Empezar trial de 14 días sin tarjeta' : 'Start the 14-day trial, no card'}</a></p>
<p class="muted">${l === 'es' ? 'El trial de 14 días incluye 25 consultas REST/MCP y el email semanal del radar medium/high. Sin tarjeta.' : 'The 14-day trial includes 25 REST/MCP calls and the weekly medium/high radar email. No card required.'}</p>
<p class="pricing-coverage">${coverage}</p>
<p>${t(l, 'home.plansIntro.body')}</p>
<h2 class="visually-hidden">${t(l, 'home.plansIntro.title')}</h2>
${planGrid(l, plan ? { plan, interval: billingIntervalFor(plan, requestedInterval) } : null)}
<section class="section cta-section" id="alta">
<div class="split-cta">
<div class="cta-copy">
<h2>${t(l, 'home.ctaDemo.title')}</h2>
<p>${t(l, 'home.ctaDemo.body')}</p>
<p id="plan-choice" class="pricing-note"${plan ? '' : ' hidden'}
 data-free="${escapeAttr(choiceText(l, 'free', 'monthly', false))}"
 data-radar="${escapeAttr(choiceText(l, 'radar', billingIntervalFor('radar', requestedInterval), planIsCheckout(config, 'radar', billingIntervalFor('radar', requestedInterval))))}"
 data-pro="${escapeAttr(choiceText(l, 'pro', billingIntervalFor('pro', requestedInterval), planIsCheckout(config, 'pro', billingIntervalFor('pro', requestedInterval))))}"
 data-team="${escapeAttr(choiceText(l, 'team', 'monthly', planIsCheckout(config, 'team', 'monthly')))}">${plan ? choiceText(l, plan, billingIntervalFor(plan, requestedInterval), planIsCheckout(config, plan, billingIntervalFor(plan, requestedInterval))) : ''}</p>
<noscript><p>${t(l, 'home.ctaDemo.noscript', vars)}</p></noscript>
${plan && planIsCheckout(config, plan, billingIntervalFor(plan, requestedInterval)) ? `<noscript><p>${t(l, 'plans.checkoutNoscript')}</p></noscript>` : ''}
</div>
<div class="cta-form-shell">
${signupForm(l, coverage, {
  id: 'plan-signup',
  messageId: 'plan-message',
  source: 'pricing',
  plan: plan || undefined,
  interval: plan ? billingIntervalFor(plan, requestedInterval) : 'monthly',
  checkout: plan ? planIsCheckout(config, plan, billingIntervalFor(plan, requestedInterval)) : false,
  calendarUrl: safeCalendarUrl(config),
})}
</div>
</div>
</section>
<h2>${t(l, 'developersPage.ladderTitle')}</h2>
<p class="muted">${t(l, 'developersPage.intro')}</p>
<p class="muted">${t(l, 'pricing.intro', vars)}</p>
${priceTable(config, l)}
<p class="muted">${t(l, 'pricing.demoFreeNote')}</p>
<h2>${t(l, 'pricing.creditsTitle')}</h2>
${config.creem.enabled ? `<p class="muted">${t(l, 'pricing.creditsIntroCreem')}</p>` : `<p class="muted">${t(l, 'pricing.creditsIntro')}</p>`}
<table>
<thead><tr><th>${t(l, 'pricing.bundles.bundleHeader')}</th><th>${t(l, 'pricing.bundles.priceHeader')}</th></tr></thead>
<tbody>
${bundles}
</tbody>
</table>
${creditPackCheckoutForm(l, config)}
<p class="muted">${t(l, 'pricing.twoRails')}</p>
${config.creem.enabled ? `<h2>${t(l, 'pricing.monthlyTitle')}</h2>\n<p class="muted">${t(l, 'pricing.monthlyBody', vars)}</p>\n` : ''}
<p class="muted">${t(l, 'pricing.buyLine')}</p>
<h2>${t(l, 'pricing.howPaymentTitle')}</h2>
<ol>
<li>${t(l, 'pricing.steps.0')}</li>
<li>${t(l, 'pricing.steps.1')}</li>
<li>${t(l, 'pricing.steps.2')}</li>
<li>${t(l, 'pricing.steps.3')}</li>
</ol>
${signupScript()}`,
    {
      config,
      path: href(l, '/pricing'),
      description: t(l, 'pricing.metaDescription'),
      bodyClass: 'early-access-landing docs-page pricing-page',
      switchSearch: plan ? `?plan=${plan}&interval=${billingIntervalFor(plan, requestedInterval)}#alta` : '',
      graph: [pricingProductLd(config, l)],
    },
  );
}

function llmsTxt(config: AppConfig, coverage = coverageOfferSentence(null, 'en')): string {
  const lines = Object.entries(ENDPOINT_PRICES)
    .map(([endpoint, price]) => `- ${endpoint} — ${price === '0.00' ? 'free' : `$${price}/call`}`)
    .join('\n');
  return `# EU Tenders AI — public procurement intelligence for AI agents

## Overview
EU Tenders AI (machine id: licita) answers the questions an agent needs to act on EU public procurement: open tenders,
recent awards, renewal/re-tender signals, company opportunities and active buyer activity. It sells decisions and
intelligence, not raw data: every finding carries evidence, a confidence label (low|medium|high) and
provenance (source + source_ref + upstream url). ${coverage}
TED (Tenders Electronic Daily) is the primary EU source (live, default) with EU member-state award notices and open contract notices (deadline>=today). The United Kingdom is not covered.
PLACSP is the Spanish national source; /status reports whether it is active on this deployment.
A below-threshold national country is part of the live offer only when that ingest is on and the source has records. Other EU national portals are not indexed. TED remains the EU-wide above-threshold source. Live counts for each enabled national source are on /status and in GET /v1/demo source_metadata. To find tenders across all Europe in one shot, omit
region (and buyer/company filters) on search_tenders or GET /v1/search; region filters
place-of-performance NUTS (execution location), not buyer country. For OPEN tenders, use type=tender
with deadline_from/deadline_to (YYYY-MM-DD): from/to filter publication date, NOT the submission deadline.
Rows include deadline, notice_type and status (open|closed). Nulls are never fabricated and
coverage counts come from the live index.

## Try it — POST /v1/research (paid from prepaid credits; current mode: ${config.paymentsMode})
POST /v1/research  {"query": "health sector IT services", "limit": 5}
→ 200 {"data": {"topic": "health sector IT services", "confidence": "high",
     "summary": "Recent EU procurement activity for \\"health sector IT services\\": 3 tender(s) ...",
     "findings": [{"type": "tender", "title": "Servicios de ciberseguridad para hospitales públicos",
       "detail": "Tender 13001: 72000000; estimated value EUR 180000.", "source": "ted",
       "source_ref": "130001-2026", "timestamp": "2026-06-20",
       "evidence": ["tender: Servicios de ciberseguridad para hospitales públicos"]}],
     "windows": {"tenders_days": 90, "renewals_days": 365},
     "interpreted": {"original": "health sector IT services", "region": null,
       "phrases_tried": ["health sector IT services"], "keywords": ["health","sector","it","services"]}},
   "meta": {"request_id": "<uuid>", "price_usd": "${config.researchPriceUsd}", "paid": true, "refunded": false,
     "provenance": [{"source": "ted", "source_ref": "130001-2026"}],
     "generated_at": "<iso>", "methodology": "...NOT a probability estimate."}}
Topic interpretation: country names become a NUTS region filter ("Germany" → region DE), domain words
expand to cross-language search phrases (AI → artificial intelligence, inteligencia artificial, KI, …),
and the remaining specific words match company/buyer names as words (long words also match word starts); the literal topic is always tried first and
data.interpreted reports region, phrases_tried and keywords.
Empty brief refund: when findings is empty, a reversible (prepaid credit) charge is returned —
meta.refunded=true, meta.paid=false, meta.refund_reason="no_findings". POST /v1/research is the only
endpoint that refunds an empty answer.
Confidence rule: evidence-strength heuristic over distinct returned finding types with a finding
within the last 90 days: >=2 types → high, 1 → medium, else low. A renewal counts only when its own signal
confidence is medium or high. limit is shared between finding types. Deterministic over the EU Tenders AI database (no LLM).

## Endpoints (USD per call; JSON envelope {data, meta})
- POST /v1/research — $${config.researchPriceUsd}/call (research brief; always paid, config-driven)
${lines}
- Common params: q (full-text), cpv (prefix), buyer, company, region (NUTS place-of-performance),
  from/to (publication date, YYYY-MM-DD), deadline_from/deadline_to (submission deadline, YYYY-MM-DD),
  type=award(default)|tender|contract, page, size (<=100)
- GET /v1/renewals (and MCP get_renewals) accepts region (NUTS code or prefix, e.g. "DE", "ES61"):
  keeps signals whose contract is performed there or whose buyer is seated there (a two-letter country also matches the buyer's country);
  omit for all Europe. Rows carry buyer.country, buyer.nuts, incumbent.country and contract.nuts (nulls
  when the source did not publish them).
- Company opportunities (GET /v1/companies/:id/opportunities and MCP get_company_opportunities) are
  OPEN tenders only: submission deadline in the future. Award notices and expired deadlines are never
  returned; each row carries status (open|closed) and deadline, ordered by score then soonest deadline.
- All Europe in one shot: omit region (and buyer/company) on GET /v1/search or search_tenders.
- Open tenders in the next 6 months, all Europe in one shot: search_tenders
  {"type":"tender","cpv":"72","deadline_from":"<today YYYY-MM-DD>","deadline_to":"<+6 months YYYY-MM-DD>"}
  (omit region). from/to filter publication date, NOT the submission deadline.
- Rows include deadline, notice_type and status (open|closed). region filters place-of-performance
  NUTS (execution location), not buyer country: e.g. DE matches contracts executed in Germany.
- GET /v1/demo is a free labeled sample (recent tender + renewal signal) — validate before paying.
- GET /v1/stats additionally requires header x-operator-key (operator only)

## MCP
- Streamable-HTTP at POST /mcp (transport is free; tools priced like their REST equivalents).
  Tools: search_tenders, get_tender, get_company, get_company_awards, get_company_opportunities,
  get_buyer_history, get_renewals, get_pricing, research, billing_get_balance, billing_purchase_credits.
- Static server card: /.well-known/mcp/server-card.json (identity, streamable-HTTP URL, tool schemas).
- Paid tools accept client_key: the API key emailed after a Creem credit-pack purchase (same value
  sent as x-client-key on REST) — or send that key once per /mcp request as the x-client-key header
  (or Authorization: Bearer <key>), which keeps it out of the model context and transcripts. An explicit
  client_key argument wins if both are present. Unpaid calls return {"payment_required": true,
  "price_usd": ..., "how_to_pay": {...}} with isError=false — follow how_to_pay to top up by card and
  retry with client_key.
- MCP billing tools: billing_purchase_credits (args: email + amount 5|10|25; creates a Creem card
  checkout and returns checkout_url) and billing_get_balance (free; args: client_key).

## Credits (prepaid balance, card via Creem)
- Buy a prepaid credit pack by card: POST /v1/creem/checkout {"email": "...", "credits": "5"|"10"|"25"}
  -> 303 {"data":{"url": "<checkout_url>"}}. Pay on Creem; the signature-verified webhook
  POST /v1/creem/webhook credits the account and the API key is emailed on first purchase.
- Pay from balance: send header x-client-key: <your API key> on every priced request (REST) or the
  client_key argument on paid MCP tools. Each call atomically debits the amount from your balance.
- Insufficient or missing balance -> HTTP 402 JSON {"error":{"code":"payment_required", ...}} with a
  hint to buy credits via POST /v1/creem/checkout. No crypto wallet or per-call proof is required.
- Check balance: GET /v1/billing (free) with header x-client-key; 404 when no account exists yet.
- Monthly plans (Radar/Pro/Team) are separate Creem subscriptions and do NOT include API credits.

## Payment (prepaid credits via Creem; current mode: ${config.paymentsMode})
1. Buy a $5, $10 or $25 credit pack with card: POST /v1/creem/checkout with {email, credits}.
2. Creem (Merchant of Record) processes the payment and calls POST /v1/creem/webhook
   (signature-verified); credits are added and your API key is emailed.
3. Call priced endpoints with header x-client-key: <your API key>; each call debits your balance.
4. If the balance is insufficient, the API answers HTTP 402 with a plain JSON error envelope and a
   hint to buy more credits via POST /v1/creem/checkout. Check balance at GET /v1/billing.

## Discovery
- /llms.txt (this file), /llms-full.txt (expanded human/citation index; additive), /openapi.json
  (OpenAPI 3.1), /v1/pricing (machine-readable price ladder + payment flow), /docs (human docs),
  /pricing (price table), /mcp (MCP endpoint), /.well-known/mcp/server-card.json (MCP server card)

- Use cases: /use-cases/tender-intelligence, /use-cases/company-research,
  /use-cases/buyer-intelligence, /use-cases/renewals-forecasting — agent missions with the exact
  endpoints, costs and real response shapes.
- Data: /data/spain (PLACSP Spain), /data/eu (TED EU) — sources, coverage, examples.
- Content cluster: /glossary (CPV/NUTS/framework/renewal terms), /guides/prioritize-public-it-renewals
  (decision pillar), /methodology (heuristics + confidence honesty).

## Response envelope
- REST success: {"data": ..., "meta": {"request_id", "price_usd", "paid", "provenance": [...]}}.
  meta.provenance is an array of { source, source_ref, url }.
- MCP tool results return the same JSON inside content[0].text with meta {request_id, price_usd, paid}
  (research adds refunded/refund_reason); row-level provenance stays in each row/basis.
- Error: {"error": {"code", "message", "hint"}}. codes: invalid_query | not_found |
  payment_required | rate_limited | internal. The hint is agent-actionable.
- Nulls are never fabricated; framework agreement values are ceiling amounts, not actual spend.

## Radar rows
- GET /v1/radar/preview (free sample) and GET /v1/radar/list (fuller list; needs a Radar, Pro or Team
  key in x-client-key) list contracts ending in 6 to 12 months, nearest first, one row per procedure.
  window_months=6 returns those ending within 6 months; the default is 12.
  min_confidence=low|medium|high (default medium; low includes estimated dates) filters by signal confidence.
  The public preview omits trial-gated columns (incumbent, verified extension terms, buyer history); a trial
  or plan key on GET /v1/radar/list and GET /v1/renewals returns the full rows.
- Contracts under EUR 15,000 or shorter than 6 months are left out when the source reports it;
  unknown amounts, other currencies and unknown lengths stay. GET /v1/renewals does not apply these rules.
- contract.end_date is the best-evidence date. contract.end_date_kind is verified, reported or estimated.
- contract.extension: {allowed, max_extensions, extension_months, latest_end_date, text, source_ref, url};
  null means the source did not report it. extension_months and latest_end_date are filled only when the
  notice states the length clearly; latest_end_date is calculated from contract.end_date, not published.
  Extensions do not change which contracts are listed.

## Renewals honesty
- GET /v1/renewals?size=20 signals (framework_expiry | duration_expiry | recurrence) are a DETERMINISTIC
  HEURISTIC over historical awards and contract dates — NOT calibrated probabilities.
  duration_expiry and framework_expiry are contract-end signals. recurrence is a buyer award
  pattern, not a contract expiry. Rows are ordered by signal type, then window closeness.
  region (NUTS prefix) scopes the feed to a market; country is an alias for region and limit is an
  alias for size. Unknown query parameters return 400. Tracking and cache-buster parameters
  (utm_*, _, cb, gclid, fbclid) are ignored. rows expose buyer country/NUTS, incumbent country
  and contract place of performance. Framework amounts are ceilings; zero or negative amounts are null.
  meta.methodology states this framing; meta.confidence_scale is only [low, medium, high]; every
  signal exposes its full evidence in basis.

## Limits
- Rate limit: 60 requests/min per client; over limit → 429 with retry-after.
- ToS / attribution: reuse the data per the upstream sources' terms (TED, PLACSP and enabled national portals) and attribute
  the source when republishing. See /docs.
`;
}

/** Expanded citation/discovery index. Additive to /llms.txt — does not replace it. */
function llmsFullTxt(config: AppConfig, coverage = coverageOfferSentence(null, 'en')): string {
  const base = absoluteUrl(config.baseUrl, '/');
  return `# EU Tenders AI — expanded discovery index (llms-full.txt)

Product brand: EU Tenders AI. Machine id: licita. Public host remains the configured BASE_URL
(currently eutendersai.com in production). This file is an additive map for agents and
answer engines. Prefer /llms.txt for payment, MCP tools, and response-envelope contracts.

## Canonical short onboarding
- ${absoluteUrl(config.baseUrl, '/llms.txt')}

## Human docs and trust
- ${absoluteUrl(config.baseUrl, '/docs')} — developer docs (English, single-locale)
- ${absoluteUrl(config.baseUrl, '/about')} — product identity and independence disclaimer
- ${absoluteUrl(config.baseUrl, '/methodology')} — deterministic renewals + confidence honesty
- ${absoluteUrl(config.baseUrl, '/security')} — security posture (no invented certifications)
- ${absoluteUrl(config.baseUrl, '/privacy')} · ${absoluteUrl(config.baseUrl, '/terms')} · ${absoluteUrl(config.baseUrl, '/status')}
- ${absoluteUrl(config.baseUrl, '/.well-known/security.txt')} — RFC 9116 contact + policy

## Decision content cluster
- ${absoluteUrl(config.baseUrl, '/glossary')} — CPV 48/72, NUTS, framework agreements, renewal signal types
- ${absoluteUrl(config.baseUrl, '/guides/prioritize-public-it-renewals')} — pillar: prioritize public IT renewals
- ${absoluteUrl(config.baseUrl, '/use-cases/tender-intelligence')}
- ${absoluteUrl(config.baseUrl, '/use-cases/company-research')}
- ${absoluteUrl(config.baseUrl, '/use-cases/buyer-intelligence')}
- ${absoluteUrl(config.baseUrl, '/use-cases/renewals-forecasting')}

## Data sources (no fabricated coverage counts)
- ${absoluteUrl(config.baseUrl, '/data/eu')} — TED
- ${absoluteUrl(config.baseUrl, '/data/spain')} — PLACSP when enabled

## Coverage and all-Europe search
- ${coverage}
- Live counts, indexed ranges and last ingestion for TED, PLACSP and each enabled national
  source are on /status and in GET /v1/demo source_metadata.
- To find tenders across all Europe in one shot, omit region (and buyer/company filters) on
  search_tenders or GET /v1/search (e.g. cpv=72&type=tender in a single call).
- To prospect OPEN tenders in the next 6 months, use type=tender with deadline_from and deadline_to
  (YYYY-MM-DD); from/to filter publication date, NOT the submission deadline. Rows include deadline,
  notice_type and status (open|closed).
- region filters place-of-performance NUTS (execution location), not buyer country: DE matches
  contracts executed in Germany.

## Machine contracts
- ${absoluteUrl(config.baseUrl, '/openapi.json')}
- ${absoluteUrl(config.baseUrl, '/v1/pricing')}
- ${absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp')} — Streamable-HTTP MCP (POST)
- ${absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/.well-known/mcp/server-card.json')}
- ${absoluteUrl(config.baseUrl, '/v1/demo')} — free labeled sample

## Honesty
Nulls are never fabricated. Renewal confidence is evidence strength (low|medium|high), not a
probability. Cite upstream TED, PLACSP or national URLs from meta.provenance when republishing.

Site root: ${base}
`;
}

function robotsTxt(config: AppConfig): string {
  return `# EU Tenders AI robots.txt
# AI crawlers (GPTBot, Google-Extended, ClaudeBot, and similar): open by default.
# No Restrict / Disallow stanzas for those agents until an explicit product decision.
# Operator UI stays out of the index via Disallow + page-level noindex.

User-agent: *
Allow: /
Disallow: /dashboard

Sitemap: ${absoluteUrl(config.baseUrl, '/sitemap.xml')}
`;
}

function securityTxt(config: AppConfig): string {
  const expires = new Date();
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return `Contact: mailto:${CONTACT_EMAIL}
Policy: ${absoluteUrl(config.baseUrl, '/security')}
Preferred-Languages: en, es
Canonical: ${absoluteUrl(config.baseUrl, '/.well-known/security.txt')}
Expires: ${expires.toISOString()}
`;
}

// --- MCP server card (SEP-1649 conservative well-known card) ---------------------
// Static JSON at /.well-known/mcp/server-card.json for directory crawlers that
// prefer a static card over a live scan (Smithery, Glama, others). Tool
// names/descriptions/inputSchema MIRROR src/mcp/server.ts TOOLS (deliberately
// not imported: pages.ts must stay dependency-free of the MCP module graph and
// the inputSchema values here are plain JSON Schema mirrors of the zod shapes).

// SERVER_CARD_URL is derived from config.apiBaseUrl (falling back to config.baseUrl) at runtime (serverCard function).

const PAYMENT_TOKEN_SCHEMA = {
  type: 'string',
  description:
    'Legacy/dev-only payment token seam. Production paid calls use prepaid credits: send the API key emailed after a Creem purchase as client_key.',
} as const;

const CLIENT_KEY_SCHEMA = {
  type: 'string',
  description:
    'Prepaid credit API key emailed after a Creem credit-pack purchase (also sent as x-client-key on REST): paid calls debit this account.',
} as const;

const ID_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'integer', description: 'numeric id from search results' },
    payment_token: PAYMENT_TOKEN_SCHEMA,
    client_key: CLIENT_KEY_SCHEMA,
  },
  required: ['id'],
} as const;

const PAGE_SHAPE = { page: { type: 'integer' }, size: { type: 'integer' } } as const;

const SERVER_CARD_TOOLS: Array<{
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}> = [
  {
    name: 'search_tenders',
    description:
      'Search live EU-wide public-sector IT/software/cyber procurement (TED EU-wide award notices above threshold + open TED contract notices deadline>=today + PLACSP Spain when enabled + national below-threshold notices for DE/FR/NL/PL/LV/GR/PT when that ingest is enabled and the source has live records): awards, tenders and contracts. Other EU national portals are not indexed. Omit region (and buyer/company filters) to search all Europe in one shot. Filters: q (full-text), cpv (prefix), buyer, company, region (NUTS place-of-performance, not buyer country), from/to (publication date, YYYY-MM-DD), deadline_from/deadline_to (submission deadline window, YYYY-MM-DD), type=award(default, closed awards)|tender|contract. To prospect OPEN tenders in the next 6 months use type="tender" with deadline_from=<today> and deadline_to=<+6 months>. Rows include deadline, notice_type and status (open|closed). Returns compact rows with ids for the other tools.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 200 },
        cpv: { type: 'string', description: 'CPV code or prefix, e.g. "72"' },
        buyer: { type: 'string', minLength: 2, maxLength: 200 },
        company: { type: 'string', minLength: 2, maxLength: 200 },
        region: {
          type: 'string',
          description:
            'NUTS place-of-performance code or prefix, e.g. "ES61"; filters execution location, not buyer country. Omit region to search all Europe in one shot.',
        },
        from: { type: 'string', description: 'Publication date from, YYYY-MM-DD (not the deadline)' },
        to: { type: 'string', description: 'Publication date to, YYYY-MM-DD (not the deadline)' },
        deadline_from: {
          type: 'string',
          description: 'Submission deadline from, YYYY-MM-DD (use with type="tender" for open tenders)',
        },
        deadline_to: {
          type: 'string',
          description: 'Submission deadline to, YYYY-MM-DD (e.g. next 6 months with type="tender")',
        },
        type: {
          type: 'string',
          enum: ['award', 'tender', 'contract'],
          description: 'award = closed awards (default); tender = use deadline filters for open tenders',
        },
        ...PAGE_SHAPE,
        payment_token: PAYMENT_TOKEN_SCHEMA,
        client_key: CLIENT_KEY_SCHEMA,
      },
    },
  },
  {
    name: 'get_tender',
    description:
      'Full tender detail by id: buyer, CPVs, deadline, estimated value, all awards/lots with winners, plus provenance (source + TED url).',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: ID_INPUT_SCHEMA,
  },
  {
    name: 'get_company',
    description:
      "Company profile by id: name, country, NIF, aliases and source identifiers (cross-source identity), plus aggregate stats (wins, total awarded value, top CPVs, top buyers).",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: ID_INPUT_SCHEMA,
  },
  {
    name: 'get_company_awards',
    description: 'Paginated award history for a company: dates, lots, values, tender + buyer context.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: { ...ID_INPUT_SCHEMA.properties, ...PAGE_SHAPE },
      required: ['id'],
    },
  },
  {
    name: 'get_company_opportunities',
    description:
      "OPEN tenders only (submission deadline in the future) matching a company's historical CPV/buyer profile, with a deterministic similarity score (explained in score_explanation). Award notices and expired deadlines are never returned; rows carry status (open|closed) and deadline.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: { ...ID_INPUT_SCHEMA.properties, ...PAGE_SHAPE },
      required: ['id'],
    },
  },
  {
    name: 'get_buyer_history',
    description:
      'Buyer profile by id: award history, supplier concentration (top-supplier share) and per-CPV-division recurrence (median months between awards).',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: ID_INPUT_SCHEMA,
  },
  {
    name: 'get_renewals',
    description:
      'Forecast signals for likely re-tenders. duration_expiry and framework_expiry are contract-end signals. recurrence is a buyer award pattern, not a contract expiry. Ordered by signal type, then window closeness, with buyer country/NUTS, incumbent country and contract place of performance (nuts). Framework amounts are ceilings; zero or negative amounts are null. Filters: cpv (prefix), buyer, region (NUTS code or prefix, e.g. "DE": contract performed there or buyer seated in that country), window_months (default 12, max 36), min_confidence=low|medium|high.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        cpv: { type: 'string' },
        buyer: { type: 'string', minLength: 2, maxLength: 200 },
        region: {
          type: 'string',
          description:
            'NUTS code or prefix, e.g. "DE" or "ES61": keeps signals whose contract is performed there or whose buyer is seated there. A two-letter country also matches every buyer of that country. Omit for all Europe.',
        },
        window_months: { type: 'integer', minimum: 1, maximum: 36 },
        min_confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        ...PAGE_SHAPE,
        payment_token: PAYMENT_TOKEN_SCHEMA,
        client_key: CLIENT_KEY_SCHEMA,
      },
    },
  },
  {
    name: 'get_pricing',
    description: 'Machine-readable price ladder for all endpoints/tools plus the payment flow. Always free.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: { payment_token: PAYMENT_TOKEN_SCHEMA },
    },
  },
  {
    name: 'research',
    description:
      'High-level EU public procurement intelligence for a topic: recent tenders, relevant renewal signals, open company opportunities and active buyers, each with evidence and an evidence-strength confidence label. ' +
      'The topic is interpreted first: a country name becomes a NUTS region filter, domain words expand to cross-language search phrases, remaining words match names; the literal topic is always tried first. ' +
      'Deterministic over the EU Tenders AI database (no LLM). Costs $0.50 per call from prepaid credits; a brief with zero findings refunds the charge (meta.refunded=true, paid=false, refund_reason="no_findings"). ' +
      'Use when an agent needs a research brief on a topic rather than raw rows from search_tenders/get_renewals.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'topic to research; country names become a region filter, domain words expand to cross-language phrases, remaining words match names' },
        limit: { type: 'integer', description: 'max findings to return' },
        payment_token: PAYMENT_TOKEN_SCHEMA,
        client_key: CLIENT_KEY_SCHEMA,
      },
      required: ['query'],
    },
  },
  {
    name: 'billing_get_balance',
    description:
      'Check the prepaid credit balance for an API key (in cents and USD). Always free. Returns not_found when no account exists yet — buy credits via billing_purchase_credits (Creem card checkout).',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        client_key: {
          type: 'string',
          description: 'API key emailed after a Creem credit-pack purchase (same key sent as x-client-key)',
        },
      },
      required: ['client_key'],
    },
  },
  {
    name: 'billing_purchase_credits',
    description:
      'Create a Creem card checkout URL to buy a prepaid API credit pack ($5, $10 or $25). ' +
      'Returns the checkout_url; after payment Creem emails the API key (or reuses your existing account key). ' +
      'Send that key as client_key on paid tools to pay from balance.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        email: {
          type: 'string',
          description: 'email for the Creem checkout and API key delivery',
        },
        amount: {
          anyOf: [
            { type: 'string', enum: ['5', '10', '25'] },
            { type: 'integer', enum: [5, 10, 25] },
          ],
          description: 'credit pack amount in USD: 5, 10 or 25',
        },
      },
      required: ['email', 'amount'],
    },
  },
];

// --- P1: static use-case and data pages (agent-first discovery/SEO) ---------
// Plain semantic HTML like the rest of the site; every example is a REAL row
// shape (labeled example) so crawlers and agents see honest outputs.

interface UseCase {
  slug: string;
  example: string; // pre block, labeled example (locale-independent)
}

const USECASES: UseCase[] = [
  {
    slug: 'tender-intelligence',
    example: `# GET /v1/search?q=proteccion+de+datos&type=award  ($0.02 from credits)
→ {"data":[{ "id": 8684, "source": "placsp", "source_ref": "2026/CONTRAT/000064",
   "buyer": "Alcaldía del Ayuntamiento de Oleiros", "type": "award",
   "title": "Servizo de desenvolvemento de funcións e obrigas do delegado de protección de datos..." }],
   "meta": {"paid": true, "price_usd": "0.02", "provenance": [{"source":"placsp","source_ref":"2026/CONTRAT/000064"}]}}`,
  },
  {
    slug: 'company-research',
    example: `# GET /v1/companies/:id  ($0.05 from credits)
→ {"data": {"name": "APDTIC PROFESIONALES S.L.", "country": "ES", "nif": "...",
   "wins": 1, "total_awarded_eur": 18000, "top_cpvs": [{"cpv": "79000000", "count": 1}],
   "top_buyers": [{"buyer": "Alcaldía del Ayuntamiento de Oleiros", "count": 1}]},
   "meta": {"paid": true, "price_usd": "0.05"}}`,
  },
  {
    slug: 'buyer-intelligence',
    example: `# GET /v1/buyers/:id/history  ($0.05 from credits)
→ {"data": {"id": 1680, "name": "Alcaldía del Ayuntamiento de Oleiros", "awards_total": 1,
   "supplier_concentration": 1.0, "recurrence": [{"cpv": "79000000", "median_months": null}]},
   "meta": {"paid": true, "price_usd": "0.05"}}`,
  },
  {
    slug: 'renewals-forecasting',
    example: `# GET /v1/renewals?window_months=12&cpv=72  ($0.25 from credits)
→ {"data": {"signals": [{"id": 1, "signal_type": "duration_expiry", "cpv": "72000000",
   "buyer": {"name": "Consorci Hospital Clínic de Barcelona"},
   "window_start": "2022-09-18", "window_end": "2023-03-17", "confidence": "low",
   "basis": {"signal_type": "duration_expiry", "tender_ref": "..."}}],
   "meta": {"paid": true, "price_usd": "0.25",
   "methodology": "Deterministic heuristic — NOT calibrated probabilities."}}`,
  },
];

const USECASE_SLUGS: string[] = USECASES.map((uc) => uc.slug);
const EXAMPLE_BY_SLUG: Record<string, string> = Object.fromEntries(USECASES.map((uc) => [uc.slug, uc.example]));

function useCasesIndex(config: AppConfig, locale: LocaleCode): string {
  const l = locale;
  const path = href(l, '/use-cases');
  return page(
    l,
    t(l, 'usecases.metaTitle'),
    `
<h1>${t(l, 'usecases.title')}</h1>
<p class="muted">${t(l, 'usecases.intro')}</p>
${USECASE_SLUGS.map(
  (slug) => `<h2><a href="${href(l, `/use-cases/${slug}`)}">${t(l, `usecaseDetail.${slug}.title`)}</a></h2>
<p>${t(l, `usecaseDetail.${slug}.problem`)}</p>
<p class="muted">${t(l, `usecaseDetail.${slug}.tools`)}</p>`,
).join('\n')}
<h2>${t(l, 'usecases.freeTitle')}</h2>
<p>${t(l, 'usecases.freeBody')}</p>`,
    {
      config,
      path,
      description: t(l, 'usecases.metaDescription'),
      graph: [
        breadcrumbLd(config, [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'nav.useCases'), path },
        ]),
      ],
    },
  );
}

function useCasePage(config: AppConfig, locale: LocaleCode, slug: string): string | null {
  if (!USECASE_SLUGS.includes(slug)) return null;
  const l = locale;
  const path = href(l, `/use-cases/${slug}`);
  return page(
    l,
    t(l, `usecaseDetail.${slug}.metaTitle`),
    `
<h1>${t(l, `usecaseDetail.${slug}.title`)}</h1>
<p>${t(l, `usecaseDetail.${slug}.problem`)}</p>
<h2>${t(l, 'usecases.detail.toolsTitle')}</h2>
<p>${t(l, `usecaseDetail.${slug}.tools`)}</p>
<h2>${t(l, 'usecases.detail.exampleTitle')}</h2>
<pre>${EXAMPLE_BY_SLUG[slug]}</pre>
<h2>${t(l, 'usecases.detail.honestyTitle')}</h2>
<p class="muted">${t(l, `usecaseDetail.${slug}.honestNote`)}</p>
<p class="muted"><a href="${href(l, '/use-cases')}">${t(l, 'usecases.detail.allUseCases')}</a></p>`,
    {
      config,
      path,
      description: t(l, `usecaseDetail.${slug}.metaDescription`),
      graph: [
        breadcrumbLd(config, [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'nav.useCases'), path: href(l, '/use-cases') },
          { name: t(l, `usecaseDetail.${slug}.title`), path },
        ]),
      ],
    },
  );
}

function dataPage(config: AppConfig, locale: LocaleCode, kind: 'overview' | 'spain' | 'eu', coverage = coverageOfferSentence(null, locale)): string {
  const l = locale;
  const base = kind === 'overview' ? 'data.overview' : kind === 'spain' ? 'data.spain' : 'data.eu';
  const path = kind === 'overview' ? '/data' : kind === 'spain' ? '/data/spain' : '/data/eu';
  const localizedPath = href(l, path);
  const bulletCount = kind === 'overview' ? 4 : 3;
  const bullets = Array.from({ length: bulletCount }, (_, i) => {
    const key = `${base}.bullets.${i}`;
    const needsCoverage = kind === 'overview' && i === 3;
    return `<li>${needsCoverage ? t(l, key, { coverage }) : t(l, key)}</li>`;
  }).join('\n');
  const detail = t(l, `${base}.detail`);
  const crumbs =
    kind === 'overview'
      ? [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'data.overview.h1'), path: localizedPath },
        ]
      : [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'data.overview.h1'), path: href(l, '/data') },
          { name: t(l, `${base}.h1`), path: localizedPath },
        ];
  const tail =
    kind === 'overview'
      ? `<h2>${t(l, 'data.overview.accessTitle')}</h2>
<p>${t(l, 'data.overview.accessBody')}</p>`
      : `<p class="muted"><a href="${href(l, '/data')}">${t(l, `${base}.overviewLink`)}</a></p>`;
  return page(
    l,
    t(l, `${base}.metaTitle`),
    `
<h1>${t(l, `${base}.h1`)}</h1>
<p class="muted">${kind === 'overview' ? t(l, `${base}.intro`, { coverage }) : t(l, `${base}.intro`)}</p>
<ul>
${bullets}
</ul>
${detail}
${tail}`,
    {
      config,
      path: localizedPath,
      description: t(l, `${base}.metaDescription`),
      graph: [breadcrumbLd(config, crumbs)],
    },
  );
}

const TRUST_SLUGS: TrustPageSlug[] = ['about', 'methodology', 'security', 'privacy', 'terms', 'status'];

async function statusFactsHtml(locale: LocaleCode, config: AppConfig, db?: Db): Promise<string> {
  if (!db) {
    return `<p>${locale === 'es' ? 'Los recuentos en vivo no están disponibles en este proceso porque no hay base de datos conectada.' : 'Live counts are not available in this process because no database is wired.'}</p>`;
  }
  try {
    const meta = await loadSourceMetadata(db, coverageFlags(config));
    const nr = locale === 'es' ? 'No consta' : 'Not reported';
    const labels =
      locale === 'es'
        ? { source: 'Fuente', state: 'Estado', records: 'Registros', from: 'Desde', to: 'Hasta', ingested: 'Última ingesta' }
        : { source: 'Source', state: 'State', records: 'Records', from: 'From', to: 'To', ingested: 'Last ingestion' };
    const rows = meta
      .map((row) => {
        return `<tr>
          <td data-label="${escapeAttr(labels.source)}">${escapeAttr(row.source.toUpperCase())}</td>
          <td data-label="${escapeAttr(labels.state)}">${row.enabled ? (locale === 'es' ? 'activo' : 'active') : locale === 'es' ? 'inactivo' : 'inactive'}</td>
          <td data-label="${escapeAttr(labels.records)}">${escapeAttr(recordsCell(row.records, locale))}</td>
          <td data-label="${escapeAttr(labels.from)}">${escapeAttr(row.indexed_from ?? nr)}</td>
          <td data-label="${escapeAttr(labels.to)}">${escapeAttr(row.indexed_to ?? nr)}</td>
          <td data-label="${escapeAttr(labels.ingested)}">${escapeAttr(row.last_ingestion ?? nr)}</td>
        </tr>`;
      })
      .join('');
    const emptyNamed = meta.filter((row) => row.enabled && row.records === 0).map((row) => row.source.toUpperCase());
    const emptyNote =
      emptyNamed.length === 0
        ? ''
        : `<p>${locale === 'es' ? 'Sin registros en el índice en vivo' : 'No records in the live index'}: ${emptyNamed.join(', ')}.</p>`;
    return `<table class="data-table stack">
      <caption>${locale === 'es' ? 'Índice vivo' : 'Live index'}</caption>
      <thead><tr>
        <th scope="col">${locale === 'es' ? 'Fuente' : 'Source'}</th>
        <th scope="col">${locale === 'es' ? 'Estado' : 'State'}</th>
        <th scope="col">${locale === 'es' ? 'Registros' : 'Records'}</th>
        <th scope="col">${locale === 'es' ? 'Desde' : 'From'}</th>
        <th scope="col">${locale === 'es' ? 'Hasta' : 'To'}</th>
        <th scope="col">${locale === 'es' ? 'Última ingesta' : 'Last ingestion'}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${emptyNote}
    <p>${locale === 'es' ? 'PLACSP está' : 'PLACSP is'} ${config.placsp.enabled ? (locale === 'es' ? 'activo en este despliegue' : 'active on this deployment') : locale === 'es' ? 'inactivo en este despliegue' : 'inactive on this deployment'}.</p>
    <p>${locale === 'es' ? 'La ingesta nacional bajo umbral está' : 'National below-threshold ingest is'} ${config.national.enabled ? (locale === 'es' ? 'activa en este despliegue' : 'active on this deployment') : locale === 'es' ? 'inactiva en este despliegue' : 'inactive on this deployment'}. ${locale === 'es' ? 'Cada fuente nacional activada aparece en la tabla con su recuento en vivo. El resto de portales nacionales de la UE no están indexados.' : 'Each enabled national source is listed in the table with its live count. Other EU national portals are not indexed.'}</p>`;
  } catch {
    return `<p>${locale === 'es' ? 'No se pudieron leer los recuentos del índice.' : 'Index counts could not be read.'}</p>`;
  }
}

function trustPage(config: AppConfig, locale: LocaleCode, slug: TrustPageSlug, extraHtml = '', coverage = coverageOfferSentence(null, locale)): string {
  const l = locale;
  const path = href(l, `/${slug}`);
  const needsCoverage = slug === 'about' || slug === 'methodology';
  const body = needsCoverage
    ? t(l, `trust.${slug}.body`, { email: CONTACT_EMAIL, coverage })
    : t(l, `trust.${slug}.body`, { email: CONTACT_EMAIL });
  return page(
    l,
    t(l, `trust.${slug}.metaTitle`),
    `\n<h1>${t(l, `trust.${slug}.title`)}</h1>${body}${extraHtml}<p><a href="${href(l, '/')}">${t(l, 'footer.backToLicita')}</a></p>`,
    {
      config,
      path,
      description: t(l, `trust.${slug}.metaDescription`),
      graph: [
        breadcrumbLd(config, [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, `trust.${slug}.title`), path },
        ]),
      ],
    },
  );
}

function serverCard(config: AppConfig): Record<string, unknown> {
  return {
    schemaVersion: '2025-12-11',
    name: 'licita',
    description:
      'EU Tenders AI — public procurement intelligence for AI agents. Renewal radar for software/IT (CPV 48 and 72). TED covers the EU above threshold. Below-threshold national sources are PLACSP Spain plus enabled national adapters that currently have live records. Other EU national portals are not indexed. Renewal signals, company opportunities and buyer activity. Omit region to search all Europe in one shot; use type=tender + deadline_from/deadline_to for open tenders. region filters place-of-performance NUTS, not buyer country. Pay per call from prepaid credits bought by card via Creem. Machine id: licita.',
    url: absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp'),
    transports: ['streamable-http'],
    tools: SERVER_CARD_TOOLS,
  };
}

// --- Sitemap (spec DR3) ----------------------------------------------------------
// Public human-facing pages only: machine channels (/llms.txt, /openapi.json,
// /mcp, /v1/*) are not indexable pages and are deliberately not listed.
// URLs are derived from config.baseUrl (root-relative fallback when unset —
// dev/test only; production requires https BASE_URL via validateConfig).

// Only 200-OK pages belong here. The hub routes /use-cases, /data, /radar and
// /developers are 302 redirects to the home page; their child pages stay 200.
const SITEMAP_PATHS = [
  '/',
  ...USECASE_SLUGS.map((slug) => `/use-cases/${slug}`),
  '/data/spain',
  '/data/eu',
  '/glossary',
  '/guides/prioritize-public-it-renewals',
  '/pricing',
  '/docs',
  ...TRUST_SLUGS.map((slug) => `/${slug}`),
];

function glossaryPage(config: AppConfig, locale: LocaleCode): string {
  const l = locale;
  const path = href(l, '/glossary');
  return page(
    l,
    t(l, 'glossary.metaTitle'),
    `\n<h1>${t(l, 'glossary.title')}</h1>\n<p class="muted">${t(l, 'glossary.intro')}</p>${t(l, 'glossary.body')}`,
    {
      config,
      path,
      description: t(l, 'glossary.metaDescription'),
      graph: [
        breadcrumbLd(config, [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'glossary.title'), path },
        ]),
      ],
    },
  );
}

function guidePrioritizePage(config: AppConfig, locale: LocaleCode): string {
  const l = locale;
  const path = href(l, '/guides/prioritize-public-it-renewals');
  return page(
    l,
    t(l, 'guidePrioritize.metaTitle'),
    `\n<h1>${t(l, 'guidePrioritize.title')}</h1>\n<p class="muted">${t(l, 'guidePrioritize.intro')}</p>${t(l, 'guidePrioritize.body')}`,
    {
      config,
      path,
      description: t(l, 'guidePrioritize.metaDescription'),
      graph: [
        breadcrumbLd(config, [
          { name: t(l, 'nav.home'), path: href(l, '/') },
          { name: t(l, 'guidePrioritize.title'), path },
        ]),
      ],
    },
  );
}

/**
 * Sitemap (spec DR3 + R3): every human pair contributes its own <url> carrying
 * es | en | x-default xhtml:link alternates; /docs is single-locale and emits a
 * bare <loc> entry with no alternates. English locs are unprefixed; Spanish locs
 * are /es-prefixed. Alternate hrefs are derived from config.baseUrl.
 */
function sitemapUrlEntry(loc: string, alternates?: { es: string; en: string; def: string }): string {
  const links = alternates
    ? `
    <xhtml:link rel="alternate" hreflang="es" href="${escapeXml(alternates.es)}" />
    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(alternates.en)}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(alternates.def)}" />`
    : '';
  return `  <url><loc>${escapeXml(loc)}</loc>
    <lastmod>${SITEMAP_LASTMOD}</lastmod>${links}
  </url>`;
}

function sitemapXml(config: AppConfig): string {
  const human = SITEMAP_PATHS.filter((p) => p !== '/docs');
  const def = absoluteUrl(config.baseUrl, '/');
  const entries = human
    .flatMap((path) => {
      const en = absoluteUrl(config.baseUrl, path);
      const es = absoluteUrl(config.baseUrl, path === '/' ? '/es' : `/es${path}`);
      const alternates = { es, en, def };
      // EN + ES each get their own <loc> with a shared hreflang pair.
      return [sitemapUrlEntry(en, alternates), sitemapUrlEntry(es, alternates)];
    })
    .join('\n');
  const docs = sitemapUrlEntry(absoluteUrl(config.baseUrl, '/docs'));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
${docs}
</urlset>
`;
}

/**
 * Locale-aware HTML 404: English by default, Spanish under /es. noindex (never
 * index an error page), no canonical/hreflang/OG — informational head only.
 */
export function renderWeb404(_config: AppConfig, locale: LocaleCode): string {
  return page(locale, t(locale, 'notFound.title'), `\n<h1>${t(locale, 'notFound.heading')}</h1>`, {
    switcher: false,
    noindex: true,
  });
}

function developersPage(config: AppConfig, locale: LocaleCode): string {
  const l = locale;
  const vars = {
    creemPrice: (config.creem.priceCents / 100).toFixed(2),
    researchPrice: config.researchPriceUsd,
    mcpEndpoint: absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp'),
    email: CONTACT_EMAIL,
    year: String(new Date().getFullYear()),
    paymentsMode: config.paymentsMode,
  };
  const faqItems = [
    {
      question: t(l, 'home.faq.items.accountSubscription.question'),
      answer: config.creem.enabled
        ? t(l, 'home.faq.items.accountSubscription.answerCreem')
        : t(l, 'home.faq.items.accountSubscription.answer'),
    },
    {
      question: t(l, 'home.faq.items.creditsAndKeys.question'),
      answer: t(l, 'home.faq.items.creditsAndKeys.answer'),
    },
    {
      question: t(l, 'home.faq.items.usdcWallet.question'),
      answer: t(l, 'home.faq.items.usdcWallet.answer'),
    },
  ];
  return page(
    l,
    t(l, 'developersPage.title'),
    `
<h1>${t(l, 'developersPage.h1')}</h1>
<p>${t(l, 'developersPage.intro')}</p>
<p class="btn-group"><a class="btn" href="/docs">${t(l, 'developersPage.docsCta')}</a><a class="btn btn-secondary" href="/docs">${t(l, 'developersPage.mcpCta')}</a></p>
<p class="muted">${t(l, 'home.developers.body')}</p>
<h2>${t(l, 'developersPage.ladderTitle')}</h2>
<p><strong>${t(l, 'home.pricing.cards.research.plan')}</strong> — ${t(l, 'home.pricing.cards.research.desc')} <span class="tag">${t(l, 'home.pricing.cards.research.tag')}</span> ${t(l, 'home.pricing.cards.research.amountN', vars)}</p>
${priceTable(config, l)}
<h2>${t(l, 'home.faq.title')}</h2>
<div class="faq-list">
${faqItems
  .map(
    (item, index) => `  <details class="faq-item"${index === 0 ? ' open' : ''}>
    <summary>${item.question}<span class="chev" aria-hidden="true">▾</span></summary>
    <p class="answer">${item.answer}</p>
  </details>`,
  )
  .join('\n')}
</div>
<p>${t(l, 'home.connect.body', vars)}</p>`,
    { config, path: href(l, '/developers'), description: t(l, 'developersPage.metaDescription'), graph: [faqLd(faqItems)] },
  );
}

function radarPage(config: AppConfig, locale: LocaleCode, coverage = coverageOfferSentence(null, locale), roiHtml = roiSection(locale, null)): string {
  const l = locale;
  const d = (key: string) => escapeAttr(t(l, key));
  const calendarUrl = safeCalendarUrl(config);
  return page(
    l,
    t(l, 'radarPage.title'),
    `
<header class="hero">
<p class="hero-eyebrow">${t(l, 'nav.brand')}</p>
<h1>${t(l, 'radarPage.h1')}</h1>
<p class="hero-subtitle">${t(l, 'radarPage.intro')}</p>
</header>
${roiHtml}
${acquisitionSection(l)}
<form id="radar-filters" class="radar-filters" method="get" action="${href(l, '/radar')}" aria-label="${escapeAttr(t(l, 'radarPage.filtersLabel'))}">
<label class="filter-field">${t(l, 'radarPage.cpvLabel')}
<select name="cpv">
<option value="">${t(l, 'home.signupExtra.cpvBoth')}</option>
<option value="72" selected>${t(l, 'home.signupExtra.cpvIt')}</option>
<option value="48">${t(l, 'home.signupExtra.cpvSoftware')}</option>
</select></label>
<label class="filter-field">${t(l, 'radarPage.windowLabel')}
<select name="window_months">
<option value="12">${t(l, 'radarPage.window12')}</option>
<option value="6">${t(l, 'radarPage.window6')}</option>
</select></label>
<label class="filter-field">${t(l, 'radarPage.buyerLabel')}
<input name="buyer" type="search" maxlength="80" placeholder="${escapeAttr(t(l, 'radarPage.buyerPlaceholder'))}"></label>
<label class="filter-field">${t(l, 'radarPage.regionLabel')}
<input name="region" type="text" maxlength="5" spellcheck="false" autocomplete="off" placeholder="${escapeAttr(t(l, 'radarPage.regionPlaceholder'))}"></label>
<button class="btn" type="submit">${t(l, 'radarPage.apply')}</button>
</form>
<p id="radar-status" class="table-count" role="status" aria-live="polite"></p>
<div id="radar-app"
 data-loading="${d('home.renewalTable.loading')}"
 data-empty="${d('home.renewalTable.empty')}"
 data-empty-opps="${d('home.renewalTable.empty')}"
 data-error="${d('home.renewalTable.error')}"
 data-retry="${d('home.renewalTable.retry')}"
 data-not-reported="${d('home.renewalTable.notReported')}"
 data-count-mid="${d('home.renewalTable.countMid')}"
 data-caption="${d('radarPage.renewalsTitle')}"
 data-h-contract="${d('home.renewalTable.headers.contract')}"
 data-h-buyer="${d('home.renewalTable.headers.buyer')}"
 data-h-holder="${d('home.renewalTable.headers.holder')}"
 data-h-value="${d('home.renewalTable.headers.value')}"
 data-h-end="${d('home.renewalTable.headers.end')}"
 data-estimated="${d('home.renewalTable.estimated')}"
 data-ext-until="${d('home.renewalTable.extensionUntil')}"
 data-ext-yes="${d('home.renewalTable.extensionYes')}"
 data-ext-max="${d('home.renewalTable.extensionMax')}"
 data-ext-none="${d('home.renewalTable.extensionNone')}"
 data-awards="${d('home.renewalTable.awards')}"
 data-more="${d('home.renewalTable.more')}"
 data-h-confidence="${d('home.renewalTable.headers.confidence')}"
 data-h-source="${d('home.renewalTable.headers.source')}"
 data-h-calculation="${d('home.renewalTable.headers.calculation')}"
 data-sig-duration="${d('home.renewalTable.signals.duration')}"
 data-sig-framework="${d('home.renewalTable.signals.framework')}"
 data-sig-recurrence="${d('home.renewalTable.signals.recurrence')}"
 data-conf-low="${d('home.renewalTable.confidence.low')}"
 data-conf-medium="${d('home.renewalTable.confidence.medium')}"
 data-conf-high="${d('home.renewalTable.confidence.high')}"
 data-o-title="${d('radarPage.oppHeaders.title')}"
 data-o-buyer="${d('radarPage.oppHeaders.buyer')}"
 data-o-cpv="${d('radarPage.oppHeaders.cpv')}"
 data-o-value="${d('radarPage.oppHeaders.value')}"
 data-o-published="${d('radarPage.oppHeaders.published')}"
 data-o-deadline="${d('radarPage.oppHeaders.deadline')}"
 data-o-region="${d('radarPage.oppHeaders.region')}"
 data-o-source="${d('radarPage.oppHeaders.source')}">
<section class="section" id="renovaciones">
<h2>${t(l, 'radarPage.renewalsTitle')}</h2>
<div id="radar-renewals" class="table-slot" aria-live="polite" aria-busy="true" data-state="loading"><p>${t(l, 'home.renewalTable.loading')}</p></div>
</section>
<section class="section" id="licitaciones">
<h2>${t(l, 'radarPage.opportunitiesTitle')}</h2>
<p>${t(l, 'radarPage.opportunitiesIntro')}</p>
<div id="radar-opportunities" class="table-slot" aria-live="polite" data-state="loading"></div>
</section>
</div>
<noscript><p>${t(l, 'radarPage.noscript')}</p></noscript>
<section class="section cta-section" id="alta">
<div class="split-cta">
<div class="cta-copy">
<h2>${t(l, 'home.ctaDemo.title')}</h2>
<p>${t(l, 'home.ctaDemo.body')}</p>
</div>
<div class="cta-form-shell">
${signupForm(l, coverage, { id: 'radar-signup', messageId: 'radar-message', source: 'radar', calendarUrl })}
</div>
</div>
</section>
${radarScript()}`,
    { config, path: href(l, '/radar'), description: t(l, 'radarPage.metaDescription') },
  );
}

/**
 * Register web discovery surfaces: bilingual human pages (English at root,
 * Spanish under `/es`), /docs (English, single-locale), /styles.css, /llms.txt,
 * /.well-known/mcp/server-card.json, /robots.txt, /sitemap.xml — all free —
 * plus the dev faucet (POST /v1/dev-faucet). Legacy `/en` URLs 301 to English.
 */
export function registerWeb(app: FastifyInstance, config: AppConfig, db?: Db): void {
  const demoStatus = (req: FastifyRequest) => (req.query as { demo?: string }).demo === 'success';
  // Creem adds subscription_id to the return URL only for plans.
  const checkoutReturn = (req: FastifyRequest): CheckoutReturn => {
    const q = req.query as { checkout?: string; subscription_id?: string };
    if (q.checkout !== 'success') return null;
    return q.subscription_id ? 'plan' : 'credits';
  };
  const notFound = (locale: LocaleCode) => renderWeb404(config, locale);
  const redirectLegacyEn = (req: FastifyRequest, reply: { redirect: (url: string, code: number) => unknown }) => {
    const raw = req.url ?? '/en';
    const qIndex = raw.indexOf('?');
    const path = qIndex === -1 ? raw : raw.slice(0, qIndex);
    const query = qIndex === -1 ? '' : raw.slice(qIndex);
    const target = path === '/en' || path === '/en/' ? '/' : path.replace(/^\/en(?=\/|$)/, '') || '/';
    return reply.redirect(`${target}${query}`, 301);
  };

  app.get('/api', async (_req, reply) => reply.redirect('/docs', 301));
  app.get('/api/', async (_req, reply) => reply.redirect('/docs', 301));
  registerMediaRoutes(app);

  app.get('/', async (req, reply) => {
    const preview = await loadEarlyAccessPreviewRows(db);
    const mcpEndpoint = absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp') || 'https://api.eutendersai.com/mcp';
    const body = renderEarlyAccessBody({
      locale: 'en',
      demoStatus: demoStatus(req),
      checkoutBanner: checkoutReturnNotice('en', checkoutReturn(req)),
      rows: preview.rows,
      live: preview.live,
      mcpEndpoint,
    });
    const html = page('en', 'EU Public IT Renewal Radar', body, {
      config,
      path: '/',
      bodyClass: 'early-access-landing',
      description:
        'Renewal radar for European software and IT teams (CPV 48 and 72). Start a 14-day trial with no card: 25 API calls and the weekly medium/high radar email.',
    });
    return reply.type('text/html; charset=utf-8').send(html);
  });
  app.get('/es', async (req, reply) => {
    const preview = await loadEarlyAccessPreviewRows(db);
    const mcpEndpoint = absoluteUrl(config.apiBaseUrl ?? config.baseUrl, '/mcp') || 'https://api.eutendersai.com/mcp';
    const body = renderEarlyAccessBody({
      locale: 'es',
      demoStatus: demoStatus(req),
      checkoutBanner: checkoutReturnNotice('es', checkoutReturn(req)),
      rows: preview.rows,
      live: preview.live,
      mcpEndpoint,
    });
    const html = page('es', 'Radar de renovaciones IT', body, {
      config,
      path: '/es',
      bodyClass: 'early-access-landing',
      description:
        'Radar de renovaciones para equipos de software e IT (CPV 48 y 72). Empieza un trial de 14 días sin tarjeta: 25 consultas y el email semanal medium/high.',
    });
    return reply.type('text/html; charset=utf-8').send(html);
  });
  app.get('/es/', async (req, reply) => {
    const qIndex = (req.url ?? '').indexOf('?');
    const query = qIndex === -1 ? '' : (req.url ?? '').slice(qIndex);
    return reply.redirect(`/es${query}`, 301);
  });
  app.get('/styles.css', async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('text/css; charset=utf-8').send(HUMAN_CSS),
  );
  app.get('/favicon.ico', async (_req, reply) => reply.code(204).send());
  app.get('/docs', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(docsPage(config, await liveOffer(config, 'en', db))),
  );
  app.get('/use-cases', async (_req, reply) => reply.redirect('/', 302));
  app.get('/es/use-cases', async (_req, reply) => reply.redirect('/es', 302));
  app.get('/use-cases/:slug', async (req, reply) => {
    const slug = (req.params as { slug: string }).slug;
    const html = useCasePage(config, 'en', slug);
    if (!html) return reply.code(404).type('text/html; charset=utf-8').send(notFound('en'));
    return reply.type('text/html; charset=utf-8').send(html);
  });
  app.get('/es/use-cases/:slug', async (req, reply) => {
    const slug = (req.params as { slug: string }).slug;
    const html = useCasePage(config, 'es', slug);
    if (!html) return reply.code(404).type('text/html; charset=utf-8').send(notFound('es'));
    return reply.type('text/html; charset=utf-8').send(html);
  });
  app.get('/data', async (_req, reply) => reply.redirect('/', 302));
  app.get('/es/data', async (_req, reply) => reply.redirect('/es', 302));
  app.get('/data/spain', async (_req, reply) => reply.type('text/html; charset=utf-8').send(dataPage(config, 'en', 'spain')));
  app.get('/es/data/spain', async (_req, reply) => reply.type('text/html; charset=utf-8').send(dataPage(config, 'es', 'spain')));
  app.get('/data/eu', async (_req, reply) => reply.type('text/html; charset=utf-8').send(dataPage(config, 'en', 'eu')));
  app.get('/es/data/eu', async (_req, reply) => reply.type('text/html; charset=utf-8').send(dataPage(config, 'es', 'eu')));
  for (const slug of TRUST_SLUGS) {
    app.get(`/${slug}`, async (_req, reply) => {
      const extra = slug === 'status' ? await statusFactsHtml('en', config, db) : '';
      const coverage = await liveOffer(config, 'en', db);
      return reply.type('text/html; charset=utf-8').send(trustPage(config, 'en', slug, extra, coverage));
    });
    app.get(`/es/${slug}`, async (_req, reply) => {
      const extra = slug === 'status' ? await statusFactsHtml('es', config, db) : '';
      const coverage = await liveOffer(config, 'es', db);
      return reply.type('text/html; charset=utf-8').send(trustPage(config, 'es', slug, extra, coverage));
    });
  }
  app.get('/pricing', async (req, reply) =>
    reply.type('text/html; charset=utf-8').send(pricingPage(config, 'en', chosenPlan(req), chosenInterval(req), await liveOffer(config, 'en', db))),
  );
  app.get('/es/pricing', async (req, reply) =>
    reply.type('text/html; charset=utf-8').send(pricingPage(config, 'es', chosenPlan(req), chosenInterval(req), await liveOffer(config, 'es', db))),
  );
  app.get('/radar', async (_req, reply) => reply.redirect('/', 302));
  app.get('/es/radar', async (_req, reply) => reply.redirect('/es', 302));
  app.get('/developers', async (_req, reply) => reply.redirect('/', 302));
  app.get('/es/developers', async (_req, reply) => reply.redirect('/es', 302));
  app.get('/en', redirectLegacyEn);
  app.get('/en/', redirectLegacyEn);
  app.get('/en/*', redirectLegacyEn);
  app.get('/glossary', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(glossaryPage(config, 'en')),
  );
  app.get('/es/glossary', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(glossaryPage(config, 'es')),
  );
  app.get('/guides/prioritize-public-it-renewals', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(guidePrioritizePage(config, 'en')),
  );
  app.get('/es/guides/prioritize-public-it-renewals', async (_req, reply) =>
    reply.type('text/html; charset=utf-8').send(guidePrioritizePage(config, 'es')),
  );
  app.get('/llms.txt', async (_req, reply) => reply.type('text/plain; charset=utf-8').send(llmsTxt(config, await liveOffer(config, 'en', db))));
  app.get('/llms-full.txt', async (_req, reply) =>
    reply.type('text/plain; charset=utf-8').send(llmsFullTxt(config, await liveOffer(config, 'en', db))),
  );
  app.get('/robots.txt', async (_req, reply) =>
    reply.type('text/plain; charset=utf-8').send(robotsTxt(config)),
  );
  app.get('/.well-known/security.txt', async (_req, reply) =>
    reply.type('text/plain; charset=utf-8').send(securityTxt(config)),
  );
  app.get('/og.png', async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('image/png').send(OG_PNG),
  );
  app.get(OG_VARIANT_PATHS.home, async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('image/png').send(OG_HOME_PNG),
  );
  app.get(OG_VARIANT_PATHS.pricing, async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('image/png').send(OG_PRICING_PNG),
  );
  app.get(OG_VARIANT_PATHS.radar, async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('image/png').send(OG_RADAR_PNG),
  );
  app.get('/logo.png', async (_req, reply) =>
    reply.header('Cache-Control', STATIC_ASSET_CACHE).type('image/png').send(LOGO_PNG),
  );
  app.get('/sitemap.xml', async (_req, reply) =>
    reply.type('application/xml; charset=utf-8').send(sitemapXml(config)),
  );
  app.get('/.well-known/mcp/server-card.json', async (_req, reply) =>
    reply.type('application/json; charset=utf-8').send(serverCard(config)),
  );
  registerDevFaucet(app, config);
}
