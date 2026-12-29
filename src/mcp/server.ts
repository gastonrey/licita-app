// mountMcp(app, config, db) — streamable-HTTP MCP endpoint at /mcp (SPEC §6).
// 11 tools mirroring the REST endpoints, each with an optional `payment_token`
// arg (plus an optional `client_key` arg on paid tools for prepaid-balance
// payments). Unpaid calls return a structured `payment_required` payload with
// isError=false so agents read it as data. Paid calls run the SAME queries as
// the REST routes: all SQL lives in src/api/routes/* and is imported here.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AppConfig } from '../config.js';
import type { Db } from '../db/client.js';
import type { PaymentProvider } from '../domain/types.js';
import { CREDIT_PACKS, type CreditPack } from '../domain/types.js';
import { buildRefundableCharge, getPaymentProvider, refundCharge, tryCreditDebit } from '../pay/middleware.js';
import { hashKeyLog } from '../pay/keys.js';
import { createLogger, type Logger } from '../obs/log.js';
import { hashIp, logRequest, strField } from '../obs/requestlog.js';
import { dateStr, num, provenanceFor, publicNoticeUrl } from '../api/routes/common.js';
import {
  awardsQuerySchema,
  idParamSchema,
  opportunitiesQuerySchema,
  renewalsQuerySchema,
  searchQuerySchema,
} from '../api/validate.js';
import { buildSearchQuery, mapSearchRow } from '../api/routes/search.js';
import { TENDER_SQL, TENDER_AWARDS_SQL, mapAwardRow } from '../api/routes/tenders.js';
import {
  CONFIDENCE_SCALE,
  RENEWALS_METHODOLOGY,
  buildRenewalsQuery,
  mapRenewalRow,
  sortRenewalRows,
} from '../api/routes/renewals.js';
import {
  COMPANY_AWARDS_SQL,
  FRAMEWORK_CAVEAT,
  OPPORTUNITIES_SQL,
  SCORE_EXPLANATION,
  companyProfileData,
  loadCompany,
  opportunityStatus,
} from '../api/routes/companies.js';
import {
  isZeroResultRefundEndpoint,
  researchBodySchema,
  researchData,
} from '../api/routes/research.js';
import {
  BUYER_AWARD_DATES_SQL,
  BUYER_AWARDS_COUNT_SQL,
  BUYER_AWARDS_SQL,
  BUYER_SQL,
  BUYER_SUPPLIERS_SQL,
  awardDateDivisions,
  computeConcentration,
  computeRecurrence,
  type SupplierRow,
} from '../api/routes/buyers.js';
import { buildPricing } from '../api/routes/pricing.js';
import { creditPackProductId, createCheckoutSession } from '../pay/creem.js';
import { resolveCreditAccount } from '../pay/billing.js';

interface ToolTextResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

function textResult(payload: unknown, isError = false): ToolTextResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function errorResult(code: string, message: string, hint?: string): ToolTextResult {
  return textResult({ error: { code, message, ...(hint ? { hint } : {}) } }, true);
}

/** Structured unpaid response — isError=false so agents parse it as data (SPEC §6). */
function paymentRequiredResult(
  provider: PaymentProvider,
  endpointKey: string,
  reason?: string,
): ToolTextResult {
  const price = provider.price(endpointKey);
  const howToPay =
    provider.name === 'credits'
      ? {
          protocol: 'prepaid_credits',
          mode: 'credits',
          steps: [
            `1. Buy a prepaid credit pack with card via POST /v1/creem/checkout {email, credits: "5"|"10"|"25"} (Creem card checkout; no crypto needed).`,
            '2. Creem emails your API key after payment; retry this tool with client_key set to that key.',
            `3. Each paid tool call debits the prepaid balance for ${endpointKey} ($${price}).`,
            '4. Check your balance with billing_get_balance; buy more credits any time with billing_purchase_credits.',
          ],
          purchase_endpoint: 'POST /v1/creem/checkout',
          mcp_arg: 'client_key',
        }
      : provider.name === 'x402'
      ? {
          protocol: 'x402',
          mode: provider.name,
          steps: [
            `1. Call the REST endpoint (${endpointKey}) without payment → HTTP 402 with a base64 PAYMENT-REQUIRED header (v2) and a body { x402Version: 2, resource, accepts[] } describing the exact USDC requirement.`,
            '2. Create the payment with an x402 client (scheme "exact", EIP-3009 transferWithAuthorization of USDC on the advertised network) and obtain the base64 payment payload.',
            '3. Retry this tool with payment_token set to that base64 payload — the same value a REST client sends as the PAYMENT-SIGNATURE (v2) or X-PAYMENT (v1) header.',
            'Proofs are single-use: the payment is verified AND settled on-chain before the tool runs.',
          ],
          faucet: null,
          mcp_arg: 'payment_token',
          rest_header: 'PAYMENT-SIGNATURE',
        }
      : {
          protocol: 'x402-compatible',
          mode: provider.name,
          steps: [
            `1. POST /v1/dev-faucet with {"endpoint":"${endpointKey}"} → { token, expires_at } (dev mode only).`,
            '2. Retry this tool with payment_token set to the token. Tokens are single-use and expire after 5 minutes.',
            'For REST: send the token as header X-PAYMENT instead.',
          ],
          faucet:
            provider.name === 'dev'
              ? `POST /v1/dev-faucet {"endpoint":"${endpointKey}"}`
              : null,
          mcp_arg: 'payment_token',
          rest_header: 'X-PAYMENT',
        };
  return textResult({
    payment_required: true,
    endpoint: endpointKey,
    price_usd: price,
    ...(reason ? { reason } : {}),
    how_to_pay: howToPay,
  });
}

interface ToolDef {
  endpointKey: string;
  /** Resolve the actual priced endpoint key from args when it depends on an
   *  arg (e.g. the billing bundle amount). Falls back to endpointKey. */
  endpointKeyFor?: (args: Record<string, unknown>) => string;
  description: string;
  /** zod raw shape, WITHOUT payment_token (added centrally). */
  schema: Record<string, z.ZodTypeAny>;
  /**
   * MCP tool annotations — every one of the four hints must be present
   * (OpenAI's directory and other hosts reject tools missing a hint).
   * Values match the handler's actual behaviour:
   *  - readOnlyHint: does the call avoid any state mutation?
   *  - destructiveHint: could it destroy/irreversibly change user data?
   *  - idempotentHint: can the identical call be replayed safely with the
   *    same result (no change of side effects)?
   *  - openWorldHint: does the result depend on external world state (live
   *    data) rather than only the provided arguments?
   */
  hints: {
    readOnly: boolean;
    destructive: boolean;
    idempotent: boolean;
    openWorld: boolean;
  };
  run: (db: Db, args: Record<string, unknown>, config: AppConfig) => Promise<unknown>;
}

const idShape = { id: z.number().int().positive().describe('numeric id from search results') };
const pageShape = {
  page: z.number().int().min(1).default(1),
  size: z.number().int().min(1).max(100).default(20),
};

const TOOLS: Record<string, ToolDef> = {
  search_tenders: {
    endpointKey: 'GET /v1/search',
    description:
      'Search live EU-wide public-sector IT/software/cyber procurement (TED EU-wide award notices above threshold + open TED contract notices deadline>=today + PLACSP Spain when enabled + national below-threshold notices for DE/FR/NL/PL/LV/GR/PT when that ingest is enabled and the source has live records): awards, tenders and contracts. Other EU national portals are not indexed. Omit region (and buyer/company filters) to search all Europe in one shot. Filters: q (full-text), cpv (prefix), buyer, company, region (NUTS place-of-performance, not buyer country), from/to (publication date, YYYY-MM-DD), deadline_from/deadline_to (submission deadline window, YYYY-MM-DD), type=award(default, closed awards)|tender|contract. To prospect OPEN tenders in the next 6 months use type="tender" with deadline_from=<today> and deadline_to=<+6 months>. Rows include deadline, notice_type and status (open|closed). Returns compact rows with ids for the other tools.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: {
      q: z.string().min(1).max(200).optional(),
      cpv: z.string().optional().describe('CPV code or prefix, e.g. "72"'),
      buyer: z.string().min(2).max(200).optional(),
      company: z.string().min(2).max(200).optional(),
      region: z
        .string()
        .optional()
        .describe(
          'NUTS place-of-performance code or prefix, e.g. "ES61"; filters execution location, not buyer country. Omit region to search all Europe in one shot.',
        ),
      from: z.string().optional().describe('Publication date from, YYYY-MM-DD (not the deadline)'),
      to: z.string().optional().describe('Publication date to, YYYY-MM-DD (not the deadline)'),
      deadline_from: z
        .string()
        .optional()
        .describe('Submission deadline from, YYYY-MM-DD (use with type="tender" for open tenders)'),
      deadline_to: z
        .string()
        .optional()
        .describe('Submission deadline to, YYYY-MM-DD (e.g. next 6 months with type="tender")'),
      type: z
        .enum(['award', 'tender', 'contract'])
        .default('award')
        .describe('award = closed award notices (default); tender = tender/contract notices (use deadline filters for open tenders)'),
      ...pageShape,
    },
    run: async (db, args) => {
      const q = searchQuerySchema.parse(args);
      const { text, values } = buildSearchQuery(q);
      const res = await db.query(text, values);
      const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
      return {
        results: res.rows.map((r) => mapSearchRow(q.type, r)),
        page: q.page,
        total,
      };
    },
  },

  get_tender: {
    endpointKey: 'GET /v1/tenders/:id',
    description:
      'Full tender detail by id: buyer, CPVs, deadline, estimated value, all awards/lots with winners, plus provenance (source + TED url).',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: idShape,
    run: async (db, args) => {
      const { id } = idParamSchema.parse(args);
      const tRes = await db.query(TENDER_SQL, [id]);
      if (tRes.rows.length === 0) return { error: { code: 'not_found', message: `Tender ${id} not found` } };
      const t = tRes.rows[0];
      const aRes = await db.query(TENDER_AWARDS_SQL, [id]);
      return {
        id: Number(t.id),
        source_ref: (t.source_ref as string) ?? null,
        notice_type: (t.notice_type as string) ?? null,
        publication_date: dateStr(t.publication_date),
        title: (t.title as string) ?? null,
        description: (t.description as string) ?? null,
        cpv_main: (t.cpv_main as string) ?? null,
        cpv_all: (t.cpv_all as string[]) ?? [],
        procedure_type: (t.procedure_type as string) ?? null,
        deadline: t.deadline ? new Date(t.deadline as string).toISOString() : null,
        status: t.deadline
          ? new Date(t.deadline as string).getTime() > Date.now()
            ? 'open'
            : 'closed'
          : null,
        estimated_value: num(t.estimated_value),
        currency: (t.currency as string) ?? null,
        nuts: (t.nuts as string) ?? null,
        url: publicNoticeUrl((t.source_code as string) ?? null, (t.source_ref as string) ?? null, (t.url as string) ?? null),
        buyer:
          t.b_id != null
            ? {
                id: Number(t.b_id),
                name: String(t.b_name),
                country: (t.b_country as string) ?? null,
                nuts: (t.b_nuts as string) ?? null,
                org_type: (t.b_org_type as string) ?? null,
              }
            : null,
        awards: aRes.rows.map(mapAwardRow),
        provenance: provenanceFor(
          t.source_code as string,
          (t.source_ref as string) ?? null,
          publicNoticeUrl((t.source_code as string) ?? null, (t.source_ref as string) ?? null, (t.url as string) ?? null),
        ),
      };
    },
  },

  get_company: {
    endpointKey: 'GET /v1/companies/:id',
    description:
      'Company profile by id: name, country, NIF, aliases and source identifiers (cross-source identity), plus aggregate stats (wins, total awarded value, top CPVs, top buyers).',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: idShape,
    run: async (db, args) => {
      const { id } = idParamSchema.parse(args);
      const c = await loadCompany(db, id);
      if (!c) return { error: { code: 'not_found', message: `Company ${id} not found` } };
      const data = await companyProfileData(db, c);
      return {
        ...data,
        caveats: [FRAMEWORK_CAVEAT],
        provenance: provenanceFor(c.source_code as string, (c.source_ref as string) ?? null),
      };
    },
  },

  get_company_awards: {
    endpointKey: 'GET /v1/companies/:id/awards',
    description: 'Paginated award history for a company: dates, lots, values, tender + buyer context.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: { ...idShape, ...pageShape },
    run: async (db, args) => {
      const { id } = idParamSchema.parse(args);
      const { page, size } = awardsQuerySchema.parse(args);
      if (!(await loadCompany(db, id))) {
        return { error: { code: 'not_found', message: `Company ${id} not found` } };
      }
      const res = await db.query(COMPANY_AWARDS_SQL, [id, size, (page - 1) * size]);
      const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
      return {
        awards: res.rows.map((r) => ({
          ...mapAwardRow(r),
          tender: {
            id: r.t_id != null ? Number(r.t_id) : null,
            source_ref: (r.t_ref as string) ?? null,
            title: (r.t_title as string) ?? null,
            cpv_main: (r.t_cpv as string) ?? null,
            publication_date: dateStr(r.t_pubdate),
            buyer: r.t_buyer_id != null ? { id: Number(r.t_buyer_id), name: String(r.t_buyer_name) } : null,
          },
        })),
        page,
        total,
      };
    },
  },

  get_company_opportunities: {
    endpointKey: 'GET /v1/companies/:id/opportunities',
    description:
      'OPEN tenders (submission deadline in the future) matching a company\'s historical CPV/buyer profile, with a deterministic similarity score (explained in score_explanation). Award notices and expired deadlines are never returned.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: { ...idShape, ...pageShape },
    run: async (db, args) => {
      const { id } = idParamSchema.parse(args);
      const { page, size } = opportunitiesQuerySchema.parse(args);
      if (!(await loadCompany(db, id))) {
        return { error: { code: 'not_found', message: `Company ${id} not found` } };
      }
      const res = await db.query(OPPORTUNITIES_SQL, [id, size, (page - 1) * size]);
      const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
      return {
        opportunities: res.rows.map((r) => ({
          id: Number(r.id),
          source_ref: (r.source_ref as string) ?? null,
          title: (r.title as string) ?? null,
          publication_date: dateStr(r.publication_date),
          deadline: r.deadline ? new Date(r.deadline as string).toISOString() : null,
          status: opportunityStatus(r.deadline),
          cpv_main: (r.cpv_main as string) ?? null,
          estimated_value: num(r.estimated_value),
          currency: (r.currency as string) ?? null,
          nuts: (r.nuts as string) ?? null,
          url: publicNoticeUrl((r.source_code as string) ?? null, (r.source_ref as string) ?? null, (r.url as string) ?? null),
          buyer: r.buyer_id != null ? { id: Number(r.buyer_id), name: String(r.buyer_name) } : null,
          score: Number(r.score),
          same_buyer: r.same_buyer === true,
          same_cpv: r.same_cpv === true,
        })),
        page,
        total,
        score_explanation: SCORE_EXPLANATION,
      };
    },
  },

  get_buyer_history: {
    endpointKey: 'GET /v1/buyers/:id/history',
    description:
      'Buyer profile by id: award history, supplier concentration (top-supplier share) and per-CPV-division recurrence (median months between awards).',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: idShape,
    run: async (db, args) => {
      const { id } = idParamSchema.parse(args);
      const bRes = await db.query(BUYER_SQL, [id]);
      if (bRes.rows.length === 0) return { error: { code: 'not_found', message: `Buyer ${id} not found` } };
      const b = bRes.rows[0];
      const [awardsRes, awardsCount, suppliersRes, datesRes] = await Promise.all([
        db.query(BUYER_AWARDS_SQL, [id]),
        db.query(BUYER_AWARDS_COUNT_SQL, [id]),
        db.query(BUYER_SUPPLIERS_SQL, [id]),
        db.query(BUYER_AWARD_DATES_SQL, [id]),
      ]);
      const totalAwards = Number(awardsCount.rows[0]?.n ?? 0);
      const supplierRows: SupplierRow[] = suppliersRes.rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        wins: Number(r.wins),
        total_value: num(r.total_value),
      }));
      return {
        id: Number(b.id),
        source_ref: (b.source_ref as string) ?? null,
        name: String(b.name),
        country: (b.country as string) ?? null,
        nuts: (b.nuts as string) ?? null,
        org_type: (b.org_type as string) ?? null,
        awards: awardsRes.rows.map((r) => ({
          ...mapAwardRow(r),
          tender: {
            id: r.t_id != null ? Number(r.t_id) : null,
            source_ref: (r.t_ref as string) ?? null,
            title: (r.t_title as string) ?? null,
            cpv_main: (r.t_cpv as string) ?? null,
          },
        })),
        awards_total: totalAwards,
        awards_returned: awardsRes.rows.length,
        supplier_concentration: computeConcentration(supplierRows),
        recurrence: computeRecurrence(awardDateDivisions(datesRes.rows)),
        provenance: provenanceFor(b.source_code as string, (b.source_ref as string) ?? null),
      };
    },
  },

  get_renewals: {
    endpointKey: 'GET /v1/renewals',
    description:
      'Forecast signals for likely re-tenders. duration_expiry and framework_expiry are contract-end signals. recurrence is the buyer award pattern for a CPV division, not a contract expiry. Rows are ordered by that type, then window closeness, and carry buyer country/NUTS, incumbent country and contract place of performance (nuts). Zero or negative amounts are null; framework amounts are ceilings. Filters: cpv (prefix), buyer, region (NUTS code or prefix, e.g. "DE": contract performed there or buyer seated there), window_months (default 12, max 36), min_confidence=low|medium|high.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: {
      cpv: z.string().optional(),
      buyer: z.string().min(2).max(200).optional(),
      region: z
        .string()
        .optional()
        .describe(
          'NUTS code or prefix, e.g. "DE" or "ES61": keeps signals whose contract is performed there or whose buyer is seated there. A two-letter country also matches every buyer of that country. Omit for all Europe.',
        ),
      window_months: z.number().int().min(1).max(36).default(12),
      min_confidence: z.enum(['low', 'medium', 'high']).default('low'),
      country: z.string().optional().describe('Alias for region.'),
      limit: z.number().int().min(1).max(100).optional().describe('Alias for size.'),
      // No .default() on page/size here: the MCP SDK applies zod defaults to
      // tool arguments BEFORE run() executes, which would inject size=20 and
      // defeat the `limit` alias (applyQueryAliases copies an alias only when
      // size is absent). renewalsQuerySchema fills the page/size defaults
      // after normalizing aliases, so REST and MCP behave the same.
      page: z.number().int().min(1).optional().describe('1-based page (default 1)'),
      size: z.number().int().min(1).max(100).optional().describe('Rows per page, up to 100 (default 20)'),
    },
    run: async (db, args) => {
      const { client_key: _clientKey, payment_token: _paymentToken, ...query } = args;
      const q = renewalsQuerySchema.parse(query);
      const { text, values } = buildRenewalsQuery(q);
      const res = await db.query(text, values);
      const total = res.rows.length > 0 ? Number(res.rows[0].total_count) : 0;
      return {
        renewals: sortRenewalRows(res.rows.map(mapRenewalRow)),
        page: q.page,
        total,
        methodology: RENEWALS_METHODOLOGY,
        confidence_scale: [...CONFIDENCE_SCALE],
      };
    },
  },

  get_pricing: {
    endpointKey: 'GET /v1/pricing',
    description: 'Machine-readable price ladder for all endpoints/tools plus the payment flow. Always free.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: false },
    schema: {},
    run: async (_db, _args, config) => buildPricing(config.paymentsMode, config.creem),
  },

  research: {
    endpointKey: 'POST /v1/research',
    description:
      'High-level EU public procurement intelligence for a topic: recent tenders, relevant renewal signals, company opportunities and active buyers, each with evidence and an evidence-strength confidence label. ' +
      'Deterministic over the EU Tenders AI database (no LLM). Costs $0.50 per call from prepaid credits. ' +
      'Use when an agent needs a research brief on a topic rather than raw rows from search_tenders/get_renewals.',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: true },
    schema: {
      query: z
        .string()
        .min(1)
        .max(200)
        .describe('topic to research (matches tender full-text, company/buyer names, renewal signals)'),
      limit: z.number().int().min(1).max(10).default(5).describe('max findings to return'),
    },
    run: async (db, args) => {
      const { query, limit } = researchBodySchema.parse(args);
      return researchData(db, query, limit);
    },
  },

  billing_get_balance: {
    endpointKey: 'GET /v1/billing',
    description:
      'Check the prepaid API credit balance for an API key (in cents and USD). Always free. Returns not_found when no credit account exists yet — buy credits via billing_purchase_credits (Creem card checkout).',
    hints: { readOnly: true, destructive: false, idempotent: true, openWorld: false },
    schema: {
      client_key: z
        .string()
        .min(1)
        .max(200)
        .describe('API key received by email after a Creem credit-pack purchase (the same key sent as x-client-key)'),
    },
    run: async (db, args) => {
      const { client_key } = args as { client_key?: string };
      if (typeof client_key !== 'string' || client_key.length === 0) {
        return { error: { code: 'invalid_query', message: 'client_key is required' } };
      }
      const account = await resolveCreditAccount(db, client_key);
      if (!account) {
        return {
          error: {
            code: 'not_found',
            message: `No credit account for API key "${client_key}". Buy credits with card via Creem (POST /v1/creem/checkout {email, credits: "5"|"10"|"25"}).`,
          },
        };
      }
      return {
        client_key,
        balance_cents: account.balance_cents,
        balance_usd: (account.balance_cents / 100).toFixed(2),
      };
    },
  },

  billing_purchase_credits: {
    endpointKey: 'GET /v1/pricing',
    description:
      'Create a Creem card checkout URL to buy a prepaid API credit pack ($5, $10 or $25). Returns the checkout_url; after payment Creem emails the API key (or reuses your existing account key). Send that key as client_key on paid tools.',
    hints: { readOnly: false, destructive: false, idempotent: false, openWorld: false },
    schema: {
      email: z.string().email().describe('email for the Creem checkout and API key delivery'),
      amount: z
        .union([z.literal(5), z.literal(10), z.literal(25), z.literal('5'), z.literal('10'), z.literal('25')])
        .transform((v) => String(v))
        .describe('credit pack amount in USD: 5, 10 or 25'),
    },
    run: async (_db, args, config) => {
      const { email, amount } = args as { email?: string; amount?: string };
      const pack = String(amount) as CreditPack;
      if (!email || !(pack in CREDIT_PACKS)) {
        return { error: { code: 'invalid_query', message: 'email and amount (5, 10 or 25) are required' } };
      }
      if (!config.creem?.enabled) {
        return { error: { code: 'not_found', message: 'Creem credit checkout is not enabled on this deployment.' } };
      }
      const productId = creditPackProductId(config.creem, pack);
      if (!productId) {
        return { error: { code: 'invalid_query', message: `Credit pack $${pack} is not connected to checkout.` } };
      }
      const url = await createCheckoutSession(config, {
        email,
        productId,
        successUrl: `${config.baseUrl.replace(/\/+$/, '')}/?checkout=success`,
        cancelUrl: `${config.baseUrl.replace(/\/+$/, '')}/pricing`,
      });
      return {
        checkout_url: url,
        amount_usd: (CREDIT_PACKS[pack] / 100).toFixed(2),
        note: 'Open checkout_url to pay by card with Creem; your API key and credits arrive after payment.',
      };
    },
  },
};

// --- P0.7 tool-call observability ------------------------------------------------
// Lightweight arg → request_logs field extraction. `company`/`buyer` carry the
// numeric entity id as text for the get_* tools (matches the REST hook which
// stores params.id in the same columns). search_tenders exposes q/cpv/buyer/
// company filters directly.

const TOOL_ARG_FIELDS: Record<string, { q?: string; cpv?: string; buyer?: string; company?: string }> = {
  search_tenders: { q: 'q', cpv: 'cpv', buyer: 'buyer', company: 'company' },
  get_renewals: { cpv: 'cpv', buyer: 'buyer' },
  research: { q: 'query' },
  get_company: { company: 'id' },
  get_company_awards: { company: 'id' },
  get_company_opportunities: { company: 'id' },
  get_buyer_history: { buyer: 'id' },
};

function extractToolFields(
  name: string,
  args: Record<string, unknown>,
): { q: string | null; cpv: string | null; buyer: string | null; company: string | null } {
  const map = TOOL_ARG_FIELDS[name];
  if (!map) return { q: null, cpv: null, buyer: null, company: null };
  const pick = (k?: string): string | null => (k ? strField(args[k]) : null);
  return { q: pick(map.q), cpv: pick(map.cpv), buyer: pick(map.buyer), company: pick(map.company) };
}

/** true when the tool result came back with an empty result set. */
function isEmptyResult(data: unknown): boolean {
  if (data === null || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  for (const key of ['results', 'awards', 'opportunities', 'renewals', 'findings']) {
    if (Array.isArray(obj[key])) return obj[key].length === 0;
  }
  return false;
}

/** HTTP-ish status for a tool error code (request_logs.status is int). */
function statusForError(code: string): number {
  if (code === 'not_found') return 404;
  if (code === 'invalid_query') return 400;
  if (code === 'trial_exhausted') return 403;
  return 500;
}

interface ToolLogOpts {
  clientIp?: string;
  clientKey?: string;
  status: number;
  error?: string;
  zeroResult: boolean;
  latencyMs: number;
  paid: boolean;
  /** USD price charged for the call ('0.00' for free tools, migration 014). */
  priceUsd?: string;
  /** Rail that took the money ('credit' | 'trial' | 'creem' | 'x402' | 'dev'). */
  provider?: string;
  /** true when the charge was given back after an internal failure. */
  refunded?: boolean;
}

/** Fire-and-forget request_logs write for a finished MCP tool call. */
function toolCallLog(
  db: Db,
  log: Logger,
  config: AppConfig,
  name: string,
  args: Record<string, unknown>,
  opts: ToolLogOpts,
): void {
  logRequest(db, log, {
    client_key: opts.clientKey ?? (opts.clientIp ? hashIp(opts.clientIp, config.operatorKey) : null),
    endpoint: `mcp:${name}`,
    method: 'POST',
    status: opts.status,
    latency_ms: opts.latencyMs,
    ...extractToolFields(name, args),
    error: opts.error ?? null,
    paid: opts.paid,
    price_usd: opts.priceUsd ?? null,
    payment_provider: opts.provider ?? null,
    refunded: opts.refunded ?? false,
    zero_result: opts.zeroResult,
    user_agent: null,
    source: 'mcp',
  });
}

// --- server construction ---------------------------------------------------------

export interface McpServerOpts {
  /** client IP, used to derive the pseudonymous client_key when no payment was made */
  clientIp?: string;
  log?: Logger;
  /** Prepaid key supplied by the transport (x-client-key or Authorization:
   *  Bearer) instead of a tool argument, so it never enters the model context. */
  headerClientKey?: string;
}

/** Prepaid API key from the HTTP headers of an /mcp request, if any.
 *  x-client-key wins over Authorization: Bearer; unknown shapes are ignored. */
export function mcpHeaderClientKey(headers: Record<string, unknown>): string | undefined {
  const raw = headers['x-client-key'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first === 'string' && first.trim().length > 0) return first.trim();
  const auth = headers['authorization'];
  const a = Array.isArray(auth) ? auth[0] : auth;
  if (typeof a === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(a.trim());
    if (match && match[1].trim().length > 0) return match[1].trim();
  }
  return undefined;
}

/** Build the MCP server with all 11 tools registered. Exported for tests. */
export function buildMcpServer(
  provider: PaymentProvider,
  db: Db,
  config: AppConfig,
  opts: McpServerOpts = {},
): McpServer {
  const log = opts.log ?? createLogger(config.logLevel);
  const clientIp = opts.clientIp;
  const server = new McpServer(
    { name: 'licita', version: '0.1.0' },
    {
      instructions:
        'Live coverage: renewal radar for software/IT (CPV 48 and 72). TED covers EU member-state buyers above threshold (award notices and open contract notices). The United Kingdom is not covered. Below-threshold national sources are PLACSP Spain plus enabled national adapters that currently have live records. Other EU national portals are not indexed. Live counts are on /status and GET /v1/demo source_metadata. ' +
        'To find tenders across all Europe in one shot, call search_tenders without region. ' +
        'To prospect OPEN tenders in the next 6 months use type="tender" with deadline_from=<today YYYY-MM-DD> and deadline_to=<+6 months YYYY-MM-DD>; from/to filter publication date, not the deadline. ' +
        'Rows include deadline, notice_type and status (open|closed). region filters place-of-performance NUTS, not buyer country. ' +
        'get_renewals accepts region (NUTS code or prefix, e.g. "DE") and rows carry buyer country/NUTS, incumbent country and contract place of performance; get_company_opportunities returns OPEN tenders only. ' +
        'research interprets the topic first (country names become a region filter, domain words expand to cross-language phrases; literal topic tried first) and refunds a charge when the brief has zero findings. ' +
        'Spanish public procurement intelligence (IT/software/cyber CPV 72*/48*). ' +
        'Most tools are paid per call from a prepaid credit balance. If a tool returns {"payment_required": true, ...}, ' +
        'follow its how_to_pay steps: buy a credit pack with card through Creem (billing_purchase_credits or POST ' +
        '/v1/creem/checkout), then send the API key emailed after payment as client_key on every paid tool — ' +
        'or send it once per /mcp request as the x-client-key header (or Authorization: Bearer <key>) so it stays out of the model context. ' +
        'Start with get_pricing (free) and search_tenders to discover ids.',
    },
  );

  for (const [name, def] of Object.entries(TOOLS)) {
    const paidTool = provider.price(def.endpointKey) !== '0.00';
    server.registerTool(
      name,
      {
        description: `[${def.endpointKey} — $${provider.price(def.endpointKey)}] ${def.description}`,
        annotations: {
          readOnlyHint: def.hints.readOnly,
          destructiveHint: def.hints.destructive,
          idempotentHint: def.hints.idempotent,
          openWorldHint: def.hints.openWorld,
        },
        inputSchema: {
          ...def.schema,
          ...(config.paymentsMode !== 'credits'
            ? {
                payment_token: z
                  .string()
                  .optional()
                  .describe('Legacy/dev-only payment token seam. Production paid calls use client_key with prepaid credits.'),
              }
            : {}),
          ...(paidTool && !def.schema.client_key
            ? {
                client_key: z
                  .string()
                  .optional()
                  .describe(
                    'Prepaid credit API key emailed after a Creem credit-pack purchase (same value sent as x-client-key on REST). Paid calls debit this account balance.',
                  ),
              }
            : {}),
        },
      },
      async (args) => {
        const { payment_token: token, ...rest } = args as Record<string, unknown> & {
          payment_token?: string;
        };
        // An explicit client_key argument wins; otherwise the transport-supplied
        // header key pays the call without the key entering the model context.
        const argClientKey =
          typeof rest.client_key === 'string' && rest.client_key.length > 0 ? rest.client_key : undefined;
        const client_key = argClientKey ?? opts.headerClientKey;
        const endpointKey = def.endpointKeyFor ? def.endpointKeyFor(rest) : def.endpointKey;
        const started = Date.now();
        let clientKey: string | undefined;
        let chargedProvider: string | undefined;
        let refundable: ReturnType<typeof buildRefundableCharge>;
        try {
          const price = provider.price(endpointKey);
          let paid = price !== '0.00';
          const hasClientKey = typeof client_key === 'string' && client_key.length > 0;
          let debited = false;
          if (paid && hasClientKey) {
            const debit = await tryCreditDebit(db, endpointKey, price, client_key, config.baseUrl, config.trialEnabled);
            if (debit.ok) {
              clientKey = debit.clientKey;
              chargedProvider = debit.provider;
              refundable = buildRefundableCharge(endpointKey, debit);
              debited = true;
            } else if (debit.errorCode === 'trial_exhausted' && debit.message) {
              // B1.3: quota gate → 403, never the 402 payment gate. Log the
              // hash-on-log label (Decision 6); the raw key never leaves the client.
              toolCallLog(db, log, config, name, rest, {
                clientIp,
                clientKey: hashKeyLog(client_key),
                status: 403,
                error: 'trial_exhausted',
                zeroResult: false,
                latencyMs: Date.now() - started,
                priceUsd: price,
                paid: false,
              });
              return errorResult(debit.errorCode, debit.message, debit.hint);
            }
          }
          if (paid && !debited) {
            if (typeof token !== 'string' || token.length === 0) {
              toolCallLog(db, log, config, name, rest, {
                clientIp,
                status: 402,
                error: 'payment_required',
                zeroResult: false,
                latencyMs: Date.now() - started,
                priceUsd: price,
                paid: false,
              });
              return paymentRequiredResult(provider, endpointKey);
            }
            const v = await provider.verify(token, endpointKey);
            if (!v.ok) {
              toolCallLog(db, log, config, name, rest, {
                clientIp,
                status: 402,
                error: 'payment_required',
                zeroResult: false,
                latencyMs: Date.now() - started,
                priceUsd: price,
                paid: false,
              });
              return paymentRequiredResult(provider, endpointKey, v.reason ?? 'invalid');
            }
            clientKey = v.clientKey;
            chargedProvider = provider.name;
          }
          const data = await def.run(db, rest, config);
          if (data !== null && typeof data === 'object' && 'error' in (data as Record<string, unknown>)) {
            const err = (data as { error: { code?: string; message?: string } }).error;
            const code = err.code ?? 'not_found';
            toolCallLog(db, log, config, name, rest, {
              clientIp,
              clientKey,
              status: statusForError(code),
              error: code,
              zeroResult: false,
              latencyMs: Date.now() - started,
              paid,
              priceUsd: price,
              ...(chargedProvider ? { provider: chargedProvider } : {}),
            });
            return errorResult(code, err.message ?? 'not found');
          }
          const zero = isEmptyResult(data);
          // A zero-result research brief is refunded: the caller paid for
          // evidence that does not exist. Exactly once, keyed by the debit proof.
          let refunded = false;
          if (zero && paid && refundable && isZeroResultRefundEndpoint(endpointKey)) {
            try {
              refunded = await refundCharge(db, refundable);
              if (refunded) paid = false;
              log.info('payment_refund', {
                endpoint: refundable.endpoint,
                provider: refundable.provider,
                amount_cents: refundable.amountCents,
                refunded,
              });
            } catch (refundErr) {
              log.warn('payment_refund_failed', {
                endpoint: refundable.endpoint,
                provider: refundable.provider,
                error: String(refundErr),
              });
            }
          }
          toolCallLog(db, log, config, name, rest, {
            clientIp,
            clientKey,
            status: 200,
            zeroResult: zero,
            latencyMs: Date.now() - started,
            paid,
            priceUsd: price,
            ...(chargedProvider ? { provider: chargedProvider } : {}),
            ...(refunded ? { refunded: true } : {}),
          });
          const refundableEndpoint = isZeroResultRefundEndpoint(endpointKey);
          return textResult({
            data,
            meta: {
              request_id: randomUUID(),
              price_usd: price,
              paid,
              ...(refundableEndpoint
                ? { refunded, ...(refunded ? { refund_reason: 'no_findings' } : {}) }
                : {}),
            },
          });
        } catch (err) {
          // The debit was committed before the tool ran: an internal failure
          // must give the money back (same exactly-once rule as the REST path).
          let refunded = false;
          if (refundable) {
            try {
              refunded = await refundCharge(db, refundable);
              log.info('payment_refund', {
                endpoint: refundable.endpoint,
                provider: refundable.provider,
                amount_cents: refundable.amountCents,
                refunded,
              });
            } catch (refundErr) {
              log.warn('payment_refund_failed', {
                endpoint: refundable.endpoint,
                provider: refundable.provider,
                error: String(refundErr),
              });
            }
          }
          toolCallLog(db, log, config, name, rest, {
            clientIp,
            clientKey,
            status: 500,
            error: 'internal',
            zeroResult: false,
            latencyMs: Date.now() - started,
            paid: provider.price(endpointKey) !== '0.00',
            priceUsd: provider.price(endpointKey),
            refunded,
            ...(chargedProvider ? { provider: chargedProvider } : {}),
          });
          return errorResult(
            'internal',
            `Tool ${name} failed: ${err instanceof Error ? err.message : String(err)}`,
            'Retry; if it persists, check arguments against the tool schema.',
          );
        }
      },
    );
  }

  return server;
}

/**
 * Mount a streamable-HTTP MCP endpoint at /mcp (the transport itself is free —
 * payment is per tool call). Uses the payment runtime initialized by
 * buildServer (initPayments); mountMcp never owns initialization.
 *
 * Stateless mode: the SDK requires a fresh transport per request
 * ("Stateless transport cannot be reused across requests"), so each HTTP
 * request gets its own McpServer + transport pair, closed when the connection
 * ends. This matches the SDK's simpleStatelessStreamableHttp pattern.
 */
export function mountMcp(app: FastifyInstance, config: AppConfig, db: Db): void {
  const provider = getPaymentProvider();
  const log = createLogger(config.logLevel);

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/mcp',
    handler: async (req, reply) => {
      // Discovery handshake observability: initialize + tools/list are the
      // "an agent discovered this server" signals (the transport itself is
      // free; tool calls are already logged by toolCallLog). Logged with the
      // same pseudonymous client_key (sha256(ip + OPERATOR_KEY)) and source
      // 'mcp' as tool calls, so discovery is countable without storing IPs.
      logMcpHandshake(req, db, log, config);
      reply.hijack();
      const server = buildMcpServer(provider, db, config, {
        clientIp: req.ip,
        log,
        headerClientKey: mcpHeaderClientKey(req.headers as Record<string, unknown>),
      });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      reply.raw.on('close', () => {
        void transport.close().catch(() => undefined);
        void server.close().catch(() => undefined);
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req.raw, reply.raw, req.body);
      } catch (err) {
        if (!reply.raw.headersSent) {
          reply.raw.writeHead(500, { 'content-type': 'application/json' });
          reply.raw.end(
            JSON.stringify({
              jsonrpc: '2.0',
              error: { code: -32603, message: `MCP transport error: ${String(err)}` },
              id: null,
            }),
          );
        } else {
          reply.raw.end();
        }
      }
    },
  });
}

/**
 * Log an MCP handshake (initialize / tools/list) as a request_logs row with
 * source='mcp', so discovery signals are countable per pseudonymous client.
 * The MCP JSON-RPC body may be a single object or a batch array; only the
 * session-establishing methods are logged (they are cheap and agent-driven;
 * ping/notifications would add noise). Fire-and-forget via logRequest.
 */
function logMcpHandshake(
  req: FastifyRequest,
  db: Db,
  log: Logger,
  config: AppConfig,
): void {
  const body = req.body as unknown;
  const methods = Array.isArray(body)
    ? body.map((m) => (m && typeof m === 'object' ? (m as { method?: unknown }).method : undefined))
    : body && typeof body === 'object'
      ? [(body as { method?: unknown }).method]
      : [];
  for (const method of methods) {
    if (method !== 'initialize' && method !== 'tools/list') continue;
    logRequest(db, log, {
      client_key: hashIp(req.ip, config.operatorKey),
      endpoint: `mcp:${String(method)}`,
      method: req.method === 'GET' ? 'GET' : 'POST',
      status: 200,
      latency_ms: 0, // handshake is fire-and-forget; the row marks the attempt
      paid: false,
      user_agent: strField(req.headers['user-agent']),
      source: 'mcp',
    });
  }
}
