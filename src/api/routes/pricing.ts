// GET /v1/pricing — free, machine-readable price ladder + payment flow (SPEC §5/§6).

import type { FastifyReply, FastifyRequest } from 'fastify';
import { CREDIT_PACKS, ENDPOINT_PRICES, type CreditPack } from '../../domain/types.js';
import { creditPackProductId } from '../../pay/creem.js';
import { envelope, type RouteCtx } from './common.js';

export interface PricingEntry {
  endpoint: string;
  price_usd: string;
  free: boolean;
}

/** Net subscription prices. Creem, as merchant of record, applies VAT or EU B2B reverse charge. */
const SUBSCRIPTION_VAT_NOTE =
  'Subscription prices exclude VAT. Applicable VAT, or EU B2B reverse charge with a valid VAT ID, is handled at Creem checkout.';

/** Pure builder (unit-tested). @param creem creem deploy state (B2.6):
 *  pricing is honest — the subscription arm reflects the actual deployment:
 *  disabled → available:false; enabled → the CONFIGURED monthly price. */
export function buildPricing(
  paymentsMode: string,
  creem?: { enabled: boolean; priceCents: number; creditPacks?: { pack5: string; pack10: string; pack25: string } },
): {
  currency: string;
  payments_mode: string;
  endpoints: PricingEntry[];
  payment_flow: Record<string, unknown>;
  billing: Record<string, unknown>;
  subscription: Record<string, unknown>;
} {
  const packs = Object.entries(CREDIT_PACKS).map(([pack, cents]) => {
    const productId = creem?.enabled ? creditPackProductId(creem as never, pack as CreditPack) : '';
    return {
      pack,
      credits_usd: (cents / 100).toFixed(2),
      amount_usd: (cents / 100).toFixed(2),
      available: productId.length > 0,
      purchase_endpoint: 'POST /v1/creem/checkout',
    };
  });
  return {
    currency: 'USD',
    payments_mode: paymentsMode,
    endpoints: Object.entries(ENDPOINT_PRICES).map(([endpoint, price]) => ({
      endpoint,
      price_usd: price,
      free: price === '0.00',
    })),
    billing: {
      mechanism: 'prepaid_credits',
      provider: 'creem',
      bundles: packs,
      purchase_endpoint: 'POST /v1/creem/checkout',
      balance_endpoint: 'GET /v1/billing',
      usage: 'Send the API key you receive by email as x-client-key on every priced request to pay from balance.',
      payment: 'Prepaid credit packs are paid by card through Creem (Merchant of Record); no subscription is required.',
    },
    subscription:
      creem?.enabled === true
        ? {
            available: true,
            provider: 'creem',
            currency: 'EUR',
            price_monthly_cents: creem.priceCents,
            price_monthly: (creem.priceCents / 100).toFixed(2),
            vat_note: SUBSCRIPTION_VAT_NOTE,
            checkout_endpoint: 'POST /v1/creem/checkout',
            mechanics:
              'Creem subscriptions cover the Radar/Pro/Team plans. API calls consume separately purchased prepaid credits with the API key sent as x-client-key.',
          }
        : {
            available: false,
            provider: 'creem',
            vat_note: SUBSCRIPTION_VAT_NOTE,
            reason: 'Creem billing is not enabled on this deployment (CREEM_ENABLED=false).',
          },
    payment_flow: {
      protocol: 'prepaid_credits',
      provider: 'creem',
      steps: [
        '1. Buy a prepaid credit pack with card via POST /v1/creem/checkout { email, credits: "5"|"10"|"25" } (Creem Checkout, Merchant of Record).',
        '2. After payment Creem calls POST /v1/creem/webhook; the credit pack is added to the account and the API key is emailed on first purchase.',
        '3. Call any priced endpoint with header x-client-key: <API key>; each call debits the prepaid balance atomically.',
        '4. Without a valid key or sufficient balance the endpoint answers HTTP 402 with a JSON hint to buy more credits via Creem. Check balance at GET /v1/billing.',
      ],
      purchase_endpoint: 'POST /v1/creem/checkout',
      client_key_header: 'x-client-key',
      balance_endpoint: 'GET /v1/billing',
    },
  };
}

export function pricingHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    return reply.send(envelope(req, buildPricing(ctx.config.paymentsMode, ctx.config.creem)));
  };
}
