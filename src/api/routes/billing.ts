// Billing routes (P2 prepaid credit bundles). GET /v1/billing is free and
// reads the balance for the x-client-key header. POST /v1/billing/credits/:amount
// (amount ∈ 5|10|25) is a PRICED endpoint: paymentPreHandler enforces the
// x402/dev proof and records the payment row; this handler then credits the
// account. The bundle endpoints never debit (they top up) — replay is blocked
// by the provider's unique payments.proof insert.
//
// B2.3/B2.5 (fiat-revenue-rails): Creem MoR surface, flag-gated by
// CREEM_ENABLED (off → 404):
//  - POST /v1/creem/webhook  — signature-verified checkout completion.
//  - POST /v1/creem/checkout — creates a Creem checkout session (303 URL).

import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { envelope, HttpError, validate, type RouteCtx } from './common.js';
import { withTransaction } from '../../db/client.js';
import { completeCheckoutTx, completeCreditPurchaseTx, extendSubscription, resolveCreditAccount } from '../../pay/billing.js';
import { enrolPlanBuyer, radarMetadata, radarSelectionFrom, type RadarSelection } from '../../domain/radar-subscription.js';
import { demoRequestSchema } from './demo.js';
import {
  acceptsCreemProduct,
  checkoutCompleted,
  checkoutProductId,
  createCheckoutSession,
  creditPackForProduct,
  creditPackProductId,
  eventMetadata,
  planForProduct,
  planProductId,
  subscriptionEmail,
  subscriptionPeriod,
  verifyWebhookSignature,
  type CreemInterval,
  type CreemPlan,
} from '../../pay/creem.js';
import type { CreditPack } from '../../domain/types.js';
import { notifyCreditPackKey, notifyPlanWelcome, notifySubscriberKey } from '../../obs/notify.js';

// --- Creem MoR surface (B2.3/B2.5) ----------------------------------------

/** A blank filter is an explicit "any" here, so '' must survive validation. */
function blankOr<T extends z.ZodTypeAny>(schema: T) {
  return z.union([z.string().trim().length(0), schema]);
}

export const creemCheckoutSchema = z.object({
  email: z.string().trim().email('email must be a valid email address'),
  /** Where Creem returns the subscriber after payment. Defaults to
   *  {baseUrl}/?checkout=success (Decision 8) when omitted. */
  successUrl: z.string().url('successUrl must be an absolute URL').optional(),
  /** Where Creem returns the subscriber after cancel. Defaults to
   *  {baseUrl}/pricing (Decision 8) when omitted. */
  cancelUrl: z.string().url('cancelUrl must be an absolute URL').optional(),
  /** Public SME plan. Omitted = the legacy CREEM_PRODUCT_ID checkout. */
  plan: z.enum(['radar', 'pro', 'team']).optional(),
  /** monthly (default) or annual. Team has no annual price. */
  interval: z.enum(['monthly', 'annual']).optional(),
  /** One-time prepaid API credit pack ($5/$10/$25). Mutually exclusive with plan. */
  credits: z.enum(['5', '10', '25']).optional(),
  /** Weekly radar filters for a plan, same values as the free signup. */
  cpv: blankOr(demoRequestSchema.shape.cpv),
  region: blankOr(demoRequestSchema.shape.region),
  locale: demoRequestSchema.shape.locale,
});

export const creemCheckoutValidation = validate(creemCheckoutSchema, 'body');

function creemDisabled(): HttpError {
  return new HttpError(404, 'not_found', 'Creem billing is not enabled on this deployment.');
}

/**
 * POST /v1/creem/webhook — Creem sends signed events here. Verifies the
 * HMAC signature (raw-body HMAC-SHA256) against CREEM_WEBHOOK_SECRET,
 * then completes checkout for checkout.completed events.
 *
 * Idempotency (C1.1): the event id is INSERTed into webhook_events (event_id
 * UNIQUE) in the same transaction as the account changes. A failure rolls both
 * back and answers 500, so Creem's retry is processed as new. A duplicate, even
 * one that arrives while the first is still running, waits for the row and
 * returns 200 {ok:true, replay:true}. Emails go out only after the commit.
 *
 * 200 {ok:true} / {ok:true, replay:true} after successful processing;
 * 400 unparseable; 401 bad signature; 404 when CREEM_ENABLED=false.
 * subscription.paid extends an existing account to the newly paid period.
 * Other events are acknowledged without side effects.
 */
export function creemWebhookHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const creem = ctx.config.creem;
    if (!creem?.enabled) {
      throw creemDisabled();
    }
    const sig = req.headers['creem-signature'];
    const signature = Array.isArray(sig) ? sig[0] : sig;
    if (!req.rawBody) {
      throw new HttpError(400, 'invalid_query', 'Webhook requires a raw JSON body.');
    }
    let event: Record<string, unknown>;
    try {
      event = verifyWebhookSignature(req.rawBody, signature ?? '', creem.webhookSecret);
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new HttpError(400, 'invalid_query', 'Webhook body is not valid JSON.');
      }
      throw new HttpError(401, 'invalid_signature', 'Creem webhook signature verification failed.');
    }
    const eventId = typeof event.id === 'string' ? event.id : '';
    const eventType = typeof event.eventType === 'string' ? event.eventType : 'unknown';
    // Emails, metrics and radar enrolment: run only once the changes are saved.
    const afterCommit: Array<() => void | Promise<void>> = [];

    const outcome = await withTransaction(ctx.db, async (tx) => {
      // The SELECT covers pg-mem, which returns a row even on conflict. In
      // PostgreSQL the INSERT alone decides, including concurrent deliveries.
      const seen = await tx.query('SELECT event_id FROM webhook_events WHERE event_id = $1', [eventId]);
      if (seen.rows.length > 0) return 'replay';
      const claimed = await tx.query(
        `INSERT INTO webhook_events (event_id, type, status, requested_at)
         VALUES ($1, $2, 'completed', $3)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [eventId, eventType, new Date().toISOString()],
      );
      if (claimed.rows.length === 0) return 'replay';

      if (event.eventType === 'checkout.completed') {
        let completed: ReturnType<typeof checkoutCompleted>;
        try {
          completed = checkoutCompleted(event);
        } catch {
          await tx.query(
            `UPDATE webhook_events SET status = 'failed', updated_at = now() WHERE event_id = $1`,
            [eventId],
          );
          return 'malformed';
        }
        const mailConfig = {
          notifyEmail: ctx.config.notifyEmail,
          resendApiKey: ctx.config.resendApiKey,
          resendFrom: ctx.config.resendFrom,
          baseUrl: ctx.config.baseUrl,
        };
        const productId = checkoutProductId(event);
        const creditPack = creditPackForProduct(creem, productId);
        if (creditPack) {
          const { issuedKey } = await completeCreditPurchaseTx(tx, ctx.config, {
            email: completed.email,
            pack: creditPack,
            eventId: completed.eventId,
          });
          afterCommit.push(() => {
            if (issuedKey) notifyCreditPackKey(req.log, completed.email, issuedKey, creditPack, mailConfig);
            ctx.metrics.inc('credit_purchase_total');
          });
        } else if (!acceptsCreemProduct(creem, productId)) {
          // Known-but-unconfigured products must not grant kind=creem. Ack so
          // Creem does not retry. Events with no product id still activate:
          // that is the historical payload.
          ctx.log.warn('creem webhook product not configured', { eventId, productId: productId ?? '' });
        } else {
          const plan = planForProduct(creem, productId) ?? undefined;
          // issuedKey is set only when a NEW lct_ key was generated (new
          // subscriber, or legacy 'creem:' hash repaired).
          const { issuedKey } = await completeCheckoutTx(tx, ctx.config, {
            email: completed.email,
            eventId: completed.eventId,
            plan,
            periodEnd: subscriptionPeriod(creem, event, productId).end,
          });
          afterCommit.push(async () => {
            ctx.metrics.inc('subscription_activated_total');
            if (plan) {
              const selection = radarSelectionFrom(eventMetadata(event));
              try {
                await enrolPlanBuyer(ctx.db, completed.email, selection);
              } catch (err) {
                // Access is already granted. The next weekly run adds the address.
                ctx.log.error('plan radar enrolment failed', {
                  eventId,
                  error: err instanceof Error ? err.message : String(err),
                });
              }
              notifyPlanWelcome(req.log, completed.email, issuedKey, mailConfig, { plan, selection });
            } else if (issuedKey) {
              // The legacy product grants no plan, so it has no weekly radar.
              notifySubscriberKey(req.log, completed.email, issuedKey, mailConfig);
            }
          });
        }
      } else if (event.eventType === 'subscription.paid') {
        // Fires for the first payment and every renewal. checkout.completed owns
        // activation, so this only extends an account that already exists.
        const productId = checkoutProductId(event);
        const email = subscriptionEmail(event);
        const extended =
          email !== null &&
          productId !== null &&
          acceptsCreemProduct(creem, productId) &&
          (await extendSubscription(tx, {
            email,
            plan: planForProduct(creem, productId) ?? undefined,
            period: subscriptionPeriod(creem, event, productId),
          }));
        if (extended) afterCommit.push(() => ctx.metrics.inc('subscription_renewed_total'));
        else ctx.log.info('creem subscription.paid changed no account', { eventId, productId: productId ?? '' });
      }
      return 'processed';
    });

    if (outcome === 'replay') return reply.send({ ok: true, replay: true });
    if (outcome === 'malformed') {
      throw new HttpError(400, 'invalid_query', 'checkout.completed event is malformed.');
    }
    for (const run of afterCommit) await run();
    return reply.send({ ok: true });
  };
}

/**
 * POST /v1/creem/checkout — creates a Creem checkout session and returns
 * the session URL as 303 {url}. Without `plan`, the product is CREEM_PRODUCT_ID.
 * With `plan` and `interval`, the product is that plan's env id. A missing
 * plan id is 409 (the page records interest instead). 404 when
 * CREEM_ENABLED=false (tagged paymentFailureKind 'payment_disabled').
 */
export function creemCheckoutHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const creem = ctx.config.creem;
    if (!creem?.enabled) {
      req.paymentFailureKind = 'payment_disabled';
      throw creemDisabled();
    }
    const body = req.body as {
      email: string;
      successUrl?: string;
      cancelUrl?: string;
      plan?: CreemPlan;
      interval?: CreemInterval;
      credits?: CreditPack;
    } & RadarSelection;
    const url =
      body.successUrl ??
      `${ctx.config.baseUrl.replace(/\/+$/, '')}/?checkout=success`;
    const cancelUrl =
      body.cancelUrl ?? `${ctx.config.baseUrl.replace(/\/+$/, '')}/pricing`;
    if (body.plan && body.credits) {
      throw new HttpError(
        422,
        'invalid_query',
        'Choose either plan or credits, not both.',
        'Send {email, credits} for a one-time credit pack or {email, plan, interval} for a subscription.',
      );
    }
    let productId: string | undefined;
    if (body.credits) {
      const packProduct = creditPackProductId(creem, body.credits);
      if (!packProduct) {
        throw new HttpError(
          409,
          'invalid_query',
          'This credit pack is not connected to checkout.',
          'Configure CREEM_PRODUCT_ID_CREDITS_5 / _10 / _25 with the Creem one-time product id.',
        );
      }
      productId = packProduct;
    } else if (body.plan) {
      const interval = body.interval ?? 'monthly';
      if (body.plan === 'team' && interval === 'annual') {
        throw new HttpError(
          422,
          'invalid_query',
          'Team has no annual price.',
          'Choose monthly for Team.',
        );
      }
      const planProduct = planProductId(creem, body.plan, interval);
      if (!planProduct) {
        throw new HttpError(
          409,
          'invalid_query',
          'This plan is not connected to checkout.',
          'Leave the product id empty and the pricing form records interest instead.',
        );
      }
      productId = planProduct;
    }
    const metadata = body.plan
      ? radarMetadata({ cpv: body.cpv, region: body.region, locale: body.locale })
      : undefined;
    const sessionUrl = await createCheckoutSession(ctx.config, {
      email: body.email,
      successUrl: url,
      cancelUrl,
      ...(productId ? { productId } : {}),
      ...(metadata ? { metadata } : {}),
    });
    ctx.metrics.inc('checkout_started_total');
    return reply.code(303).send(envelope(req, { url: sessionUrl }));
  };
}

/** The x-client-key header, required on every billing call (422 when absent). */
function clientKeyOf(req: FastifyRequest): string {
  const header = req.headers['x-client-key'];
  const key = Array.isArray(header) ? header[0] : header;
  if (typeof key !== 'string' || key.length === 0) {
    throw new HttpError(
      422,
      'invalid_query',
      'Missing x-client-key header.',
      'Send x-client-key: <your API key> to identify the credit account; buy prepaid credits with card via POST /v1/creem/checkout {email, credits: "5"|"10"|"25"}.',
    );
  }
  return key;
}

/** GET /v1/billing — free, requires x-client-key. 404 when no account exists. */
export function billingGetHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const key = clientKeyOf(req);
    const account = await resolveCreditAccount(ctx.db, key);
    if (!account) {
      throw new HttpError(
        404,
        'not_found',
        `No credit account for API key "${key}".`,
        'Buy a prepaid credit pack with card via POST /v1/creem/checkout {email, credits: "5"|"10"|"25"}.',
      );
    }
    const balance_cents = account.balance_cents;
    return reply.send(
      envelope(req, {
        client_key: key,
        balance_cents,
        balance_usd: (balance_cents / 100).toFixed(2),
      }),
    );
  };
}
