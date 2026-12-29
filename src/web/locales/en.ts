// English dictionary — current pages.ts copy moved VERBATIM (SDD slice S1,
// spec N1 byte fidelity). No rewording: every string was lifted byte-for-byte
// from src/web/pages.ts (nav/footer/shell copy, homepage, use-cases + detail,
// data pages, pricing page, trust pages, 404, JSON-LD description). The only
// transformations are mechanical and auditable:
//   - runtime values became {var} placeholders ({creemPrice}, {researchPrice},
//     {mcpEndpoint}, {email}, {year}, {paymentsMode});
//   - human-page links are unprefixed (English is the default locale);
//     dev-surface links (/docs, /v1/*, /mcp, /llms.txt, /openapi.json,
//     /styles.css, /sitemap.xml) stay bare on purpose.
import type { Locale } from './types.js';

export const en: Locale = {
  nav: {
    skipToContent: 'Skip to content',
    navLabel: 'Primary',
    brand: 'EU Tenders AI',
    home: 'Home',
    useCases: 'Use cases',
    coverageAndMethodology: 'Coverage & methodology',
    pricing: 'Pricing',
    docs: 'Docs',
    mcp: 'MCP',
    radar: 'Radar',
    developers: 'Developers',
    toggleMenu: 'Toggle menu',
    requestDemo: 'Start free',
  },
  home: {
    title: 'Public software contracts before re-tender',
    metaDescription:
      'Renewal radar for software and IT (CPV 48 and 72). TED covers the EU above threshold. Below-threshold national coverage follows the live index. Start free.',
    heroEyebrow: 'European software, IT and cyber SMEs',
    heroEyebrowTag: 'Evidence, not a guess',
    heroTitle: 'Prepare for re\u2011tender before the notice is published',
    heroSubtitle:
      'EU Tenders AI tells European software, IT and cyber SMEs which public contracts will be re-tendered, who holds them today and when to move. {coverage}',
    heroCtas: { demo: 'Start free', sample: 'See the radar (sample)' },
    heroCaption:
      'Weekly email radar in about two minutes. No card. The table is a real sample of the index, not an illustration.',
    checkoutReturn: {
      planTitle: 'Thank you. We are activating your plan',
      planBody:
        'You will get a confirmation at the email you used at checkout, and the weekly radar will arrive there too. You do not need to set anything up.',
      planCta: 'See the radar',
      creditsTitle: 'Thank you. We are adding your credits',
      creditsBody:
        'If this is your first purchase, your API key is on its way to the email you used at checkout. Otherwise, keep using the key you have. Check your balance with <code>GET /v1/billing</code>.',
      creditsCta: 'Read the docs',
      help: 'Nothing after 10 minutes? Write to <a href="mailto:{email}">{email}</a>.',
    },
    evidenceCard: {
      aria: 'One labeled row from the live index',
      title: 'One labeled row from the live index',
      stamp: 'Provenance',
      loading: 'Loading…',
      empty: 'The index has no sample row right now. No data was invented.',
      error: 'The sample row could not be loaded.',
      retry: 'Retry',
      notReported: 'Not reported',
      sourceStamp: 'Index sample status',
      upstream: 'Open the source',
    },
    renewalTable: {
      title: 'Contracts ending in 6 to 12 months',
      intro: 'Who holds them today, and for how much, with the evidence behind each renewal signal.',
      methodologySummary: 'How we calculate it',
      methodologyDetails:
        'These are software and IT contracts (CPV 48 and 72) that end in 6 to 12 months, nearest first, with one row per procedure. Contracts under €15,000 or shorter than 6 months are left out when the source says so. An end date marked Estimated is calculated from the contract duration or, for a framework, the 48-month limit. When the source says a contract can be extended, we show it under the end date; the latest possible date is calculated, and shown only when the notice states the length. If nothing is shown, the source did not report it. Confidence is high, medium or low; low is an estimate from thin evidence, not a probability. If a value was not in the source, or was zero or negative, the cell says Not reported. A framework amount is a ceiling.',
      loading: 'Loading the index sample…',
      empty:
        'The index has no software or IT renewal signals in this window right now. No rows were invented.',
      emptyCta: 'Get the radar when signals appear for your CPV',
      lastIngestion: 'Last ingestion: {date}',
      lastIngestionUnknown: 'Last ingestion: Not reported',
      coverageLine: '{coverage}',
      historicalLabel: 'Labeled historical example (not a live signal)',
      historicalTitle: 'RETECH digital-twin acceleration programme (CPV 72000000)',
      historicalBuyer: 'Junta de Comunidades de Castilla-La Mancha',
      historicalHolder: 'BTO Consultora Digital, S.L.',
      historicalValue: 'EUR 2,890,021.62',
      historicalWindow: 'Award published 14 Oct 2024',
      historicalNote:
        'TED notice 618052-2024 — a real award on ted.europa.eu. It shows the anatomy of a row; it is not a re-tender prediction.',
      error: 'The index sample could not be loaded.',
      retry: 'Retry',
      sampleNote: 'Public sample, up to 8 rows. The paid radar is the full list for your CPV and region.',
      notReported: 'Not reported',
      openRadar: 'Open the radar with filters',
      countMid: 'of',
      estimated: 'Estimated',
      extensionUntil: 'Can be extended until',
      extensionYes: 'Can be extended',
      extensionMax: 'max.',
      extensionNone: 'No extensions',
      awards: 'awards in this procedure',
      more: 'more',
      headers: {
        contract: 'Contract',
        buyer: 'Buyer',
        holder: 'Held by',
        value: 'Amount',
        window: 'Window',
        end: 'Contract end',
        confidence: 'Confidence',
        source: 'Source',
        calculation: 'Calculation',
      },
      signals: {
        duration: 'Contract end',
        framework: 'Framework end',
        recurrence: 'Award pattern',
      },
      confidence: { low: 'Low · estimate', medium: 'Medium', high: 'High' },
    },
    evidencePromise: {
      title: 'Provenance: every alert cites its source and its calculation',
      body: 'Each row names its source — TED, PLACSP or a national below-threshold portal — and the rule stored with the signal (end date, framework cap, or the gap between past awards). There is no generated text and no score we cannot show. Unknown dates stay Not reported. Where the source publishes a link, you can open the upstream notice.',
    },
    plansIntro: {
      title: 'Plans',
      body: 'Prices exclude VAT. Pay-per-call API access stays available for developers, on its own page.',
    },
    signupExtra: {
      cpvLabel: 'CPV you sell',
      regionLabel: 'Region or country (optional)',
      cpvIt: '72 — IT services, including cybersecurity',
      cpvSoftware: '48 — software packages',
      cpvBoth: '48 and 72',
      regionPlaceholder: 'ES61',
      regionAny: 'Any region or country in the EU',
      regionGroupSpain: 'Spain — regions',
      regionGroupEu: 'Rest of the EU — countries',
      regionNote: '{coverage} Choose a region or country for your radar.',
      successOutside: 'Done. We saved {email} for the weekly radar (CPV {cpv}, {region}). Next expected send: {date}.',
      pending: 'Saving your email…',
      error: 'Check the email and try again.',
      emailError: 'Enter a valid work email.',
      regionError: 'Choose a NUTS region from the list.',
      networkError: 'No connection to the server. Please try again.',
      rateLimitError: 'Too many requests. Wait a minute and try again.',
    },
    builtOn: 'Built on primary sources',
    trustStrip: {
      eu: { kicker: 'EU — TED', label: 'Tenders Electronic Daily' },
      es: {
        kicker: 'ES — PLACSP',
        label: 'Spain contracts',
        labelActive: 'Active',
        labelSoon: 'Coming soon',
      },
      dates: { kicker: 'Dates', label: 'Not reported when unknown' },
      openSource: { kicker: 'Open source', label: 'MIT — auditable' },
      status: { kicker: 'Status', label: 'Last ingestion' },
    },
    ctaDemo: {
      title: 'Get your weekly radar',
      body: 'A weekly summary of 5 renewals for your CPV and region. No card.',
      privacyLine:
        'We keep the email while the request is new; after contact it is purged within 180 days. <a href="/privacy">Privacy</a>.',
      emailLabel: 'Work email',
      emailPlaceholder: 'name@company.com',
      submit: 'Get my weekly radar',
      success: 'Signup received. We will follow up by email; no meeting was booked and no card was charged.',
      successDetail:
        'Done. We saved {email} for the weekly radar (CPV {cpv}). Next expected send: {date}.',
      noscript: 'Email <a href="mailto:{email}">{email}</a> to start the free radar.',
    },
    usecases: {
      title: 'Use cases',
      cards: {
        'tender-intelligence': {
          title: 'Tender intelligence',
          desc: 'Find recent tenders and who won, with provenance.',
        },
        'company-research': {
          title: 'Company research',
          desc: 'Track record and live matching opportunities.',
        },
        'buyer-intelligence': {
          title: 'Buyer intelligence',
          desc: 'Activity, supplier concentration, recurrence.',
        },
        'renewals-forecasting': {
          title: 'Renewals forecasting',
          desc: 'Which contracts will be re-tendered, with evidence.',
        },
      },
    },
    pricing: {
      title: 'Pricing',
      introCreem:
        'Pay per call by card — no signup, machine-to-machine. Buy prepaid credit packs via Creem (Merchant of Record) or subscribe to Radar. Start at <a href="/v1/pricing">GET /v1/pricing</a> for the full ladder.',
      intro:
        'Pay per call by card — no subscriptions, no signup, machine-to-machine. Buy prepaid credit packs with Creem. Start at <a href="/v1/pricing">GET /v1/pricing</a> for the full ladder.',
      cards: {
        monthly: {
          plan: 'Monthly plan',
          amountN: '€{creemPrice}',
          amountU: 'per month',
          desc: 'Monthly Radar subscription (weekly email and tools for people); the account stays active for the paid period. API calls use separately purchased prepaid credit packs paid by card. Creem handles payment; EU Tenders AI never sees a card number.',
          tag: 'POST /v1/creem/checkout',
        },
        research: {
          plan: 'Research brief',
          amountN: '${researchPrice}',
          amountU: 'per call',
          desc: 'One paid call turns a topic into a deterministic, evidence-backed research brief. NO LLM, fully auditable.',
          tag: 'POST /v1/research',
        },
        core: {
          plan: 'Core endpoints',
          amountN: 'from $0.02',
          amountU: 'per call',
          desc: 'Contract data, renewals signals, buyer and supplier profiles — every row carries provenance.',
          tag: 'GET /v1/search',
        },
        credits: {
          plan: 'Credits',
          amountN: '$5–$25',
          amountU: 'packs',
          desc: 'Prepaid credits in $5–$25 packs paid by card through Creem. No subscription; every API call debits your balance.',
          tag: 'Prepaid',
        },
      },
      note: 'Transparent per-call pricing — see the full ladder at <a href="/v1/pricing">GET /v1/pricing</a>.',
    },
    coverage: {
      title: 'Coverage & methodology',
      body: '{coverage} See <a href="/data">source scope and methodology</a> for enabled sources, date ranges and last successful ingestion. Every finding carries a source reference and upstream link where known.',
      dataLinks:
        '<a href="/data/spain">Spain (PLACSP)</a> · <a href="/data/eu">EU (TED)</a> · <a href="/data">Data overview</a> · <a href="/glossary">Glossary</a> · <a href="/guides/prioritize-public-it-renewals">How to prioritize IT renewals</a>',
    },
    developers: {
      title: 'For developers',
      body: 'Priced REST + Streamable-HTTP MCP. Start at <a href="/llms.txt">/llms.txt</a> → <a href="/openapi.json">/openapi.json</a> → <a href="/v1/pricing">/v1/pricing</a>.',
    },
    faq: {
      title: 'FAQ',
      items: {
        whatRelicitaDoes: {
          question: 'What does EU Tenders AI help me decide?',
          answer:
            'Where to focus next: which software and cybersecurity public contracts are approaching re-tender, who holds them today, and when the preparation window is still open — with the evidence behind each row.',
        },
        renewalSignal: {
          question: 'What is a renewal signal?',
          answer:
            'A deterministic heuristic over historical awards and contract dates (duration end, framework ceiling, or buyer award cadence). It is an evidence-backed window to prepare — not an official tender publication date.',
        },
        tedVsPlacsp: {
          question: 'What sources does the renewal radar use?',
          answer:
            '{coverage} Live counts, indexed ranges and last ingestion are on <a href="/status">status</a>. Each row names its source and links upstream when the notice URL is known.',
        },
        confidenceHonesty: {
          question: 'Is confidence a probability?',
          answer:
            'No. Confidence is evidence strength (<code>low</code>, <code>medium</code>, or <code>high</code>), never a calibrated probability. Unknown source values stay null / Not reported — EU Tenders AI does not invent dates, amounts, or winners.',
        },
        accountSubscription: {
          question: 'Do I need an account or subscription?',
          answerCreem:
            'No signup needed for pay-per-call. Buy a prepaid credit pack with card via <code>POST /v1/creem/checkout</code> — your API key is emailed after payment, marked <code>kind=creem</code>, and every call debits your balance. Prefer a plan? Radar/Pro/Team subscriptions are also paid via Creem and are independent of API credits.',
          answer: 'No. EU Tenders AI is pay-per-call — no signup, no seats, no subscriptions.',
        },
        creditsAndKeys: {
          question: 'How do credits or client keys work?',
          answer:
            'Buy prepaid credits in $5, $10 or $25 packs by card through Creem (<code>POST /v1/creem/checkout</code> with your email and pack). After payment you receive an API key by email; send it as the <code>x-client-key</code> header on every priced call to pay from your balance. Check your balance with <code>GET /v1/billing</code>. Keep the key safe — it is the only identifier of your balance, and if it is lost the balance cannot currently be recovered.',
        },
        usdcWallet: {
          question: 'Can I pay without crypto or a wallet?',
          answer:
            'Yes. Every payment — subscriptions and prepaid API credit packs — is made by card through Creem (Merchant of Record); EU Tenders AI never sees or stores your card number. No crypto or wallet is needed.',
        },
        demoRetention: {
          question: 'How long do you keep demo emails?',
          answer:
            'Demo emails are kept while the request is new; once a lead advances to contacted, used, paid or lost it is purged after <strong>180 days</strong>.',
        },
      },
    },
    connect: {
      title: 'Connectable right now.',
      body: 'Point an MCP client at <code>{mcpEndpoint}</code> and try the free demo before paying.',
      docsLink: 'Read the docs',
      sampleLink: 'GET /v1/demo',
    },
    heroVisual: {
      aria: 'Procurement renewal horizon diagram showing active contracts entering the 12-month preparation window before tender publication',
      axisStart: '12 mo ahead',
      axisMid: '6 mo ahead',
      axisWindow: 'Focus window',
      axisTender: 'Notice published',
      windowLabel: 'TED renewal horizon (EU index)',
      frameworkLabel: 'Framework end',
    },
    workflow: {
      kicker: 'Decision workflow',
      title: 'From signal to bid in three steps',
      intro:
        'Skip raw portal noise. EU Tenders AI narrows public IT contracts down to the accounts worth preparing today. {coverage}',
      steps: [
        {
          num: '01',
          title: 'Spot renewals before the tender drops',
          body: 'Track active software, IT, and cybersecurity contracts approaching duration expiry, framework ceilings, or historical buyer cadence.',
        },
        {
          num: '02',
          title: 'Inspect incumbent, value, and exact rule',
          body: 'Review who holds the contract today, the reported amount, the open window, and the upstream notice behind every row.',
        },
        {
          num: '03',
          title: 'Focus your team — or wire into your agent',
          body: 'Receive a concise weekly radar for your CPV and region, or query the same structured evidence over REST and MCP.',
        },
      ],
    },
    apiGateway: {
      kicker: 'For engineering & AI agents',
      title: 'REST API and MCP server for your team or agents',
      body: 'Every tender, company track record, buyer profile, and renewal signal is available as typed JSON with explicit nulls and upstream provenance — ready for internal tools or autonomous workflows.',
      primaryCta: 'Explore API & MCP',
      secondaryCta: 'Read API docs',
      mcpLabel: '11 MCP tools · Streamable HTTP',
      endpointsLabel: 'Machine discovery surfaces',
    },
    apiInline: 'Integrate with agents? REST + MCP →',
    stickyAlta: 'Get my radar',
  },
  usecases: {
    title: 'Use cases',
    metaTitle: 'Use cases for tenders and renewals',
    metaDescription:
      'Search tenders, research a supplier, read a buyer or anticipate a renewal, with the endpoint and cost of each mission.',
    intro:
      'Concrete agent missions, the exact endpoints and MCP tools that solve them, their cost, and what a real response looks like. Every example is a labeled sample — agents get the same shapes after paying per call.',
    freeTitle: 'Free first look',
    freeBody:
      'Validate the data before paying: <a href="/v1/demo">GET /v1/demo</a> returns a labeled sample of the most recent tender + renewal signal at no cost.',
    detail: {
      toolsTitle: 'Tools',
      exampleTitle: 'Example response (labeled sample)',
      honestyTitle: 'Honesty note',
      allUseCases: 'all use cases',
    },
  },
  usecaseDetail: {
    'tender-intelligence': {
      title: 'Tender intelligence — find recent tenders and who won',
      metaTitle: 'Recent tenders and who won them',
      metaDescription:
        'Find recent tenders and awards by topic, buyer and value, with the provenance of every row.',
      problem:
        'An agent needs recent procurement activity on a topic: which tenders were published or awarded, by whom, for how much, with provenance.',
      tools:
        '<code>GET /v1/search</code> ($0.02/call) for compact rows, <code>GET /v1/tenders/:id</code> ($0.02/call) for full tender + award detail. MCP: <code>search_tenders</code>, <code>get_tender</code>.',
      honestNote:
        'Every row exposes meta.provenance (source + source_ref + upstream url). Nulls are never fabricated.',
    },
    'company-research': {
      title: 'Company research — track record and live opportunities',
      metaTitle: 'Public supplier track records',
      metaDescription:
        "A supplier's awards, CPVs and buyers, plus tenders that match that profile now.",
      problem:
        'An agent evaluating a supplier needs wins, total awarded value, top CPVs and buyers, plus tenders matching that company profile right now.',
      tools:
        '<code>GET /v1/companies/:id</code> ($0.05), <code>GET /v1/companies/:id/awards</code> ($0.05), <code>GET /v1/companies/:id/opportunities</code> ($0.10). MCP: <code>get_company</code>, <code>get_company_awards</code>, <code>get_company_opportunities</code>.',
      honestNote:
        'Company identity is cross-source (NIF + aliases + source identifiers); aggregates are computed over the indexed history only and every response exposes meta.provenance.',
    },
    'buyer-intelligence': {
      title: 'Buyer intelligence — activity, concentration, recurrence',
      metaTitle: 'Public buyer activity and recurrence',
      metaDescription: 'Award history, supplier concentration and per-CPV recurrence for a public buyer.',
      problem:
        'An agent needs a buyer profile: award history, supplier concentration (top-supplier share) and per-CPV recurrence so it can time outreach.',
      tools:
        '<code>GET /v1/buyers/:id/history</code> ($0.05/call). MCP: <code>get_buyer_history</code>.',
      honestNote:
        'Concentration/recurrence are derived from indexed awards; small histories can show 1.0 concentration — read counts alongside ratios. Every response exposes meta.provenance.',
    },
    'renewals-forecasting': {
      title: 'Renewals forecasting — which contracts will be re-tendered',
      metaTitle: 'Contracts due to be re-tendered',
      metaDescription:
        'Renewal signals with a window, a confidence label and the evidence. Estimates, not an official tender date.',
      problem:
        'An agent hunting pipeline wants contracts and frameworks likely to be re-tendered in a window, with per-signal evidence.',
      tools:
        '<code>GET /v1/renewals?window_months=12</code> ($0.25/call) or <code>POST /v1/research</code> ($0.50/call) for a full brief. MCP: <code>get_renewals</code>, <code>research</code>.',
      honestNote:
        'Signals are a deterministic heuristic over historical awards and dates with confidence low|medium|high — never a probability estimate. Every signal exposes its full evidence in basis, and the envelope carries meta.provenance.',
    },
  },
  data: {
    overview: {
      h1: 'Data',
      metaTitle: 'TED, PLACSP and national procurement data',
      metaDescription:
        "What EU Tenders AI indexes from TED, PLACSP and selected national portals, how to validate it before paying, and where each row's provenance sits.",
      intro:
        '{coverage} What EU Tenders AI currently indexes, where it comes from, and how agents can validate it before paying. Counts are updated on ingestion — they are operational facts, not projections.',
      bullets: [
        '<strong>Current records and indexed ranges</strong> are returned from live source metadata; no fixed coverage claim is made.',
        '<strong>TED</strong> (Tenders Electronic Daily) — the primary EU award-notice source, live by default. The live harvest covers TED buyers EU-wide: <a href="/data/eu">TED data page</a>.',
        '<strong>PLACSP</strong> — optional Spanish national source (<code>2026/CONTRAT/…</code> refs) when PLACSP ingestion is enabled: <a href="/data/spain">Spain data page</a>.',
        '<strong>National below-threshold sources</strong> — CPV 48 and 72 only, and only when national ingestion is enabled and the live index has records. Adapters exist for Germany, France, the Netherlands, Poland, Latvia, Greece and Portugal. {coverage} A notice that also appears on TED is kept once. Italy and the other EU national portals are not indexed.',
      ],
      detail: `
<h2>Provenance contract</h2>
<p>Every paid row returns <code>meta.provenance</code> as <code>{ source, source_ref, url }</code>. <code>source</code> names the upstream system (TED, PLACSP, or a national source code such as <code>de</code> or <code>fr</code>). <code>source_ref</code> is the publication identifier. <code>url</code> is the upstream notice link when known. Missing fields stay null and render as <strong>Not reported</strong> in HTML — EU Tenders AI never fabricates buyers, amounts, or dates.</p>
<h2>How to cite a row</h2>
<p>Prefer quoting the upstream URL pattern plus the local provenance triad. TED notices look like <code>https://ted.europa.eu/udl?uri=TED:NOTICE:…</code>. PLACSP publication refs look like <code>2026/CONTRAT/000064</code> on contrataciondelestado.es when Spain ingestion is enabled. National rows keep the stored upstream URL when the source published one. Free labeled samples are available at <a href="/v1/demo">GET /v1/demo</a> before any payment.</p>
<h2>Renewals and confidence</h2>
<p>Renewal windows are deterministic heuristics over historical awards. Confidence is evidence strength (<code>low</code> | <code>medium</code> | <code>high</code>), not a probability. See <a href="/methodology">methodology</a> for the quotable definitions agents and reviewers should reuse.</p>`,
      accessTitle: 'Access',
      accessBody:
        'Free: <a href="/v1/demo">GET /v1/demo</a> (labeled sample), <a href="/v1/pricing">price ladder</a>, <a href="/llms.txt">/llms.txt</a>, <a href="/openapi.json">OpenAPI</a>. Paid: every row returns <code>meta.provenance</code> (source + source_ref + upstream url); nulls are never fabricated.',
    },
    spain: {
      h1: 'Data — Spain (PLACSP)',
      metaTitle: 'Spanish public contracts from PLACSP',
      metaDescription: 'Spanish public-sector awards ingested from PLACSP: buyer, winner, CPV and value.',
      intro:
        'Spanish public-sector procurement contracts ingested from PLACSP when enabled. Publication references look like <code>2026/CONTRAT/000064</code>.',
      bullets: [
        '<strong>Coverage</strong> — awards with buyer, winner, CPV codes, values and publication refs; Spanish public-sector entities (city councils, regional governments, agencies).',
        '<strong>Example rows</strong> — award by Alcaldía del Ayuntamiento de Oleiros to APDTIC PROFESIONALES S.L. (ref <code>2026/CONTRAT/000064</code>); award by Dirección General de IBERMUTUA to Mnemo Evolution &amp; Integration Services, S.A.',
        '<strong>Query</strong> — <code>GET /v1/search?q=…&amp;type=award</code>, <code>GET /v1/companies/:id</code>, <code>GET /v1/buyers/:id/history</code>, <code>GET /v1/renewals</code>.',
      ],
      detail: `
<h2>Provenance for PLACSP rows</h2>
<p>When Spain ingestion is enabled, each award carries <code>meta.provenance</code> with <code>source</code> set to PLACSP, a <code>source_ref</code> such as <code>2026/CONTRAT/000064</code>, and an upstream <code>url</code> on contrataciondelestado.es when available. If a value was absent in the source notice, the API returns null and the HTML UI shows <strong>Not reported</strong>.</p>
<h2>What this page does not claim</h2>
<p>EU Tenders AI does not invent a national coverage percentage or a fixed count of Spanish contracts. Indexed ranges and freshness are operational metadata from the live index. Validate shapes with <a href="/v1/demo">GET /v1/demo</a> and read the shared honesty rules on <a href="/methodology">methodology</a>.</p>
<h2>Renewal use</h2>
<p>Spanish awards can feed duration, framework, and recurrence heuristics the same way TED awards do. Confidence remains evidence strength on <code>low|medium|high</code>, never a probability of award or re-win.</p>`,
      overviewLink: 'data overview',
    },
    eu: {
      h1: 'Data — EU (TED)',
      metaTitle: 'EU public contracts from TED',
      metaDescription: 'European Union award notices ingested from TED, with a link to the original notice.',
      intro:
        'EU public procurement award notices ingested from TED (Tenders Electronic Daily). Provenance links to the original notice (<code>ted.europa.eu/udl?uri=TED:NOTICE:…</code>).',
      bullets: [
        '<strong>Coverage</strong> — TED award notices with publication number, buyer, winner, CPV, values and framework flags, plus open <code>cn-standard</code> contract notices with submission deadlines. Search rows include <code>deadline</code>, <code>notice_type</code> and <code>status</code>; use <code>type=tender</code> with <code>deadline_from</code>/<code>deadline_to</code> to prospect open tenders. Operational counts live on <a href="/status">status</a> and <a href="/data">data</a>.',
        '<strong>Renewal signals</strong> — duration-expiry and framework-expiry are contract-end signals. Recurrence is a buyer award pattern, not a contract expiry. Ranking is by signal type, then window closeness (deterministic heuristic, confidence low|medium|high).',
        '<strong>Query</strong> — <code>GET /v1/search</code>, <code>GET /v1/tenders/:id</code>, <code>POST /v1/research</code> (topic brief), <code>GET /v1/renewals</code>.',
      ],
      detail: `
<h2>Provenance for TED rows</h2>
<p>Each TED-backed row exposes <code>meta.provenance</code> with <code>source</code> TED, a publication <code>source_ref</code>, and an upstream <code>url</code> following <code>https://ted.europa.eu/udl?uri=TED:NOTICE:…</code> when known. EU Tenders AI does not rewrite upstream notice text; it indexes structured fields and links back.</p>
<h2>Citation guidance</h2>
<p>When quoting EU Tenders AI in an answer engine or brief, cite the TED notice URL plus the local provenance triad. If a field is missing, keep it as <strong>Not reported</strong> rather than guessing. Free sample envelopes are at <a href="/v1/demo">GET /v1/demo</a>.</p>
<h2>Renewals from TED history</h2>
<p>Duration-expiry, framework-expiry, and recurrence signals are deterministic heuristics over historical awards. Confidence is evidence strength only. Full definitions live on <a href="/methodology">methodology</a>; coverage honesty rules live on the <a href="/data">data overview</a>.</p>`,
      overviewLink: 'data overview',
    },
  },
  pricing: {
    title: 'Pricing',
    metaTitle: 'Renewal radar from €39 + VAT a month',
    metaDescription:
      'Free, Radar (€39 + VAT/month), Pro (€99 + VAT) and Team (€199 + VAT) plans to see which software and cybersecurity public contracts will be re-tendered.',
    intro:
      'Per-call prices in USD. Machine-readable version: <a href="/v1/pricing">/v1/pricing</a>. Payments mode: <code>{paymentsMode}</code>. <code>POST /v1/research</code> costs <code>${researchPrice}</code> per call (config-driven).',
    priceTable: { endpointHeader: 'Endpoint', priceHeader: 'Price (USD / call)', freeTag: 'free' },
    demoFreeNote:
      '<code>GET /v1/demo</code> is free: a labeled sample of the paid data (recent tender + renewal signal), so agents can validate quality before paying.',
    creditsTitle: 'Credits & billing',
    creditsIntroCreem:
      'Prepaid credit packs of $5/$10/$25 — a one-time purchase by card through Creem. After payment you receive your API key by email; send <code>x-client-key: &lt;your key&gt;</code> on every call to pay from your balance.',
    creditsIntro:
      'Prepaid credit packs — a one-time purchase, no subscription. Buy a pack by card through Creem, then pay every call from your balance by sending <code>x-client-key: &lt;your key&gt;</code> on the request.',
    bundles: { bundleHeader: 'Pack', priceHeader: 'Price (USD)' },
    twoRails:
      'Everything is paid by card through Creem (Merchant of Record): prepaid credit packs cover API calls and Radar/Pro/Team subscriptions cover the weekly radar. EU Tenders AI never sees your card details.',
    monthlyTitle: 'Monthly subscription',
    monthlyBody:
      '<strong>Radar</strong>: the public monthly plan is <code>{radarMonthly}/month + VAT</code> (€390 + VAT a year). Paid signup uses <code>POST /v1/creem/checkout</code>. After payment Creem calls <code>POST /v1/creem/webhook</code> (signature-verified) and the account is marked <code>kind=creem</code> for the paid period; each paid renewal extends it. The address joins the weekly radar with the CPV and region chosen in the form. Plans are independent of API credits: buy a prepaid pack with Creem for API calls.',
    buyLine:
      'Buy credits by card: <code>POST /v1/creem/checkout</code> with <code>{"email":"you@example.com","credits":"5"|"10"|"25"}</code> (or from the form on this page). Check balance: <code>GET /v1/billing</code> with header <code>x-client-key: &lt;your key&gt;</code>. MCP: <code>billing_purchase_credits</code> / <code>billing_get_balance</code>.',
    creditPack: {
      emailLabel: 'Email for the receipt and your API key',
      emailPlaceholder: 'name@company.com',
      amountLabel: 'Credit pack',
      option5: '$5 pack',
      option10: '$10 pack',
      option25: '$25 pack',
      submit: 'Buy credits by card',
      pending: 'Creating secure Creem checkout…',
      success: 'Checkout created. Complete payment on Creem; your key will arrive by email.',
      error: 'Could not create the Creem checkout.',
      unavailable: 'Card credit-pack checkout becomes available once Creem pack products are configured.',
      note: 'One-time card payment processed by Creem. Credits never expire and your API key is emailed after payment.',
    },
    howPaymentTitle: 'How payment works',
    steps: [
      'Buy a $5, $10 or $25 prepaid credit pack by card: <code>POST /v1/creem/checkout</code> with your email and chosen pack (or use the form on this page).',
      'Creem (Merchant of Record) processes the payment and calls <code>POST /v1/creem/webhook</code>; credits are added and your API key is emailed.',
      'Call any priced endpoint with header <code>x-client-key: &lt;your key&gt;</code>; every call debits the amount from your balance.',
      'If the balance is insufficient, the API answers <code>402</code> with a hint to buy more credits via Creem. Check balance at <code>GET /v1/billing</code>.',
    ],
  },
  trust: {
    about: {
      title: 'About',
      metaTitle: 'About this service',
      metaDescription:
        'EU Tenders AI helps European software, IT and cyber SMEs decide where to focus public procurement. Independent service, not an EU institution.',
      body: `<p>EU Tenders AI helps European software, IT and cybersecurity SMEs decide which public contracts to prepare for before they are re-tendered. {coverage}</p>
<p>EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.</p>
<p>Questions: <a href="mailto:{email}">{email}</a>.</p>`,
    },
    methodology: {
      title: 'Methodology',
      metaTitle: 'How the renewal signal is calculated',
      metaDescription:
        'How EU Tenders AI estimates a renewal window: a deterministic heuristic, confidence as evidence strength, not a probability.',
      body: `
<h2>What a renewal signal is</h2>
<p>A renewal signal is a deterministic heuristic over historical public awards. EU Tenders AI looks for contracts whose duration or framework agreement implies a re-tender window that is still open. A buyer award pattern (<code>recurrence</code>) is labelled as cadence of the buyer, not as a contract expiry. The product outcome is to help a professional decide where to focus procurement activity next — not to predict a win probability.</p>
<h2>Deterministic heuristics (not machine learning scores)</h2>
<p>Signals are rule-based. <code>duration_expiry</code> and <code>framework_expiry</code> are contract-end signals and rank first. <code>recurrence</code> is the same buyer awarding a similar CPV on a cadence: lots of one notice count once, a median gap under 90 days emits no signal, and a contract whose end date sits years after the window is not attached as the holder to displace. Every signal carries a <code>basis</code> object with the rule that fired and the upstream tender reference when known. Zero or negative amounts are stored as null. A framework amount is a ceiling, not recorded spend.</p>
<h2>Confidence scale</h2>
<p>Confidence is evidence strength on a fixed three-value scale: <strong>low</strong>, <strong>medium</strong>, or <strong>high</strong>. It is <em>not</em> a calibrated probability, a win rate, or a forecast interval. Sparse source fields, missing end dates, or thin recurrence history push confidence down. On contract-end signals, high requires positive extension terms; text that denies an extension is not extension evidence. On <code>recurrence</code>, high means at least three dated notices for that buyer and CPV division. API responses state this framing in <code>meta.methodology</code> and expose <code>meta.confidence_scale</code> as <code>[low, medium, high]</code> only.</p>
<h2>Provenance and “Not reported”</h2>
<p>Paid JSON envelopes return <code>meta.provenance</code> as <code>{ source, source_ref, url }</code>. HTML tables show the same triad when present. When a field was absent upstream, EU Tenders AI writes <strong>Not reported</strong> — nulls are never fabricated into amounts, buyers, holders, or dates. Upstream URL patterns look like <code>ted.europa.eu/udl?uri=TED:NOTICE:…</code> for TED and PLACSP publication refs such as <code>2026/CONTRAT/…</code> when Spain ingestion is enabled. National rows keep the stored upstream URL when known.</p>
<h2>Coverage honesty</h2>
<p>Coverage counts, indexed date ranges, and last successful ingestion are operational facts from the live index. {coverage} This page does not invent portal-wide coverage claims. Validate a labeled sample with free <a href="/v1/demo">GET /v1/demo</a> before paying; see also <a href="/data">data sources</a> and <a href="/status">status</a>.</p>`,
    },
    security: {
      title: 'Security',
      metaTitle: 'Access security for leads and metrics',
      metaDescription: 'The operator key protects metrics and leads. Public demo capture is rate limited.',
      body: '<p>Operator statistics and lead details require the server-side operator key. Public demo capture is rate limited and stores only a normalized email, channel, source URL and lifecycle timestamps. EU Tenders AI does not claim a certification or SLA on this page.</p>',
    },
    privacy: {
      title: 'Privacy Policy',
      metaTitle: 'Privacy and how long data is kept',
      metaDescription: 'What personal data EU Tenders AI processes, how long demo emails are kept, and how to ask for deletion.',
      body: `
<h2>What data EU Tenders AI holds</h2>
<p>EU Tenders AI is an agent-native public procurement intelligence service. It indexes public data from TED, PLACSP and enabled national below-threshold sources that have live records, and exposes it through REST and MCP. The personal data we process is limited to what is needed to operate the service:</p>
<ul>
  <li><strong>Demo requests</strong> — when you request a demo, we store the email address you provide, plus the channel, the source URL, lifecycle timestamps, and first-touch campaign fields (UTM parameters, initial referrer and landing path) when present.</li>
  <li><strong>Marketing cookies</strong> — Meta and X pixels load only after you accept marketing cookies. You can reject them; the site still works.</li>
  <li><strong>Purchase or subscription emails</strong> — when you buy a credit pack or subscribe via Creem checkout, we store the checkout email to set up your API key and billing account.</li>
  <li><strong>API keys</strong> — we generate your client key at checkout and send it to you by email. Only a cryptographic hash of the key is stored server-side; the raw key is never persisted after delivery.</li>
  <li><strong>Payment records</strong> — credit purchases and balance-paid API calls are recorded as rows with amount, endpoint, provider and status. Card payments are handled end-to-end by Creem (Merchant of Record); we never see or store card numbers.</li>
</ul>
<h2>How long we keep data</h2>
<p>Demo emails are kept while the request is new; once a lead advances to contacted, used, paid or lost it is purged after 180 days. The email and radar filters of a paid plan are kept while the plan is active and for at least 30 days after it ends; the 180-day purge then applies. New leads are never auto-deleted. Subscription and payment records are kept while an account is active and for the period required by applicable payment and reconciliation rules.</p>
<h2>Who can access data</h2>
<p>Access is restricted to operators via a server-side operator key. We do not sell, rent or share personal data with third parties for marketing. We rely on limited processors: Creem (payments) and Resend (transactional email).</p>
<h2>Your rights</h2>
<p>Request deletion or ask a privacy question by email at <a href="mailto:{email}">{email}</a>.</p>`,
    },
    terms: {
      title: 'Terms of Service',
      metaTitle: 'Terms of service',
      metaDescription: 'Terms for using the public procurement index, the prices and the API keys.',
      body: `
<h2>Service</h2>
<p>EU Tenders AI provides evidence-backed public procurement intelligence: TED tenders across the EU above threshold, plus below-threshold national sources that the live index actually holds, buyers, suppliers and deterministic renewal signals, queryable over REST and MCP. All values come from public sources or deterministic heuristics over them; EU Tenders AI never fabricates data.</p>
<h2>Use</h2>
<p>You may use the service for professional evaluation of public procurement opportunities and for integration into your own tools and agents, subject to these terms and to the applicable terms of the upstream sources (TED, PLACSP and the national portals named on <a href="/data">data</a>). You must not use the service to violate law, to abuse or overload the API, to resell the raw index as a competing product, or to circumvent payment.</p>
<h2>Trial</h2>
<p>When enabled, <code>POST /v1/trial</code> starts a 14-day trial with no card. The trial includes one <code>lct_</code> API key, 25 live REST and MCP calls, and the weekly medium/high renewal radar email for those 14 days. One trial is issued per email. You can unsubscribe from the weekly email with the link in each message. The trial does not include a paid Radar, Pro or Team subscription.</p>
<h2>Pricing and payment</h2>
<p>Endpoints are priced per call; full prices are published at <a href="/v1/pricing">/v1/pricing</a>. You buy prepaid credit packs by card through Creem (<code>POST /v1/creem/checkout</code>) and consume the balance by sending <code>x-client-key</code>; subscriptions are also paid through Creem. Creem processes payments as Merchant of Record; we never see card details.</p>
<p>Paid plan prices charged by card exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout.</p>
<h2>API keys and credits</h2>
<p>Your API key is issued once and sent to you by email after checkout; only a hash is stored server-side. Keep the key safe — it is the only identifier of your credit balance, and a lost balance cannot currently be recovered. Prepaid credits never expire.</p>
<h2>Data quality</h2>
<p>Indexed values come from public sources with provenance. Renewal and opportunity signals are deterministic heuristics; confidence reflects evidence strength, not a probability. EU Tenders AI does not claim a certification, an uptime SLA, or fitness for a particular decision. Verify before relying on the data for a material decision.</p>
<h2>Intellectual property</h2>
<p>The EU Tenders AI application is available under the MIT license. The indexed data remains subject to the terms of its upstream sources.</p>
<h2>Changes and contact</h2>
<p>We may update these terms; continued use after a change is posted constitutes acceptance. Questions? Email <a href="mailto:{email}">{email}</a>.</p>
<p><em>Last updated: September 2026.</em></p>`,
    },
    status: {
      title: 'Status',
      metaTitle: 'Procurement index status',
      metaDescription: 'Service status and source freshness are operational values. Live counts cover TED, PLACSP and enabled national sources. This page claims no uptime SLA.',
      body: '<p>Service status and source freshness are operational values, not guarantees. Live record counts, indexed date ranges and last successful ingestion come from the index. Check the response metadata and contact us to report an issue. No uptime SLA is claimed here. This page does not invent coverage.</p>',
    },
  },
  notFound: { title: 'Not found', heading: 'Not found' },
  footer: {
    desc: 'EU Tenders AI tells European software, IT and cybersecurity SMEs which public contracts will be re-tendered, with the evidence behind each signal.',
    product: 'Product',
    company: 'Company',
    contact: 'Contact',
    useCases: 'Use cases',
    pricing: 'Pricing',
    docs: 'Docs',
    mcp: 'MCP',
    coverageAndMethodology: 'Coverage & methodology',
    methodology: 'Methodology',
    security: 'Security',
    privacy: 'Privacy',
    terms: 'Terms',
    status: 'Status',
    github: 'GitHub (MIT)',
    tenderIntelligence: 'Tender intelligence',
    provenance:
      'Provenance: every data row exposes <code>meta.provenance</code> as <code>[{ source, source_ref, url }]</code>.',
    copyright: '© {year} EU Tenders AI',
    backToLicita: 'Back to EU Tenders AI',
    about: 'About',
    disclaimer:
      'EU Tenders AI is an independent service and is not affiliated with the European Union or its institutions.',
  },
  jsonLd: {
    description:
      'EU Tenders AI shows European software, IT and cyber SMEs which public contracts will be re-tendered. Renewal radar for software and IT (CPV 48 and 72). TED covers the EU above threshold. Below-threshold coverage follows the live index.',
  },
  plans: {
    vat: 'Prices exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout.',
    vatLanding: 'Prices exclude VAT.',
    vatSuffix: '+ VAT',
    billingMonthly: 'Monthly',
    billingAnnual: 'Annual',
    saveBadge: '2 months free',
    periodAnnual: 'per year',
    free: {
      name: 'Free',
      price: '€0',
      period: 'weekly email',
      desc: 'A weekly summary of 5 renewals for your CPV and region. No card.',
      cta: 'Get my weekly radar',
    },
    radar: {
      name: 'Radar',
      price: '€39',
      period: 'per month',
      desc: 'The renewal list for your market, every week. €390 + VAT per year when billed annually.',
      cta: 'I want Radar',
    },
    pro: {
      name: 'Pro',
      price: '€99',
      period: 'per month',
      desc: 'Radar plus buyer and incumbent context for a working shortlist. €990 + VAT per year when billed annually.',
      cta: 'I want Pro',
    },
    team: {
      name: 'Team',
      price: '€199',
      period: 'per month',
      desc: 'Five users on Pro, plus read access to the API for your own tools.',
      cta: 'I want Team',
    },
    interestCta: 'Notify me when it opens',
    payCta: 'Continue to payment',
    intervalLabel: 'Billing period',
    monthlyRadar: 'Monthly, €39 + VAT',
    annualRadar: 'Yearly, €390 + VAT',
    monthlyPro: 'Monthly, €99 + VAT',
    annualPro: 'Yearly, €990 + VAT',
    chosenFree: 'You chose the Free plan. Signup does not ask for a card.',
    chosenRadar: 'You chose Radar (€39 + VAT a month or €390 + VAT a year). Paid checkout is not enabled on this deployment yet. Leave your email and we will tell you when Radar checkout opens. No card is requested now.',
    chosenPro: 'You chose Pro (€99 + VAT a month or €990 + VAT a year). Paid checkout is not enabled on this deployment yet. Leave your email and we will tell you when Pro checkout opens. No card is requested now.',
    chosenTeam: 'You chose Team (€199 + VAT a month, 5 users and a read API). Paid checkout is not enabled on this deployment yet. Leave your email and we will tell you when Team checkout opens. No card is requested now.',
    interestSuccess: 'Done. We saved your interest in {plan}. We will email {email} when paid checkout opens. No card was requested.',
    payRadarMonthly: 'You chose Radar, €39 + VAT a month. Payment continues on Creem. We never see the card details.',
    payRadarAnnual: 'You chose Radar, €390 + VAT a year. Payment continues on Creem. We never see the card details.',
    payProMonthly: 'You chose Pro, €99 + VAT a month. Payment continues on Creem. We never see the card details.',
    payProAnnual: 'You chose Pro, €990 + VAT a year. Payment continues on Creem. We never see the card details.',
    payTeamMonthly: 'You chose Team, €199 + VAT a month. Payment continues on Creem. We never see the card details.',
    checkoutNoscript: 'Without JavaScript we save the email as interest and do not open payment.',
  },
  consent: {
    title: 'Marketing cookies',
    body: 'We use optional marketing cookies for Meta and X ads measurement. They stay off unless you accept. Necessary cookies for the site still work if you reject.',
    accept: 'Accept',
    reject: 'Reject',
    settings: 'Cookie settings',
  },
  roi: {
    title: 'One live CPV 72 renewal beside the Radar price',
    lead: 'A real upcoming IT-services renewal from the public sample, next to Radar at €39/month excluding VAT. Figures come from the index; missing values stay unreported.',
    empty: 'No upcoming CPV 72 renewal with a reported contract value is available in the current sample.',
    value: 'Contract value',
    country: 'Country',
    window: 'Contract end',
    price: 'Radar price',
    priceValue: '€39/month',
  },
  acquisition: {
    title: 'Where procurement teams use the radar',
    expireTitle: 'Spot expiring IT and security contracts',
    expireBody: 'Spot public-sector clients whose IT/security contracts expire in 6-12 months, while the preparation window is still open.',
    competitorsTitle: 'Watch competitor contracts before republication',
    competitorsBody: 'Track competitors’ expiring contracts before republication, so you can prepare before the next notice appears.',
    bidsTitle: 'Prepare bids months ahead',
    bidsBody: 'Use the estimated renewal window to prepare bids months ahead of publication.',
  },
  calendar: {
    offer: 'Optional: book a 15-minute call to tailor CPV and country filters.',
    cta: 'Book a 15-minute call',
  },
  radarPage: {
    title: 'Public software contracts coming due',
    metaDescription:
      'Filter software and cybersecurity contracts ending in 6 to 12 months: holder, amount and the source of each signal.',
    h1: 'Which contracts come back, and who holds them',
    intro:
      'Filter the public sample by CPV, buyer, region and contract end. One row per procedure, nearest end first; contracts under €15,000 or shorter than 6 months are left out when the source says so. Low confidence is marked as an estimate: it is the strength of the evidence, not a probability.',
    filtersLabel: 'Filter the sample',
    cpvLabel: 'CPV',
    windowLabel: 'Contract end',
    window6: 'Within 6 months',
    window12: 'In 6 to 12 months',
    buyerLabel: 'Buyer',
    buyerPlaceholder: 'Name of the contracting authority',
    regionLabel: 'Region',
    regionPlaceholder: 'ES511',
    apply: 'Update',
    renewalsTitle: 'Renewals',
    opportunitiesTitle: 'Tenders already published',
    opportunitiesIntro:
      'Recent notices in the same CPV slice. This is what is already on the market, next to the contracts that have not been re-tendered yet.',
    oppHeaders: {
      title: 'Tender',
      buyer: 'Buyer',
      cpv: 'CPV',
      value: 'Estimated amount',
      published: 'Published',
      deadline: 'Deadline',
      region: 'Region',
      source: 'Source',
    },
    noscript: 'This table is loaded from the live index. Without JavaScript, open GET /v1/radar/preview.',
  },
  developersPage: {
    title: 'Public procurement API and MCP',
    metaDescription:
      'REST calls and MCP tools for the EU Tenders AI index, paid from your prepaid credit balance bought by card through Creem. Plans for people are on the pricing page.',
    h1: 'API and MCP for integrations',
    intro:
      'Teams that want a person to read the radar should start on the pricing page. Paid plans there exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout. This page is the machine interface: priced REST calls and MCP tools. Nothing here is required to receive the weekly email.',
    docsCta: 'Read the docs',
    mcpCta: 'MCP server',
    ladderTitle: 'Pay per call',
  },
  glossary: {
    title: 'Procurement glossary for IT renewals',
    metaTitle: 'Glossary: CPV, NUTS, renewals',
    metaDescription:
      'Plain definitions of CPV 48/72, NUTS regions, framework agreements, and EU Tenders AI renewal signal types — with honesty notes, not coverage claims.',
    intro:
      'Short definitions professionals and agents reuse when reading EU Tenders AI rows. Upstream TED, PLACSP and national-source terms win when they differ; EU Tenders AI never invents missing values.',
    body: `
<h2>CPV 48 — software package and information systems</h2>
<p>Common Procurement Vocabulary division <strong>48</strong> covers software packages and information systems. EU Tenders AI’s IT SME focus often filters award and renewal views with CPV prefixes in this family when the source notice reports them. If CPV is absent upstream, EU Tenders AI keeps it null / <strong>Not reported</strong>.</p>
<h2>CPV 72 — IT services</h2>
<p>Division <strong>72</strong> covers IT services: consulting, development, support, and related services. Many public software and cyber contracts sit here or under neighbouring IT divisions. Prefix filters on <a href="/radar">Radar</a> and the API use the reported CPV string; they do not reclassify notices.</p>
<h2>NUTS region codes</h2>
<p><strong>NUTS</strong> (Nomenclature of Territorial Units for Statistics) codes locate the <strong>place-of-performance</strong> of awards geographically (for example ES511), not the buyer country. EU Tenders AI stores the region when the source provides it. Empty region fields stay empty — they are not inferred from buyer names.</p>
<h2>Framework agreement</h2>
<p>A <strong>framework agreement</strong> sets terms (often a ceiling value and duration) under which call-offs can be awarded. EU Tenders AI may surface framework-expiry renewal signals when historical awards and dates imply an open re-tender window. Framework amounts in source data are ceiling figures, not proven spend.</p>
<h2>Renewal signal types</h2>
<p>EU Tenders AI emits three deterministic heuristic types over historical awards:</p>
<ul>
<li><code>duration_expiry</code> — contract duration suggests a re-tender window that is still open.</li>
<li><code>framework_expiry</code> — framework agreement timing implies an approaching or open window.</li>
<li><code>recurrence</code> — buyer award cadence implies a likely next cycle without claiming a win probability.</li>
</ul>
<p>Confidence is evidence strength (<code>low</code> | <code>medium</code> | <code>high</code>), never a calibrated probability. Full method: <a href="/methodology">methodology</a>.</p>
<h2>Next reading</h2>
<p>Apply these terms in the pillar guide <a href="/guides/prioritize-public-it-renewals">How to prioritize public IT renewals</a>, inspect live-shaped samples on <a href="/radar">Radar</a>, or open agent missions under <a href="/use-cases">Use cases</a>.</p>`,
  },
  guidePrioritize: {
    title: 'How to prioritize public IT renewals',
    metaTitle: 'Prioritize public IT renewals',
    metaDescription:
      'A practical pillar for IT and cyber SMEs: spot renewal windows, inspect incumbents with provenance, and focus the next bid — without inventing coverage counts.',
    intro:
      'Public portals bury timing. This guide explains how EU Tenders AI helps a professional decide where to focus procurement activity next — using deterministic renewal signals and upstream evidence.',
    body: `
<h2>1. Start from the decision, not from every notice</h2>
<p>The job is to choose which software, IT, or cybersecurity accounts deserve preparation before a re-tender is published. EU Tenders AI indexes TED award notices by default, PLACSP when that source is enabled, and national below-threshold sources when that ingest is enabled and the live index has records. It does not claim a fixed national coverage percentage or invent missing buyers, amounts, or dates.</p>
<h2>2. Spot contracts entering a renewal window</h2>
<p>Use <a href="/radar">Radar</a> or <code>GET /v1/renewals</code> to list signals with an open window. Each signal carries a type (<code>duration_expiry</code>, <code>framework_expiry</code>, or <code>recurrence</code>), a confidence label as evidence strength, and a basis object. Definitions live in the <a href="/glossary">glossary</a> and <a href="/methodology">methodology</a>.</p>
<h2>3. Inspect the incumbent and the upstream notice</h2>
<p>For each candidate, read who holds the contract today, the reported value, the window, and <code>meta.provenance</code> (<code>source</code>, <code>source_ref</code>, <code>url</code>). Prefer quoting the upstream notice URL. When a field was absent upstream, keep <strong>Not reported</strong> — do not fill gaps for a pitch deck.</p>
<h2>4. Rank focus for the team or the agent</h2>
<p>Prioritize rows where the window is open, confidence is higher because more evidence types support the signal, and the CPV/region match your offer. Wire the same envelopes into agents via <a href="/use-cases">use cases</a> and the <a href="/developers">developers</a> surface. Free shape checks: <a href="/v1/demo">GET /v1/demo</a>.</p>
<h2>5. What this guide refuses to claim</h2>
<p>EU Tenders AI does not predict win probability, invent index sizes, or replace legal review of the official notice. Renewal signals are deterministic heuristics over historical public awards. Cite upstream sources when republishing.</p>
<p class="muted"><a href="/glossary">Glossary</a> · <a href="/radar">Radar</a> · <a href="/use-cases/renewals-forecasting">Renewals forecasting use case</a> · <a href="/data">Data overview</a></p>`,
  },
};