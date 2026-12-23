// Locale dictionary contract for the bilingual public web (SDD change
// bilingual-es-en-ux-refresh, slice S1). Every human-facing string of the
// public site lives in src/web/locales/{en,es}.ts; src/web/i18n.ts resolves
// them with hard failure on missing keys (spec R2 — no silent English leak).
//
// Placeholders are {var} tokens substituted by t(). Mandated set:
//   {creemPrice}   — configured Creem monthly price in EUR ("49.50" -> "€49.50")
//   {researchPrice}— config.researchPriceUsd ("0.50" -> "$0.50")
//   {mcpEndpoint}  — absolute URL of the MCP endpoint
// Additional vars used by embedded copy: {email}, {year}, {paymentsMode}.
//
// Dictionaries are self-contained: the EN dict writes bare /… hrefs for human
// pages (English is the default). The ES dict prefixes human pages with /es.
// Dev-surface links (/docs, /v1/*, /mcp, /llms.txt, /openapi.json, …) stay bare
// on both locales.

export type LocaleCode = 'es' | 'en';

export type UseCaseSlug =
  | 'tender-intelligence'
  | 'company-research'
  | 'buyer-intelligence'
  | 'renewals-forecasting';

export type TrustPageSlug = 'about' | 'methodology' | 'security' | 'privacy' | 'terms' | 'status';

export interface UseCaseDetailDict {
  title: string;
  metaTitle: string;
  metaDescription: string;
  problem: string;
  tools: string;
  honestNote: string;
}

export interface TrustPageDict {
  title: string;
  metaTitle: string;
  metaDescription: string;
  body: string;
}

export interface FaqItemDict {
  question: string;
  answer: string;
}

export interface Locale {
  nav: {
    skipToContent: string;
    navLabel: string;
    brand: string;
    home: string;
    useCases: string;
    coverageAndMethodology: string;
    pricing: string;
    docs: string;
    mcp: string;
    radar: string;
    developers: string;
    toggleMenu: string;
    requestDemo: string;
  };
  home: {
    title: string;
    metaDescription: string;
    heroEyebrow: string;
    heroEyebrowTag: string;
    heroTitle: string;
    heroSubtitle: string;
    heroCtas: { demo: string; sample: string };
    heroCaption: string;
    checkoutReturn: {
      planTitle: string;
      planBody: string;
      planCta: string;
      creditsTitle: string;
      creditsBody: string;
      creditsCta: string;
      help: string;
    };
    evidenceCard: {
      aria: string;
      title: string;
      stamp: string;
      loading: string;
      empty: string;
      error: string;
      retry: string;
      notReported: string;
      sourceStamp: string;
      upstream: string;
    };
    renewalTable: {
      title: string;
      intro: string;
      methodologySummary: string;
      methodologyDetails: string;
      loading: string;
      empty: string;
      emptyCta: string;
      lastIngestion: string;
      lastIngestionUnknown: string;
      coverageLine: string;
      historicalLabel: string;
      historicalTitle: string;
      historicalBuyer: string;
      historicalHolder: string;
      historicalValue: string;
      historicalWindow: string;
      historicalNote: string;
      error: string;
      retry: string;
      sampleNote: string;
      notReported: string;
      openRadar: string;
      countMid: string;
      estimated: string;
      extensionUntil: string;
      extensionYes: string;
      extensionMax: string;
      extensionNone: string;
      awards: string;
      more: string;
      headers: {
        contract: string;
        buyer: string;
        holder: string;
        value: string;
        window: string;
        confidence: string;
        source: string;
        calculation: string;
        end: string;
      };
      signals: { duration: string; framework: string; recurrence: string };
      confidence: { low: string; medium: string; high: string };
    };
    evidencePromise: { title: string; body: string };
    plansIntro: { title: string; body: string };
    signupExtra: {
      cpvLabel: string;
      regionLabel: string;
      cpvIt: string;
      cpvSoftware: string;
      cpvBoth: string;
      regionPlaceholder: string;
      regionAny: string;
      regionGroupSpain: string;
      regionGroupEu: string;
      regionNote: string;
      successOutside: string;
      pending: string;
      error: string;
      emailError: string;
      regionError: string;
      networkError: string;
      rateLimitError: string;
    };
    builtOn: string;
    trustStrip: {
      eu: { kicker: string; label: string };
      es: { kicker: string; label: string; labelActive: string; labelSoon: string };
      dates: { kicker: string; label: string };
      openSource: { kicker: string; label: string };
      status: { kicker: string; label: string };
    };
    ctaDemo: {
      title: string;
      body: string;
      privacyLine: string;
      emailLabel: string;
      emailPlaceholder: string;
      submit: string;
      success: string;
      successDetail: string;
      noscript: string;
    };
    usecases: {
      title: string;
      cards: Record<UseCaseSlug, { title: string; desc: string }>;
    };
    pricing: {
      title: string;
      introCreem: string;
      intro: string;
      cards: {
        monthly: { plan: string; amountN: string; amountU: string; desc: string; tag: string };
        research: { plan: string; amountN: string; amountU: string; desc: string; tag: string };
        core: { plan: string; amountN: string; amountU: string; desc: string; tag: string };
        credits: { plan: string; amountN: string; amountU: string; desc: string; tag: string };
      };
      note: string;
    };
    coverage: { title: string; body: string; dataLinks: string };
    developers: { title: string; body: string };
    faq: {
      title: string;
      items: {
        whatRelicitaDoes: FaqItemDict;
        renewalSignal: FaqItemDict;
        tedVsPlacsp: FaqItemDict;
        confidenceHonesty: FaqItemDict;
        accountSubscription: FaqItemDict & { answerCreem: string };
        creditsAndKeys: FaqItemDict;
        usdcWallet: FaqItemDict;
        demoRetention: FaqItemDict;
      };
    };
    connect: { title: string; body: string; docsLink: string; sampleLink: string };
    heroVisual: {
      aria: string;
      axisStart: string;
      axisMid: string;
      axisWindow: string;
      axisTender: string;
      windowLabel: string;
      frameworkLabel: string;
    };
    workflow: {
      kicker: string;
      title: string;
      intro: string;
      steps: [
        { num: string; title: string; body: string },
        { num: string; title: string; body: string },
        { num: string; title: string; body: string },
      ];
    };
    apiGateway: {
      kicker: string;
      title: string;
      body: string;
      primaryCta: string;
      secondaryCta: string;
      mcpLabel: string;
      endpointsLabel: string;
    };
    apiInline: string;
    stickyAlta: string;
  };
  usecases: {
    title: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    freeTitle: string;
    freeBody: string;
    detail: { toolsTitle: string; exampleTitle: string; honestyTitle: string; allUseCases: string };
  };
  usecaseDetail: Record<UseCaseSlug, UseCaseDetailDict>;
  data: {
    overview: {
      h1: string;
      metaTitle: string;
      metaDescription: string;
      intro: string;
      bullets: [string, string, string, string];
      detail: string;
      accessTitle: string;
      accessBody: string;
    };
    spain: {
      h1: string;
      metaTitle: string;
      metaDescription: string;
      intro: string;
      bullets: [string, string, string];
      detail: string;
      overviewLink: string;
    };
    eu: {
      h1: string;
      metaTitle: string;
      metaDescription: string;
      intro: string;
      bullets: [string, string, string];
      detail: string;
      overviewLink: string;
    };
  };
  pricing: {
    title: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    priceTable: { endpointHeader: string; priceHeader: string; freeTag: string };
    demoFreeNote: string;
    creditsTitle: string;
    creditsIntroCreem: string;
    creditsIntro: string;
    bundles: { bundleHeader: string; priceHeader: string };
    twoRails: string;
    monthlyTitle: string;
    monthlyBody: string;
    buyLine: string;
    creditPack: {
      emailLabel: string;
      emailPlaceholder: string;
      amountLabel: string;
      option5: string;
      option10: string;
      option25: string;
      submit: string;
      pending: string;
      success: string;
      error: string;
      unavailable: string;
      note: string;
    };
    howPaymentTitle: string;
    steps: [string, string, string, string];
  };
  trust: Record<TrustPageSlug, TrustPageDict>;
  notFound: { title: string; heading: string };
  footer: {
    desc: string;
    product: string;
    company: string;
    contact: string;
    useCases: string;
    pricing: string;
    docs: string;
    mcp: string;
    coverageAndMethodology: string;
    methodology: string;
    security: string;
    privacy: string;
    terms: string;
    status: string;
    github: string;
    tenderIntelligence: string;
    provenance: string;
    copyright: string;
    backToLicita: string;
    about: string;
    disclaimer: string;
  };
  jsonLd: { description: string };
  plans: {
    vat: string;
    vatLanding: string;
    vatSuffix: string;
    billingMonthly: string;
    billingAnnual: string;
    saveBadge: string;
    periodAnnual: string;
    free: PlanCopy;
    radar: PlanCopy;
    pro: PlanCopy;
    team: PlanCopy;
    interestCta: string;
    payCta: string;
    intervalLabel: string;
    monthlyRadar: string;
    annualRadar: string;
    monthlyPro: string;
    annualPro: string;
    chosenFree: string;
    chosenRadar: string;
    chosenPro: string;
    chosenTeam: string;
    interestSuccess: string;
    payRadarMonthly: string;
    payRadarAnnual: string;
    payProMonthly: string;
    payProAnnual: string;
    payTeamMonthly: string;
    checkoutNoscript: string;
  };
  consent: {
    title: string;
    body: string;
    accept: string;
    reject: string;
    settings: string;
  };
  roi: {
    title: string;
    lead: string;
    empty: string;
    value: string;
    country: string;
    window: string;
    price: string;
    priceValue: string;
  };
  acquisition: {
    title: string;
    expireTitle: string;
    expireBody: string;
    competitorsTitle: string;
    competitorsBody: string;
    bidsTitle: string;
    bidsBody: string;
  };
  calendar: {
    offer: string;
    cta: string;
  };
  radarPage: {
    title: string;
    metaDescription: string;
    h1: string;
    intro: string;
    filtersLabel: string;
    cpvLabel: string;
    windowLabel: string;
    window6: string;
    window12: string;
    buyerLabel: string;
    buyerPlaceholder: string;
    regionLabel: string;
    regionPlaceholder: string;
    apply: string;
    renewalsTitle: string;
    opportunitiesTitle: string;
    opportunitiesIntro: string;
    oppHeaders: {
      title: string;
      buyer: string;
      cpv: string;
      value: string;
      published: string;
      deadline: string;
      region: string;
      source: string;
    };
    noscript: string;
  };
  developersPage: {
    title: string;
    metaDescription: string;
    h1: string;
    intro: string;
    docsCta: string;
    mcpCta: string;
    ladderTitle: string;
  };
  glossary: {
    title: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    body: string;
  };
  guidePrioritize: {
    title: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    body: string;
  };
}

export interface PlanCopy {
  name: string;
  price: string;
  period: string;
  desc: string;
  cta: string;
}