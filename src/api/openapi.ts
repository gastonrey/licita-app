// OpenAPI 3.1 document for the licita-agent API (SPEC §5, §7).
// Hand-maintained static object — must match the real routes in src/api/routes/*.

import { ENDPOINT_PRICES } from '../domain/types.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const provenance = {
  type: 'object',
  required: ['source', 'source_ref'],
  properties: {
    source: { type: 'string', example: 'ted' },
    source_ref: { type: 'string', example: '123456-2026' },
    url: { type: 'string', format: 'uri' },
  },
} as const;

const meta = {
  type: 'object',
  required: ['request_id', 'price_usd', 'paid', 'provenance'],
  properties: {
    request_id: { type: 'string', format: 'uuid' },
    price_usd: { type: 'string', example: '0.05' },
    paid: { type: 'boolean' },
    provenance: { type: 'array', items: provenance },
    page: { type: 'integer' },
    total: { type: 'integer' },
    caveats: { type: 'array', items: { type: 'string' } },
    score_explanation: { type: 'string' },
    methodology: {
      type: 'string',
      description:
        'Declares that the returned signals are a deterministic heuristic over historical awards/contract dates, NOT a calibrated probability.',
    },
    confidence_scale: {
      type: 'array',
      items: { type: 'string', enum: ['low', 'medium', 'high'] },
      description: 'The only confidence labels the API emits.',
    },
  },
} as const;

const errorSchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: {
      type: 'object',
      required: ['code', 'message'],
      properties: {
        code: {
          type: 'string',
          enum: ['invalid_query', 'not_found', 'payment_required', 'rate_limited', 'internal'],
        },
        message: { type: 'string' },
        hint: { type: 'string', description: 'agent-actionable hint' },
      },
    },
  },
} as const;

const envelopeOf = (dataSchema: Record<string, unknown>) => ({
  type: 'object',
  required: ['data', 'meta'],
  properties: { data: dataSchema, meta },
});

const entityRef = {
  anyOf: [
    {
      type: 'object',
      required: ['id', 'name'],
      properties: { id: { type: 'integer' }, name: { type: 'string' } },
    },
    { type: 'null' },
  ],
} as const;

const searchRow = {
  type: 'object',
  required: [
    'kind',
    'id',
    'source_ref',
    'title',
    'date',
    'buyer',
    'company',
    'value',
    'currency',
    'cpv',
    'notice_type',
    'deadline',
    'status',
    'tender_id',
    'tender_source_ref',
  ],
  properties: {
    kind: { type: 'string', enum: ['award', 'tender', 'contract'] },
    id: { type: 'integer' },
    source_ref: { type: ['string', 'null'] },
    title: { type: ['string', 'null'] },
    date: { type: ['string', 'null'], format: 'date' },
    buyer: entityRef,
    company: entityRef,
    value: { type: ['number', 'null'] },
    currency: { type: ['string', 'null'], example: 'EUR' },
    cpv: { type: ['string', 'null'], example: '72000000' },
    notice_type: { type: ['string', 'null'], example: 'cn-standard' },
    deadline: {
      type: ['string', 'null'],
      format: 'date-time',
      description: 'Submission deadline when the upstream source provides one.',
    },
    status: {
      type: ['string', 'null'],
      enum: ['open', 'closed', null],
      description: 'Derived from deadline vs now; null when no deadline is known.',
    },
    tender_id: {
      type: ['integer', 'null'],
      description: 'Tender this row belongs to (equals id for tender rows).',
    },
    tender_source_ref: {
      type: ['string', 'null'],
      description: 'Tender publication reference (e.g. the TED notice number).',
    },
  },
} as const;

const award = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    tender_id: { type: ['integer', 'null'] },
    source_ref: { type: ['string', 'null'] },
    award_date: { type: ['string', 'null'], format: 'date' },
    lot: { type: ['string', 'null'] },
    winner: entityRef,
    value: { type: ['number', 'null'] },
    currency: { type: ['string', 'null'] },
    bidders_count: { type: ['integer', 'null'] },
    framework: { type: 'boolean' },
    duration_months: { type: ['number', 'null'] },
    start_date: { type: ['string', 'null'], format: 'date' },
    end_date: { type: ['string', 'null'], format: 'date' },
  },
} as const;

const tenderContext = {
  type: 'object',
  properties: {
    id: { type: ['integer', 'null'] },
    source_ref: { type: ['string', 'null'] },
    title: { type: ['string', 'null'] },
    cpv_main: { type: ['string', 'null'] },
    publication_date: { type: ['string', 'null'], format: 'date' },
    buyer: entityRef,
  },
} as const;

/** Award row as returned inside lists that join tender context (company/buyer histories). */
const awardWithTender = {
  ...award,
  properties: { ...award.properties, tender: tenderContext },
} as const;

const paymentRequired = {
  description:
    'Payment required (prepaid credits via Creem). Returns the plain error envelope { error: { code: "payment_required", message, hint } }. Buy a prepaid credit pack by card with POST /v1/creem/checkout and send the emailed API key as x-client-key on every priced call.',
  content: {
    'application/json': { schema: errorSchema },
  },
} as const;

const errResp = (desc: string) => ({
  description: desc,
  content: { 'application/json': { schema: errorSchema } },
});

const stdResponses = (dataSchema: Record<string, unknown>, priced: boolean) => ({
  '200': {
    description: 'Success envelope',
    content: { 'application/json': { schema: envelopeOf(dataSchema) } },
  },
  ...(priced ? { '402': paymentRequired } : {}),
  '400': errResp('Invalid query parameters (invalid_query)'),
  '404': errResp('Not found (not_found)'),
  '429': errResp('Rate limited (rate_limited)'),
  '500': errResp('Internal error (internal)'),
});

/** POST /v1/research request body (matches researchBodySchema in research.ts). */
const researchBody = {
  type: 'object',
  required: ['query'],
  properties: {
    query: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Topic to research. Interpreted before querying: a country name becomes a region filter, domain words expand to cross-language phrases, remaining words match names; the literal topic is always tried first.',
      example: 'health sector IT services',
    },
    limit: {
      type: 'integer',
      minimum: 1,
      maximum: 10,
      default: 5,
      description: 'Max findings to return (counts in the summary always cover the full set).',
    },
  },
} as const;

/** POST /v1/research data payload (researchData in research.ts). */
const researchData = {
  type: 'object',
  required: ['topic', 'confidence', 'summary', 'findings', 'windows'],
  properties: {
    topic: { type: 'string' },
    confidence: {
      type: 'string',
      enum: ['low', 'medium', 'high'],
      description:
        'Evidence-strength heuristic over the distinct returned finding types with a finding within the last 90 days (>=2 → high, 1 → medium, else low). A renewal counts only when its own signal confidence is medium or high. NOT a probability estimate.',
    },
    summary: { type: 'string', description: 'Counts what each finding type matched, up to `limit` per type; says "Showing N of M findings" when limit hides some.' },
    findings: {
      type: 'array',
      description: 'At most `limit` findings, shared between finding types so one type never hides the others.',
      items: {
        type: 'object',
        required: ['type', 'title', 'detail', 'source', 'source_ref', 'timestamp', 'evidence'],
        properties: {
          type: { type: 'string', enum: ['tender', 'renewal', 'opportunity', 'buyer'] },
          title: { type: 'string' },
          detail: { type: 'string' },
          source: { type: 'string', example: 'ted' },
          source_ref: { type: ['string', 'null'], example: '130001-2026' },
          timestamp: {
            type: 'string',
            format: 'date',
            description: 'tender/opportunity: publication date; buyer: last award date; renewal: date the signal was computed.',
          },
          evidence: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    windows: {
      type: 'object',
      properties: {
        tenders_days: { type: 'integer', example: 90 },
        renewals_days: { type: 'integer', example: 365 },
      },
    },
    interpreted: {
      type: 'object',
      description: 'How the topic was interpreted before querying.',
      properties: {
        original: { type: 'string' },
        region: { type: ['string', 'null'], description: 'NUTS country prefix detected in the topic, or null.' },
        phrases_tried: { type: 'array', items: { type: 'string' }, description: 'Full-text phrases tried, literal topic first.' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Normalized content words. Generic words (application, services, …) are not used for name matching.' },
      },
    },
  },
} as const;

/** GET /v1/demo data payload (demoData in demo.ts) — free labeled samples. */
const demoData = {
  type: 'object',
  properties: {
    note: { type: 'string' },
    priced_endpoints: {
      type: 'array',
      items: {
        type: 'object',
        properties: { endpoint: { type: 'string' }, price_usd: { type: 'string' } },
      },
    },
    tender: {
      anyOf: [
        {
          type: 'object',
          required: ['sample'],
          properties: {
            sample: { type: 'boolean', const: true },
            title: { type: ['string', 'null'] },
            buyer: {
              anyOf: [
                {
                  type: 'object',
                  properties: { name: { type: 'string' }, country: { type: ['string', 'null'] } },
                },
                { type: 'null' },
              ],
            },
            cpv_main: { type: ['string', 'null'] },
            estimated_value: { type: ['number', 'null'] },
            currency: { type: ['string', 'null'] },
            published_at: { type: ['string', 'null'], format: 'date' },
            source: { type: 'string' },
            source_ref: { type: ['string', 'null'] },
            url: { type: ['string', 'null'], format: 'uri', description: 'Absolute upstream notice URL, or null when the source did not publish one that can be linked.' },
          },
        },
        { type: 'null' },
      ],
    },
    renewal: {
      anyOf: [
        {
          type: 'object',
          required: ['sample'],
          properties: {
            sample: { type: 'boolean', const: true },
            signal_type: { type: 'string' },
            incumbent: { type: ['string', 'null'] },
            contract: {
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    title: { type: ['string', 'null'] },
                    end_date: { type: ['string', 'null'], format: 'date' },
                  },
                },
                { type: 'null' },
              ],
            },
            confidence: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] },
            basis: {},
            source: { type: 'string' },
            source_ref: { type: ['string', 'null'] },
            url: { type: ['string', 'null'], format: 'uri', description: 'Absolute upstream notice URL, or null when the source did not publish one that can be linked.' },
          },
        },
        { type: 'null' },
      ],
    },
  },
} as const;

const demoRequestData = {
  type: 'object',
  required: ['id', 'email', 'channel', 'source_url', 'status', 'created_at'],
  properties: {
    id: { type: 'integer' }, email: { type: 'string', format: 'email' },
    channel: { type: 'string' }, source_url: { type: ['string', 'null'] },
    status: { type: 'string', enum: ['new', 'contacted', 'used', 'paid', 'lost'] },
    created_at: { type: 'string', format: 'date-time' },
  },
} as const;

/** GET /v1/stats data payload — P0.7 observability aggregates (kept loose). */
const statsData = {
  type: 'object',
  properties: {
    unique_clients: { type: 'integer' },
    requests_by_endpoint: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          endpoint: { type: 'string' },
          requests: { type: 'integer' },
          paid_requests: { type: 'integer' },
          paid_endpoint_requests: { type: 'integer' },
          charged_requests: { type: 'integer' },
        },
      },
    },
    requests_by_source: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source: { type: 'string', enum: ['rest', 'mcp'] },
          requests: { type: 'integer' },
        },
      },
    },
    zero_result_queries: {
      type: 'object',
      properties: { count: { type: 'integer' }, rate: { type: 'number', nullable: true } },
    },
    payment_required_responses: { type: 'integer' },
    payment_health: {
      type: 'object',
      description: 'Operator-only payment health breakdown. Distinguishes settled on-chain revenue from verify rejections, no-proof 402s, and facilitator unavailability.',
      properties: {
        settled: {
          type: 'object',
          properties: { count: { type: 'integer' }, amount_usd: { type: 'number' } },
        },
        verify_failed: { type: 'integer', description: 'Payment proof rejected by verify (bad sig, expired, replay).' },
        payment_required: { type: 'integer', description: 'No proof header sent — client did not attempt payment.' },
        facilitator_unavailable: { type: 'integer', description: 'Payment provider/network unreachable or timed out.' },
        recent_failures: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ts: { type: 'string', format: 'date-time' },
              endpoint: { type: 'string' },
              method: { type: 'string' },
              status: { type: 'integer' },
              error: { type: 'string' },
              paid: { type: 'boolean' },
            },
          },
        },
      },
    },
    payments: {
      type: 'object',
      properties: {
        attempts: { type: 'integer' },
        successes: { type: 'integer' },
        revenue_usd: { type: 'number' },
        by_status: { type: 'object' },
        by_network_provider: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              provider: { type: 'string' },
              network: { type: 'string' },
              count: { type: 'integer' },
              amount_usd: { type: 'number' },
            },
          },
        },
      },
    },
    repeat_clients: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        charged_requests_total: { type: 'integer' },
        top: {
          type: 'array',
          items: {
            type: 'object',
            properties: { client_key: { type: 'string' }, charged_requests: { type: 'integer' } },
          },
        },
      },
    },
    top_searches: {
      type: 'array',
      items: { type: 'object', properties: { q: { type: 'string' }, requests: { type: 'integer' } } },
    },
    unique_user_agents: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        top: {
          type: 'array',
          items: {
            type: 'object',
            properties: { user_agent: { type: 'string' }, requests: { type: 'integer' } },
          },
        },
      },
    },
    top_requested: {
      type: 'object',
      properties: {
        cpvs: { type: 'array' },
        buyers: { type: 'array' },
        companies: { type: 'array' },
      },
    },
    failed_queries: { type: 'integer' },
    failed_requests_rate: {
      type: 'object',
      properties: { count: { type: 'integer' }, total: { type: 'integer' }, rate: { type: 'number', nullable: true } },
    },
    data_null_rates: { type: 'object' },
    in_memory_metrics: { type: 'object' },
    caq_by_channel: { type: 'array' }, growth: { type: 'object' },
    revenue_new_vs_repeat: { type: 'object' }, demo_pipeline: { type: 'object' },
    endpoint_economics: { type: 'array' }, zero_result_by_endpoint: { type: 'array' },
  },
} as const;

/** GET /v1/stats/payments row — one payment attempt (operator dashboard feed). */
const paymentAttemptRow = {
  type: 'object',
  properties: {
    ts: { type: 'string', format: 'date-time' },
    kind: { type: 'string', enum: ['payment', 'failure'] },
    endpoint: { type: 'string' },
    method: { type: ['string', 'null'] },
    provider: { type: ['string', 'null'] },
    status: { type: ['string', 'integer'] },
    error: { type: ['string', 'null'] },
    paid: { type: ['boolean'] },
    amount_usd: { type: ['number', 'null'] },
    payer_address: { type: ['string', 'null'] },
    tx_hash: { type: ['string', 'null'] },
    network: { type: ['string', 'null'] },
    client_key: { type: ['string', 'null'] },
    source: { type: ['string', 'null'], enum: ['rest', 'mcp'] },
  },
} as const;

/** GET /v1/stats/recent row — one request_logs entry (operator dashboard feed). */
const recentStatsRow = {
  type: 'object',
  properties: {
    ts: { type: 'string', format: 'date-time' },
    client_key: { type: ['string', 'null'] },
    endpoint: { type: ['string', 'null'] },
    method: { type: ['string', 'null'] },
    status: { type: ['integer', 'null'] },
    latency_ms: { type: ['integer', 'null'] },
    paid: { type: 'boolean' },
    source: { type: ['string', 'null'], enum: ['rest', 'mcp'] },
    user_agent: { type: ['string', 'null'] },
    q: { type: ['string', 'null'] },
    cpv: { type: ['string', 'null'] },
    buyer: { type: ['string', 'null'] },
    company: { type: ['string', 'null'] },
    error: { type: ['string', 'null'] },
  },
} as const;

// --- parameter schemas ------------------------------------------------------------

const qParam = (name: string, description: string, schema: Record<string, unknown>) => ({
  name,
  in: 'query',
  required: false,
  description,
  schema,
});

const pageParams = [
  qParam('page', 'Page number (1-based)', { type: 'integer', minimum: 1, default: 1 }),
  qParam('size', 'Page size (max 100)', { type: 'integer', minimum: 1, maximum: 100, default: 20 }),
];

const cpvParam = qParam('cpv', 'CPV code or prefix, e.g. "72" matches 72*', {
  type: 'string',
  pattern: '^\\d{2,8}(-\\d)?$',
});

const idPathParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Internal numeric id (obtain via /v1/search)',
  schema: { type: 'integer', minimum: 1 },
} as const;

/** x-client-key header shared by priced endpoints and billing (prepaid credits). */
const xClientKeyHeader = {
  name: 'x-client-key',
  in: 'header',
  required: true,
  description:
    'Prepaid credit API key emailed after a Creem credit-pack purchase. Every priced call debits your balance.',
  schema: { type: 'string', minLength: 1, maxLength: 200 },
} as const;

/** GET /v1/billing data payload (billingGetHandler in billing.ts). */
const billingBalanceData = {
  type: 'object',
  required: ['client_key', 'balance_cents', 'balance_usd'],
  properties: {
    client_key: { type: 'string' },
    balance_cents: { type: 'integer' },
    balance_usd: { type: 'string', example: '5.00' },
  },
} as const;

const desc = (key: string, text: string) =>
  `${text} Price: $${ENDPOINT_PRICES[key]} per call${ENDPOINT_PRICES[key] === '0.00' ? ' (free)' : ''}.`;

// --- paths --------------------------------------------------------------------------

function paths(): Record<string, unknown> {
  return {
    '/v1/search': {
      get: {
        operationId: 'search',
        security: [{ clientKey: [] }],
        summary: 'Search awards, tenders and contracts',
        description: desc(
          'GET /v1/search',
          'Full-text + structured search over the live index: TED award notices for EU member-state buyers above threshold, open TED contract notices with deadline>=today, PLACSP Spain when enabled, and national below-threshold notices for enabled sources that currently have records (Germany, France, Netherlands, Poland, Latvia, Greece, Portugal adapters; see GET /v1/demo source_metadata). Other EU national portals are not indexed. The United Kingdom is not covered. Omit region (and buyer/company filters) to search all Europe in one shot. To prospect open tenders in the next 6 months use type=tender with deadline_from/deadline_to; from/to filter publication/award/start date, not submission deadline. Rows include deadline, notice_type and status (open|closed). q uses Postgres FTS (simple + unaccent) over tender title/description. Contract results omit a row already represented by another contract. region filters place-of-performance NUTS (execution location), not buyer country.',
        ),
        parameters: [
          qParam('q', 'Full-text query (plainto_tsquery simple + immutable_unaccent)', { type: 'string', maxLength: 200 }),
          cpvParam,
          qParam('buyer', 'Buyer name fragment (case/accent-insensitive)', { type: 'string', minLength: 2, maxLength: 200 }),
          qParam('company', 'Company name fragment (case/accent-insensitive)', { type: 'string', minLength: 2, maxLength: 200 }),
          qParam('region', 'NUTS place-of-performance code or prefix, e.g. "ES61"; filters execution location, not buyer country. Omit region to search all Europe in one shot', { type: 'string', pattern: '^[A-Za-z]{2}[A-Za-z0-9]{0,3}$' }),
          qParam('from', 'Publication/award/start date from, ISO YYYY-MM-DD (not the submission deadline)', { type: 'string', format: 'date' }),
          qParam('to', 'Publication/award/start date to, ISO YYYY-MM-DD (not the submission deadline)', { type: 'string', format: 'date' }),
          qParam('deadline_from', 'Submission deadline from, ISO YYYY-MM-DD (use with type=tender for open tenders)', { type: 'string', format: 'date' }),
          qParam('deadline_to', 'Submission deadline to, ISO YYYY-MM-DD (e.g. next 6 months with type=tender)', { type: 'string', format: 'date' }),
          qParam('type', 'Row kind: award (default, closed awards), tender (use deadline filters for open tenders), contract', { type: 'string', enum: ['award', 'tender', 'contract'], default: 'award' }),
          ...pageParams,
        ],
        responses: stdResponses({ type: 'array', items: searchRow }, true),
      },
    },
    '/v1/tenders/{id}': {
      get: {
        operationId: 'getTender',
        security: [{ clientKey: [] }],
        summary: 'Full tender with awards and provenance',
        description: desc('GET /v1/tenders/:id', 'Full tender record, its awards, and provenance including the TED notice URL.'),
        parameters: [idPathParam],
        responses: stdResponses(
          {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              source_ref: { type: ['string', 'null'] },
              notice_type: { type: ['string', 'null'] },
              status: { type: ['string', 'null'], enum: ['open', 'closed', null] },
              publication_date: { type: ['string', 'null'], format: 'date' },
              title: { type: ['string', 'null'] },
              description: { type: ['string', 'null'] },
              cpv_main: { type: ['string', 'null'] },
              cpv_all: { type: 'array', items: { type: 'string' } },
              procedure_type: { type: ['string', 'null'] },
              deadline: { type: ['string', 'null'], format: 'date-time' },
              estimated_value: { type: ['number', 'null'] },
              currency: { type: ['string', 'null'] },
              nuts: { type: ['string', 'null'] },
              url: { type: ['string', 'null'], format: 'uri' },
              buyer: entityRef,
              awards: { type: 'array', items: award },
            },
          },
          true,
        ),
      },
    },
    '/v1/companies/{id}': {
      get: {
        operationId: 'getCompany',
        security: [{ clientKey: [] }],
        summary: 'Company profile with aggregate win stats',
        description: desc(
          'GET /v1/companies/:id',
          'Company profile plus cross-source identity (aliases, identifiers) and aggregates: wins, total awarded value (framework values are ceilings — see meta.caveats), top CPVs, top buyers.',
        ),
        parameters: [idPathParam],
        responses: stdResponses(
          {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              source_ref: { type: ['string', 'null'] },
              name: { type: 'string' },
              country: { type: ['string', 'null'] },
              nif: { type: ['string', 'null'] },
              aliases: {
                type: 'array',
                items: { type: 'string' },
                description: 'Alternative names observed for this company in source payloads.',
              },
              identifiers: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['scheme', 'value'],
                  properties: {
                    scheme: { type: 'string', enum: ['nif', 'ted', 'placsp'] },
                    value: { type: 'string' },
                  },
                },
                description:
                  'Cross-source identity: the normalized NIF plus each source\'s source_ref linked to this company.',
              },
              stats: {
                type: 'object',
                properties: {
                  wins: { type: 'integer' },
                  total_awarded_value: { type: ['number', 'null'] },
                  top_cpvs: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        code: { type: 'string' },
                        label_en: { type: ['string', 'null'] },
                        label_es: { type: ['string', 'null'] },
                        wins: { type: 'integer' },
                        total_value: { type: ['number', 'null'] },
                      },
                    },
                  },
                  top_buyers: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'integer' },
                        name: { type: 'string' },
                        wins: { type: 'integer' },
                        total_value: { type: ['number', 'null'] },
                      },
                    },
                  },
                },
              },
            },
          },
          true,
        ),
      },
    },
    '/v1/companies/{id}/awards': {
      get: {
        operationId: 'getCompanyAwards',
        security: [{ clientKey: [] }],
        summary: 'Paginated awards won by a company',
        description: desc(
          'GET /v1/companies/:id/awards',
          'Paginated award list with tender context (tender id, source ref, buyer).',
        ),
        parameters: [idPathParam, ...pageParams],
        responses: stdResponses({ type: 'array', items: awardWithTender }, true),
      },
    },
    '/v1/companies/{id}/opportunities': {
      get: {
        operationId: 'getCompanyOpportunities',
        security: [{ clientKey: [] }],
        summary: 'Active tenders matching a company\'s historical CPV/buyer profile',
        description: desc(
          'GET /v1/companies/:id/opportunities',
          'OPEN tenders only (submission deadline in the future) sharing cpv_main or buyer with the company\'s award history, ranked by a deterministic score explained in meta.score_explanation. Award notices and expired deadlines are never returned; each row carries status and deadline.',
        ),
        parameters: [idPathParam, ...pageParams],
        responses: stdResponses(
          {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                source_ref: { type: ['string', 'null'] },
                title: { type: ['string', 'null'] },
                publication_date: { type: ['string', 'null'], format: 'date' },
                deadline: { type: ['string', 'null'], format: 'date-time' },
                status: { type: ['string', 'null'], enum: ['open', 'closed', null], description: 'Derived from deadline vs now; opportunities are only returned while open.' },
                cpv_main: { type: ['string', 'null'] },
                estimated_value: { type: ['number', 'null'] },
                currency: { type: ['string', 'null'] },
                nuts: { type: ['string', 'null'] },
                url: { type: ['string', 'null'] },
                buyer: entityRef,
                score: { type: 'integer' },
                same_buyer: { type: 'boolean' },
                same_cpv: { type: 'boolean' },
              },
            },
          },
          true,
        ),
      },
    },
    '/v1/buyers/{id}/history': {
      get: {
        operationId: 'getBuyerHistory',
        security: [{ clientKey: [] }],
        summary: 'Buyer profile, award history, supplier concentration and recurrence',
        description: desc(
          'GET /v1/buyers/:id/history',
          'Buyer profile + recent awards + top-3 supplier concentration (share by count and by value) + recurrence summary (median months between awards per CPV division).',
        ),
        parameters: [idPathParam],
        responses: stdResponses(
          {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              source_ref: { type: ['string', 'null'] },
              name: { type: 'string' },
              country: { type: ['string', 'null'] },
              nuts: { type: ['string', 'null'] },
              org_type: { type: ['string', 'null'] },
              awards: { type: 'array', items: awardWithTender },
              awards_total: { type: 'integer' },
              awards_returned: { type: 'integer' },
              supplier_concentration: {
                type: 'object',
                properties: {
                  suppliers: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'integer' },
                        name: { type: 'string' },
                        wins: { type: 'integer' },
                        total_value: { type: ['number', 'null'] },
                      },
                    },
                  },
                  distinct_suppliers: { type: 'integer' },
                  top3_share_by_count: { type: ['number', 'null'] },
                  top3_share_by_value: { type: ['number', 'null'] },
                },
              },
              recurrence: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cpv_division: { type: 'string' },
                    awards: { type: 'integer' },
                    median_months_between_awards: { type: ['number', 'null'] },
                  },
                },
              },
            },
          },
          true,
        ),
      },
    },
    '/v1/renewals': {
      get: {
        operationId: 'getRenewals',
        security: [{ clientKey: [] }],
        summary: 'Forecast renewal/re-tender signals',
        description: desc(
          'GET /v1/renewals',
          'Forecast signals (framework_expiry | duration_expiry | recurrence) joined with contract, buyer and incumbent. ' +
            'Signals are a deterministic heuristic over historical awards and contract dates — NOT calibrated probabilities; ' +
            'meta.methodology and each signal\'s basis expose the evidence and confidence rule behind every row. ' +
            'A renewal matches region when the contract is performed there or the buyer is seated there (a two-letter country also matches the buyer country); ' +
            'country is an alias for region and limit is an alias for size. Unknown query parameters return 400. Tracking and cache-buster parameters (utm_*, _, cb, gclid, fbclid) are ignored. ' +
            'rows carry buyer.country, buyer.nuts, incumbent.country and contract.nuts.',
        ),
        parameters: [
          cpvParam,
          qParam('buyer', 'Buyer name fragment (case/accent-insensitive)', { type: 'string', minLength: 2, maxLength: 200 }),
          qParam('region', 'NUTS code or prefix (e.g. "DE", "ES61"): keeps signals whose contract is performed there or whose buyer is seated there. A two-letter country also matches every buyer of that country. Omit for all Europe.', { type: 'string', pattern: '^[A-Za-z]{2}[A-Za-z0-9]{0,3}$' }),
          qParam('country', 'Alias for region. Unknown query parameters return 400.', { type: 'string', pattern: '^[A-Za-z]{2}[A-Za-z0-9]{0,3}$' }),
          qParam('window_months', 'Open windows only: window_end >= today and window_start <= today plus this many months (default 12, max 36). Ordered by signal type (duration_expiry, framework_expiry, then recurrence), then by how close window_start is to today, then confidence.', {
            type: 'integer', minimum: 1, maximum: 36, default: 12,
          }),
          qParam('min_confidence', 'Minimum confidence', { type: 'string', enum: ['low', 'medium', 'high'], default: 'low' }),
          ...pageParams,
          qParam('limit', 'Alias for size. Unknown query parameters return 400.', { type: 'integer', minimum: 1, maximum: 100 }),
        ],
        responses: stdResponses(
          {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                signal_type: { type: 'string', enum: ['framework_expiry', 'duration_expiry', 'recurrence'] },
                cpv: { type: ['string', 'null'] },
                window_start: { type: ['string', 'null'], format: 'date' },
                window_end: { type: ['string', 'null'], format: 'date' },
                confidence: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] },
                basis: {},
                computed_at: { type: ['string', 'null'], format: 'date-time' },
                buyer: {
                  anyOf: [
                    {
                      type: 'object',
                      required: ['id', 'name'],
                      properties: {
                        id: { type: 'integer' },
                        name: { type: 'string' },
                        country: { type: ['string', 'null'] },
                        nuts: { type: ['string', 'null'] },
                      },
                    },
                    { type: 'null' },
                  ],
                },
                incumbent: {
                  anyOf: [
                    {
                      type: 'object',
                      required: ['id', 'name'],
                      properties: {
                        id: { type: 'integer' },
                        name: { type: 'string' },
                        country: { type: ['string', 'null'] },
                      },
                    },
                    { type: 'null' },
                  ],
                },
                contract: {
                  anyOf: [
                    {
                      type: 'object',
                      properties: {
                        id: { type: 'integer' },
                        title: { type: ['string', 'null'] },
                        value: { type: ['number', 'null'] },
                        currency: { type: ['string', 'null'] },
                        start_date: { type: ['string', 'null'], format: 'date' },
                        end_date: { type: ['string', 'null'], format: 'date' },
                        nuts: { type: ['string', 'null'] },
                        value_kind: { type: ['string', 'null'], enum: ['ceiling', 'amount', null] },
                        value_caveat: { type: ['string', 'null'] },
                      },
                    },
                    { type: 'null' },
                  ],
                },
              },
            },
          },
          true,
        ),
      },
    },
    '/v1/pricing': {
      get: {
        operationId: 'getPricing',
        summary: 'Machine-readable price ladder, payment flow and prepaid credit packs',
        description:
          'Free endpoint listing all endpoint prices from the fixed price table, the prepaid credit pack ladder (billing.mechanism=prepaid_credits) and the Creem card checkout flow.',
        responses: stdResponses(
          {
            type: 'object',
            properties: {
              currency: { type: 'string', enum: ['USD'] },
              payments_mode: { type: 'string', enum: ['dev', 'credits'] },
              endpoints: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    endpoint: { type: 'string', example: 'GET /v1/search' },
                    price_usd: { type: 'string', example: '0.02' },
                    free: { type: 'boolean' },
                  },
                },
              },
              billing: {
                type: 'object',
                description: 'Prepaid credit packs paid by card through Creem, then debited per call with x-client-key.',
                properties: {
                  mechanism: { type: 'string', enum: ['prepaid_credits'] },
                  provider: { type: 'string', enum: ['creem'] },
                  bundles: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        pack: { type: 'string', example: '5' },
                        credits_usd: { type: 'string', example: '5.00' },
                        amount_usd: { type: 'string', example: '5.00' },
                        available: { type: 'boolean' },
                        purchase_endpoint: { type: 'string', example: 'POST /v1/creem/checkout' },
                      },
                    },
                  },
                  purchase_endpoint: { type: 'string', example: 'POST /v1/creem/checkout' },
                  balance_endpoint: { type: 'string', example: 'GET /v1/billing' },
                  usage: { type: 'string' },
                  payment: { type: 'string' },
                },
              },
              subscription: {
                type: 'object',
                description:
                  'Creem MoR subscription arm (B2): honest mirror of the deployment — available:false when CREEM_ENABLED=false; when enabled the monthly price is ALWAYS the configured CREEM_PRICE_CENTS / 100, never a hardcoded number.',
                properties: {
                  available: { type: 'boolean' },
                  provider: { type: 'string', enum: ['creem'] },
                  currency: { type: 'string', enum: ['EUR'] },
                  price_monthly_cents: { type: 'integer', example: 3900 },
                  price_monthly: { type: 'string', example: '39.00' },
                  vat_note: {
                    type: 'string',
                    description:
                      'The listed subscription price excludes VAT. Applicable VAT or EU B2B reverse charge with a valid VAT ID is handled at Creem checkout. price_monthly_cents stays the net amount.',
                    example:
                      'Subscription prices exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout.',
                  },
                  checkout_endpoint: { type: 'string', example: 'POST /v1/creem/checkout' },
                  mechanics: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
              payment_flow: { type: 'object' },
            },
          },
          false,
        ),
      },
    },
    '/v1/creem/webhook': {
      post: {
        operationId: 'creemWebhook',
        summary: 'Creem MoR webhook receiver (signature-verified checkout completion)',
        description:
          'Receives signed Creem events. CREEM_ENABLED=false → 404. Verifies the creem-signature HMAC-SHA256 over the RAW bytes (timing-safe comparison). For a credit-pack product (CREEM_PRODUCT_ID_CREDITS_5 / _10 / _25), checkout.completed adds the pack credits to the account at acct:<key_hash> and emails the API key on first purchase (repeat purchases reuse the key and accumulate balance). For subscription products, checkout.completed upgrades/creates the api_clients row to kind=creem until the period end reported by Creem (one year for annual products or 30 days when it reports none), and, for a Radar/Pro/Team product, adds the address to the weekly radar with the CPV, region and locale from checkout and emails a welcome (plans do not include API credits — calls use separately purchased prepaid credits). Activation accepts the legacy CREEM_PRODUCT_ID and every configured plan product (CREEM_PRODUCT_ID_RADAR_MONTHLY, _RADAR_ANNUAL, _PRO_MONTHLY, _PRO_ANNUAL, _TEAM_MONTHLY). An event with no product id still activates. An unknown product id is acknowledged without granting anything. subscription.paid extends an existing account to the newly paid period; it never creates an account, shortens a period or replaces a higher plan that is still running. Other event types are acknowledged 200 {ok:true} without side effects. Idempotent by event id; duplicates return 200 {ok:true, replay:true}. A failure while processing saves nothing and returns 500, so a retry of the same event is processed. Exempt from the per-key rate limiter; the signature is the throttle.',
        responses: {
          '200': {
            description: 'Event processed (or benign event acknowledged)',
            content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean', enum: [true] } } } } },
          },
          '400': errResp('Malformed JSON body or checkout.completed event'),
          '401': errResp('Creem webhook signature verification failed'),
          '404': errResp('Creem billing not enabled'),
          '500': errResp('Processing failed and nothing was saved; retry the event'),
        },
      },
    },
    '/v1/creem/checkout': {
      post: {
        operationId: 'creemCheckout',
        summary: 'Create a Creem MoR Checkout Session',
        description:
          'CREEM_ENABLED=false → 404. Send either {email, credits: "5"|"10"|"25"} for a one-time prepaid API credit pack, or {email, plan, interval} for a subscription. Sending both plan and credits is 422. The credits pack uses the matching CREEM_PRODUCT_ID_CREDITS_5 / _10 / _25 env product id; an unconfigured pack or plan returns 409 and does not charge. Returns 303 with the session URL. Default successUrl is {baseUrl}/?checkout=success, default cancelUrl is {baseUrl}/pricing.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  successUrl: { type: 'string', format: 'uri', description: 'Optional; defaults to {baseUrl}/?checkout=success' },
                  cancelUrl: { type: 'string', format: 'uri', description: 'Optional; defaults to {baseUrl}/pricing' },
                  plan: { type: 'string', enum: ['radar', 'pro', 'team'], description: 'Optional subscription plan. Mutually exclusive with credits.' },
                  interval: { type: 'string', enum: ['monthly', 'annual'], description: 'Optional. Default monthly. Team rejects annual.' },
                  credits: { type: 'string', enum: ['5', '10', '25'], description: 'Optional one-time prepaid API credit pack ($5/$10/$25). Mutually exclusive with plan.' },
                  cpv: { type: 'string', enum: ['', '48', '72'], description: 'Optional weekly radar CPV for a plan. Empty means both.' },
                  region: { type: 'string', description: 'Optional weekly radar NUTS region for a plan, same codes as POST /v1/demo/request. Empty means any.' },
                  locale: { type: 'string', enum: ['en', 'es'], description: 'Optional weekly radar language for a plan.' },
                },
              },
            },
          },
        },
        responses: {
          '303': {
            description: 'Redirect to the Creem Checkout Session',
            content: { 'application/json': { schema: envelopeOf({ type: 'object', properties: { url: { type: 'string', format: 'uri' } } }) } },
          },
          '400': errResp('Invalid email, URL, CPV, region or locale'),
          '404': errResp('Creem billing not enabled'),
          '409': errResp('Credit pack or plan product id is not configured'),
          '422': errResp('Team has no annual price, or plan and credits were sent together'),
        },
      },
    },
    '/v1/research': {
      post: {
        operationId: 'research',
        security: [{ clientKey: [] }],
        summary: 'Research a topic across EU procurement',
        description:
          'Deterministic high-level EU procurement intelligence for a topic: recent tenders (full-text match, 90-day window), renewal signals (12-month window), open company opportunities and active buyers. The topic is interpreted first: country names become a NUTS region filter, domain words expand to cross-language search phrases (the literal topic is always tried first), and the remaining specific words match company/buyer names as words (long words also match word starts); a detected country applies to every finding type; data.interpreted reports what was tried. Confidence is an evidence-strength heuristic over distinct returned finding types with recent data (>=2 types with a finding in the last 90 days → high; 1 → medium; else low; a renewal counts only when its own signal confidence is medium or high) — NOT a probability estimate. Price is config-driven (RESEARCH_PRICE_USD, default $0.50 per call) and always paid. A brief with zero findings refunds a reversible charge: meta.refunded is true, meta.paid false and meta.refund_reason is "no_findings".',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: researchBody } },
        },
        responses: stdResponses(researchData, true),
      },
    },
    '/v1/radar/preview': {
      get: {
        operationId: 'getRadarPreview',
        summary: 'Free capped sample of IT renewal signals and recent tenders',
        description:
          'Free public sample (price 0.00) of the live index, limited to CPV 48 and 72 and at most 8 renewal rows plus 8 recent tenders. ' +
          'Renewals are contracts (duration_expiry, framework_expiry) by contract end date: window_months=12 (default) lists those ending in 6 to 12 months, window_months=6 those ending within the next 6 months. ' +
          'Rows are ordered by contract end, nearest first, with one row per procedure: procedure.awards counts its matching awards (one per lot or awarded supplier) and procedure.suppliers the distinct companies; the row shows the first award to end. total counts procedures. Contracts under EUR 15,000 or shorter than 6 months are left out when the source reports it; unknown amounts, other currencies and unknown lengths stay. contract.end_date is the best-evidence date. contract.end_date_kind is verified, reported or estimated. contract.extension says whether the source allows extending the contract (allowed, max_extensions, text, and the notice it comes from); null means not reported. High confidence requires that extension evidence to be present. extension_months and latest_end_date are filled only when the notice states the length clearly, and latest_end_date is calculated from contract.end_date. Extensions do not change which contracts are listed. Opportunities require an open deadline and the public sample prefers material, geographically diverse rows. Low confidence is an estimate, not a probability. Zero or negative amounts are null. Framework amounts are ceilings. ' +
          'min_confidence=low|medium|high (default medium) keeps rows at or above that signal confidence; low includes estimated dates. ' +
          'Nulls are explicit. calculation quotes stored basis fields and is not a generated narrative. ' +
          'country is an alias for region. Unknown query parameters return 400. Tracking and cache-buster parameters (utm_*, _, cb, gclid, fbclid) are ignored. ' +
          'The public sample omits the trial-gated columns (incumbent, verified extension terms, buyer history); rows from a trial or plan key (GET /v1/radar/list, GET /v1/renewals) return them. ' +
          'The paid renewal feed remains GET /v1/renewals.',
        parameters: [
          qParam('cpv', 'Optional CPV prefix under 48 or 72', { type: 'string', pattern: '^(48|72)\\d{0,6}$' }),
          qParam('buyer', 'Optional buyer name fragment', { type: 'string', maxLength: 80 }),
          qParam('region', 'Optional NUTS prefix (2–5 characters)', { type: 'string', pattern: '^[A-Za-z0-9]{2,5}$' }),
          qParam('country', 'Alias for region. A two-letter country such as ES is treated as region=ES. Unknown query parameters return 400.', { type: 'string', pattern: '^[A-Za-z0-9]{2,5}$' }),
          qParam('window_months', 'Contract end: 12 = in 6 to 12 months (default), 6 = within 6 months', { type: 'integer', enum: [6, 12], default: 12 }),
          qParam('min_confidence', 'Minimum signal confidence (default medium). low includes estimated dates.', { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' }),
        ],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/radar/list': {
      get: {
        operationId: 'getRadarList',
        summary: 'Radar plan list of IT renewal signals',
        description:
          'Requires header x-client-key from a Radar, Pro or Team subscription. Returns up to 50 renewal rows, one per procedure, with the same filters and rules as GET /v1/radar/preview. Does not debit prepaid API credits. Team keys are capped at 500 list calls per 30 days.',
        parameters: [
          { name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } },
          qParam('cpv', 'Optional CPV prefix under 48 or 72', { type: 'string', pattern: '^(48|72)\\d{0,6}$' }),
          qParam('buyer', 'Optional buyer name fragment', { type: 'string', maxLength: 80 }),
          qParam('region', 'Optional NUTS prefix (2–5 characters)', { type: 'string', pattern: '^[A-Za-z0-9]{2,5}$' }),
          qParam('country', 'Alias for region. Unknown query parameters return 400. Tracking and cache-buster parameters are ignored.', { type: 'string', pattern: '^[A-Za-z0-9]{2,5}$' }),
          qParam('window_months', 'Contract end: 12 = in 6 to 12 months (default), 6 = within 6 months', { type: 'integer', enum: [6, 12], default: 12 }),
          qParam('min_confidence', 'Minimum signal confidence (default medium). low includes estimated dates.', { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' }),
        ],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/plans/buyers/{id}': {
      get: {
        operationId: 'getPlanBuyerHistory',
        summary: 'Pro buyer history',
        description:
          'Requires a Pro or Team x-client-key. Same payload as GET /v1/buyers/:id/history. Does not debit prepaid API credits.',
        parameters: [
          { name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
        ],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/plans/companies/{id}': {
      get: {
        operationId: 'getPlanCompanyProfile',
        summary: 'Pro incumbent / company profile',
        description:
          'Requires a Pro or Team x-client-key. Same payload as GET /v1/companies/:id. Does not debit prepaid API credits.',
        parameters: [
          { name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
        ],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/team/invites': {
      post: {
        operationId: 'postTeamInvite',
        summary: 'Invite a Team seat',
        description:
          'Requires a Team x-client-key. Invites one email. Team is limited to five invited seats. A sixth invite returns 409.',
        parameters: [{ name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } } } },
        },
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/plans/follows': {
      post: {
        operationId: 'postPlanFollow',
        summary: 'Follow a buyer, CPV or contract',
        description:
          'Requires a Radar, Pro or Team x-client-key. Records a follow so a later indexed notice can raise an alert.',
        parameters: [{ name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } }],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/plans/alerts': {
      get: {
        operationId: 'getPlanAlerts',
        summary: 'Notice alerts for followed contracts',
        description:
          'Requires a Radar, Pro or Team x-client-key. Lists alerts recorded when a newly indexed tender matched a follow.',
        parameters: [{ name: 'x-client-key', in: 'header', required: true, schema: { type: 'string' } }],
        responses: stdResponses({ type: 'object' }, false),
      },
    },
    '/v1/radar/digest': {
      post: {
        operationId: 'postCustomerRadarDigest',
        summary: 'Send this week’s customer radar (operator only)',
        description:
          'Operator-only. Requires header x-operator-key. Sends the weekly radar email to each demo_requests address that has not unsubscribed, after adding any active Radar/Pro/Team plan that is missing, using persisted CPV, region and locale. Free mail stays at 5 rows; a paid Radar/Pro/Team address can receive more of the market list. Rows are contracts ending in 6 to 12 months, one per procedure. A second call in the same UTC week does not send again.',
        parameters: [{ name: 'x-operator-key', in: 'header', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Digest run counts', content: { 'application/json': { schema: envelopeOf({ type: 'object' }) } } },
          '401': errResp('Missing/invalid operator key'),
          '409': errResp('Resend, sender or operator key is not configured'),
        },
      },
    },
    '/v1/demo': {
      get: {
        operationId: 'getDemo',
        summary: 'Free labeled sample of the paid data',
        description:
          'Free, zero-cost sample of what the paid API returns: the single most recent tender and the single most recent renewal signal (each under an explicit sample: true marker) plus the list of currently priced endpoints. Values are real rows — never fabricated.',
        responses: stdResponses(demoData, false),
      },
    },
    '/v1/demo/request': {
      post: {
        operationId: 'createDemoRequest', summary: 'Request a product demo',
        description: 'Free public solo-email demo request capture. Resubmitting an already-known email is treated as "already requested": the same success response is returned and no duplicate row is created.',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' }, utm_source: { type: 'string' }, utm_medium: { type: 'string' }, utm_campaign: { type: 'string' }, utm_content: { type: 'string' }, utm_term: { type: 'string' }, referrer: { type: 'string' }, landing_path: { type: 'string' }, event_id: { type: 'string' }, marketing_consent: { type: 'boolean' } } } } } },
        responses: { '201': { description: 'Demo request captured', content: { 'application/json': { schema: envelopeOf(demoRequestData) } } }, '400': errResp('Invalid email'), '429': errResp('Rate limited') },
      },
    },
    '/v1/trial': {
      post: {
        operationId: 'createTrial', summary: 'Start a 14-day trial (no card)',
        description: 'Free public self-serve trial. Gated by TRIAL_ENABLED: answers 404 when disabled. Issues one lct_ API key per email (kind=trial, 25 calls, expires 14 days after signup), enrols the address on the weekly medium/high radar email for those 14 days unless it has unsubscribed, stores only the key hash, returns the key once in the 201 response and emails it via Resend. An email that already has a trial or API key answers 409 and never re-issues a key. Rate limited like POST /v1/demo/request (5/min and 20/hour per client).',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' }, name: { type: 'string', maxLength: 120 }, company: { type: 'string', maxLength: 200 }, countries: { oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }], description: 'ISO country codes, array or comma-separated' }, cpv: { oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }], description: 'CPV codes or prefixes (2-8 digits), array or comma-separated' } } } } } },
        responses: { '201': { description: 'Trial created; api_key shown once, with expires_at, quota and quickstart (REST + MCP)', content: { 'application/json': { schema: envelopeOf({ type: 'object', properties: { api_key: { type: 'string' }, kind: { type: 'string', enum: ['trial'] }, expires_at: { type: 'string', format: 'date-time' }, quota: { type: 'integer' }, trial_days: { type: 'integer' }, quickstart: { type: 'object' } } }) } } }, '400': errResp('Invalid email or fields'), '404': errResp('Trial signup is not enabled'), '409': errResp('A trial or API key already exists for this email'), '429': errResp('Rate limited') },
      },
    },
    '/v1/demo/requests': {
      get: {
        operationId: 'listDemoRequests', summary: 'List demo leads (operator only)',
        description:
          'Operator-only lead management feed. Requires header x-operator-key. Returns demo_requests rows newest-first with optional status filter and page/limit pagination.',
        parameters: [
          { name: 'x-operator-key', in: 'header', required: true, schema: { type: 'string' } },
          qParam('status', 'Filter by lead lifecycle status', { type: 'string', enum: ['new', 'contacted', 'used', 'paid', 'lost'] }),
          qParam('page', '1-based page (default 1)', { type: 'integer', minimum: 1 }),
          qParam('limit', 'Rows per page, up to 200 (default 50)', { type: 'integer', maximum: 200 }),
        ],
        responses: { '200': { description: 'Paginated demo lead list', content: { 'application/json': { schema: envelopeOf({ type: 'object' }) } } }, '400': errResp('Invalid parameters'), '401': errResp('Missing/invalid operator key') },
      },
    },
    '/v1/demo/requests/{id}': {
      patch: {
        operationId: 'patchDemoRequestStatus', summary: 'Advance a demo lead status (operator only)',
        description:
          'Operator-only. Requires header x-operator-key. Sets the lifecycle status of one demo request; returns the updated row in the standard envelope. Leads are purged 180 days after reaching contacted, used, paid or lost; "new" leads are never auto-deleted.',
        parameters: [
          { name: 'x-operator-key', in: 'header', required: true, schema: { type: 'string' } },
          { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } },
        ],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['new', 'contacted', 'used', 'paid', 'lost'] } } } } } },
        responses: { '200': { description: 'Updated lead', content: { 'application/json': { schema: envelopeOf(demoRequestData) } } }, '400': errResp('Invalid id or status'), '401': errResp('Missing/invalid operator key'), '404': errResp('Lead not found') },
      },
    },
    '/v1/billing': {
      get: {
        operationId: 'getBilling',
        summary: 'Prepaid credit balance for a client key',
        description:
          'Free. Requires header x-client-key. Returns the balance in cents and USD for the credit account, or 404 when no account exists yet. Buy prepaid credit packs ($5/$10/$25) by card via POST /v1/creem/checkout.',
        parameters: [xClientKeyHeader],
        responses: stdResponses(billingBalanceData, false),
      },
    },
    '/v1/stats': {
      get: {
        operationId: 'getStats',
        summary: 'Operator observability aggregates',
        description:
          'Free, operator-only. Requires header x-operator-key. One JSON document aggregating request_logs and payments: unique clients, requests by endpoint and by source (rest/mcp), zero-result queries, payment-required responses, payment health (settled/verify_failed/payment_required/facilitator_unavailable + recent failures), payment attempts/successes, revenue (by status and by network/provider), repeat paid clients, top searches, unique user agents, top requested CPVs/buyers/companies, failed queries + rate, data-null rates. By default, successful /v1/stats* operator polls and successful /health probes are excluded from usage metrics; pass include_internal=1 to include them. Failed or unauthorized attempts to those endpoints stay visible.',
        parameters: [
          {
            name: 'x-operator-key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
          },
          qParam('from', 'Start date, YYYY-MM-DD', { type: 'string', format: 'date' }),
          qParam('to', 'End date, YYYY-MM-DD', { type: 'string', format: 'date' }),
          qParam('include_internal', 'Set to 1 to include successful operator /v1/stats* polls and successful /health probes. Default 0 hides them.', { type: 'string', enum: ['0', '1'] }),
        ],
        responses: {
          '200': {
            description: 'Observability envelope',
            content: { 'application/json': { schema: envelopeOf(statsData) } },
          },
          '401': errResp('Missing/invalid operator key'),
        },
      },
    },
    '/v1/stats/demo': {
      get: {
        operationId: 'getDemoStats', summary: 'List demo requests (operator only)',
        parameters: [{ name: 'x-operator-key', in: 'header', required: true, schema: { type: 'string' } }, qParam('limit', 'Maximum rows, up to 200', { type: 'integer', maximum: 200 })],
        responses: { '200': { description: 'Demo request list', content: { 'application/json': { schema: envelopeOf({ type: 'object' }) } } }, '401': errResp('Missing/invalid operator key') },
      },
    },
    '/v1/stats/recent': {
      get: {
        operationId: 'getRecentStats',
        summary: 'Recent request-log rows (operator only)',
        description:
          'Free, operator-only. Requires header x-operator-key. Raw request_logs rows (ts, client_key, endpoint, method, status, latency_ms, paid, source, user_agent, q, cpv, buyer, company, error) ordered by ts DESC, newest first. Feeds the operator dashboard; not part of the public price ladder. By default, successful /v1/stats* operator polls and successful /health probes are excluded before LIMIT; pass include_internal=1 to include them. Failed or unauthorized attempts stay visible.',
        parameters: [
          {
            name: 'x-operator-key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Max rows to return (default 50, clamped to 200).',
            schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
          qParam('include_internal', 'Set to 1 to include successful operator /v1/stats* polls and successful /health probes. Default 0 hides them.', { type: 'string', enum: ['0', '1'] }),
        ],
        responses: {
          '200': {
            description: 'Observability envelope',
            content: {
              'application/json': { schema: envelopeOf({ type: 'array', items: recentStatsRow }) },
            },
          },
          '401': errResp('Missing/invalid operator key'),
        },
      },
    },
    '/v1/stats/payments': {
      get: {
        operationId: 'getPaymentAttempts',
        summary: 'Payment attempt feed (operator only)',
        description:
          'Free, operator-only. Requires header x-operator-key. Unified newest-first list of EVERY payment attempt: successes from payments (ts, kind=payment, endpoint, provider, status, amount_usd, payer_address, tx_hash, network) plus failures from request_logs (ts, kind=failure, endpoint, method, status, error, paid, client_key, source) where error is verify_failed | payment_required | facilitator_unavailable. Feeds the operator dashboard Payments tab; not part of the public price ladder.',
        parameters: [
          {
            name: 'x-operator-key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Max attempts to return (default 50, clamped to 200).',
            schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        ],
        responses: {
          '200': {
            description: 'Observability envelope',
            content: {
              'application/json': { schema: envelopeOf({ type: 'object', properties: { attempts: { type: 'array', items: paymentAttemptRow } } }) },
            },
          },
          '401': errResp('Missing/invalid operator key'),
        },
      },
    },
    '/v1/stats/readiness': {
      get: {
        operationId: 'getReadiness',
        summary: 'Fiat-revenue activation readiness (operator only, read-only)',
        description:
          'Free, operator-only. Requires header x-operator-key. One read-only grant document with the actual fiat-revenue switch states (tri-state "disabled" | "enabled-dry" | "enabled" for creem, digest, trial), scheduled_generation_events, base_url set/https status, and migration status (009_trial_api_keys / 010_webhook_events + pending list). Mirrors the /health feature probes with the operator-only migration detail. No write path: flipping a switch means setting the env var (CREEM_ENABLED/DIGEST_ENABLED/TRIAL_ENABLED) and redeploying.',
        parameters: [
          {
            name: 'x-operator-key',
            in: 'header',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Readiness envelope',
            content: {
              'application/json': {
                schema: envelopeOf({
                  type: 'object',
                  properties: {
                    features: {
                      type: 'object',
                      properties: {
                        creem: { type: 'string', enum: ['disabled', 'enabled-dry', 'enabled'] },
                        digest: { type: 'string', enum: ['disabled', 'enabled-dry', 'enabled'] },
                        trial: { type: 'string', enum: ['disabled', 'enabled-dry', 'enabled'] },
                      },
                    },
                    scheduled_generation_events: { type: 'boolean' },
                    base_url: { type: 'object', properties: { set: { type: 'boolean' }, https: { type: 'boolean' } } },
                    migrations: {
                      type: 'object',
                      properties: {
                        all_applied: { type: 'boolean' },
                        applied: { type: 'array', items: { type: 'string' } },
                        pending: { type: 'array', items: { type: 'string' } },
                        trial_api_keys: { type: 'boolean' },
                        webhook_events: { type: 'boolean' },
                      },
                    },
                  },
                }),
              },
            },
          },
          '401': errResp('Missing/invalid operator key'),
        },
      },
    },
    '/openapi.json': {
      get: {
        operationId: 'getOpenApi',
        summary: 'This OpenAPI document',
        responses: { '200': { description: 'OpenAPI 3.1 JSON document' } },
      },
    },
    '/health': {
      get: {
        operationId: 'getHealth',
        summary: 'Liveness/readiness probe',
        description:
          'Free, no payment hook. 200 { status: "ok", db: "up" } when a trivial SELECT 1 succeeds within a short timeout; 503 { status: "degraded", db: "down" } otherwise. Both states carry a features map (D2, activation readiness): each fiat switch reports tri-state "disabled" (flag off) | "enabled-dry" (flag on but half-wired) | "enabled" (fully wired), plus scheduled_generation_events and base_url_set. Derived from env config state only — secrets are never echoed.',
        responses: {
          '200': { description: 'Service healthy; database reachable' },
          '503': { description: 'Service degraded; database unreachable' },
        },
      },
    },
  };
}

export function buildOpenApi(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'EU Tenders AI',
      version: '0.1.0',
      description:
        'Agent-native procurement intelligence API for European software, IT and cyber SMEs. Renewal radar for CPV 48 and 72. TED covers the EU above threshold; below-threshold national sources are PLACSP Spain plus enabled national adapters that currently have live records. ' +
        'All data endpoints return the envelope { data, meta: { request_id, price_usd, paid, provenance[] } }. ' +
        'Errors return { error: { code, message, hint } }. Paid endpoints are paid from prepaid API credits: buy a $5/$10/$25 ' +
        'credit pack by card via POST /v1/creem/checkout (Creem Merchant of Record), receive your API key by email, and send ' +
        'it as the x-client-key header on every priced call. An unpaid or underfunded call returns a plain 402 JSON error ' +
        'envelope with an actionable hint. See /v1/pricing for the full flow. The MCP surface is described statically at ' +
        '/.well-known/mcp/server-card.json (SEP-1649 server card).',
    },
    servers: [{ url: '/' }],
    paths: paths(),
    components: {
      schemas: {
        Error: errorSchema,
        Provenance: provenance,
        Meta: meta,
        SearchRow: searchRow,
        Award: award,
      },
      securitySchemes: {
        clientKey: {
          type: 'apiKey',
          in: 'header',
          name: 'x-client-key',
          description:
            'Prepaid credit API key emailed after a Creem credit-pack purchase. Every priced call debits your credit balance.',
        },
      },
    },
  };
}
