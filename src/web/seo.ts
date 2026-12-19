// Public-page structured data. Organization carries the brand only: no
// founder, email, telephone or postal address (those are personal data of
// the operator and stay off the schema graph).

import { absoluteUrl, type AppConfig } from '../config.js';
import { PUBLIC_PLAN_EUR } from '../domain/public-plans.js';
import { href, t, type LocaleCode } from './i18n.js';

export const SITE_DESCRIPTION =
  'EU Tenders AI shows European software, IT and cyber SMEs which public contracts will be re-tendered. Renewal radar for software and IT (CPV 48 and 72). TED covers the EU above threshold. Below-threshold coverage follows the live index.';

export const OG_IMAGE_PATH = '/og.png';
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Square Organization logo — distinct from the 1200×630 social card. */
export const LOGO_IMAGE_PATH = '/logo.png';
export const LOGO_IMAGE_WIDTH = 512;
export const LOGO_IMAGE_HEIGHT = 512;

/** Public profiles only — never personal socials of the operator. */
export const ORGANIZATION_SAME_AS = [
  'https://github.com/gastonrey/licita-app',
  'https://glama.ai/mcp/servers/gastonrey/licita-app',
] as const;

/**
 * Sitemap lastmod (YYYY-MM-DD). Prefer BUILD_TIME / SOURCE_DATE_EPOCH when a
 * deploy stamps them; otherwise the process start date. Stable within a process.
 */
export const SITEMAP_LASTMOD: string = (() => {
  const stamped = process.env.BUILD_TIME || process.env.SOURCE_DATE_EPOCH;
  if (stamped) {
    const ms = /^\d+$/.test(stamped) ? Number(stamped) * (stamped.length <= 10 ? 1000 : 1) : Date.parse(stamped);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
})();

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function jsonLdScript(graph: Record<string, unknown>[]): string {
  return `<script type="application/ld+json">\n${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2)}\n</script>`;
}

/** Brand entity shared by every indexable page. No personal data. */
export function organizationLd(config: AppConfig, locale: LocaleCode): Record<string, unknown> {
  return {
    '@type': 'Organization',
    name: 'EU Tenders AI',
    url: absoluteUrl(config.baseUrl, '/'),
    logo: absoluteUrl(config.baseUrl, LOGO_IMAGE_PATH),
    description: t(locale, 'jsonLd.description'),
    sameAs: [...ORGANIZATION_SAME_AS],
  };
}

export type BreadcrumbCrumb = { name: string; path: string };

/** Nested-route trail for crawlers. Home itself does not emit this. */
export function breadcrumbLd(config: AppConfig, crumbs: BreadcrumbCrumb[]): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: stripHtml(crumb.name),
      item: absoluteUrl(config.baseUrl, crumb.path),
    })),
  };
}

export type HowToStep = { name: string; text: string };

/** HowTo for the visible three-step decision workflow (HTML stripped). */
export function howToLd(name: string, description: string, steps: HowToStep[]): Record<string, unknown> {
  return {
    '@type': 'HowTo',
    name: stripHtml(name),
    description: stripHtml(description),
    step: steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: stripHtml(step.name),
      text: stripHtml(step.text),
    })),
  };
}

export function websiteLd(
  config: AppConfig,
  locale: LocaleCode,
  path: string,
  description: string,
): Record<string, unknown> {
  return {
    '@type': ['WebSite', 'SoftwareApplication'],
    name: 'EU Tenders AI',
    url: absoluteUrl(config.baseUrl, path),
    inLanguage: locale,
    description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
  };
}

export function faqLd(items: Array<{ question: string; answer: string }>): Record<string, unknown> {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: stripHtml(item.question),
      acceptedAnswer: {
        '@type': 'Answer',
        text: stripHtml(item.answer),
      },
    })),
  };
}

/** Product + Offers for the four public plans. Prices are the EUR catalog, not the legacy cents field. */
export function pricingProductLd(config: AppConfig, locale: LocaleCode): Record<string, unknown> {
  const url = absoluteUrl(config.baseUrl, href(locale, '/pricing'));
  const offers: Array<{ name: string; price: number; description: string }> = [
    { name: t(locale, 'plans.free.name'), price: PUBLIC_PLAN_EUR.free, description: t(locale, 'plans.free.desc') },
    { name: t(locale, 'plans.radar.name'), price: PUBLIC_PLAN_EUR.radarMonthly, description: t(locale, 'plans.radar.desc') },
    { name: t(locale, 'plans.pro.name'), price: PUBLIC_PLAN_EUR.proMonthly, description: t(locale, 'plans.pro.desc') },
    { name: t(locale, 'plans.team.name'), price: PUBLIC_PLAN_EUR.teamMonthly, description: t(locale, 'plans.team.desc') },
  ];
  return {
    '@type': 'Product',
    name: 'EU Tenders AI',
    description: t(locale, 'pricing.metaDescription'),
    brand: { '@type': 'Brand', name: 'EU Tenders AI' },
    offers: offers.map((offer) => {
      const price = String(offer.price);
      const listed = {
        '@type': 'Offer',
        name: offer.name,
        price,
        priceCurrency: 'EUR',
        url,
        availability: 'https://schema.org/InStock',
        description: stripHtml(offer.description),
      };
      if (offer.price === 0) return listed;
      return {
        ...listed,
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price,
          priceCurrency: 'EUR',
          valueAddedTaxIncluded: false,
        },
      };
    }),
  };
}
