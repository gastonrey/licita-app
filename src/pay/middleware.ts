// paymentPreHandler(endpointKey) — Fastify preHandler enforcing x402-shaped
// payment on priced /v1 endpoints (SPEC §6). Runs BEFORE zod validation.
//
// Wiring note: buildServer (src/api/server.ts) owns payment initialization —
// it calls initPayments(config, db) before registering routes, so REST
// payments never depend on mountMcp. There is NO lazy fallback: using the
// middleware before initPayments throws a clear error.

import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { encodePaymentRequiredHeader } from '@x402/core/http';
import type { PaymentRequired } from '@x402/core/types';
import { randomUUID } from 'node:crypto';
import {
  type PaymentProvider,
  type PaymentRequirement,
} from '../domain/types.js';
import type { AppConfig } from '../config.js';
import type { Db } from '../db/client.js';
import { createLogger, type Logger } from '../obs/log.js';
import { createPaymentProvider } from './provider.js';
import { KEY_PREFIX, hashKey, hashKeyLog } from './keys.js';
import type { RefundableCharge, RequestPayment } from '../api/routes/common.js';

declare module 'fastify' {
  interface FastifyRequest {
    payment?: RequestPayment;
    /**
     * Granular reason a paid endpoint rejected the request. Surfaces in
     * `request_logs.error` for the operator dashboard so the "Payment health"
     * card can distinguish "no proof sent" from "proof rejected by verify"
     * and "facilitator unreachable". The public 402 envelope still says
     * `code: 'payment_required'` (OpenAPI) — this is a per-request tag.
     * Trial keys (B1.3) add 'quota_exhausted' / 'key_expired'.
     */
    paymentFailureKind?:
      | 'payment_required'
      | 'verify_failed'
      | 'facilitator_unavailable'
      | 'quota_exhausted'
      | 'key_expired'
      | 'payment_disabled';
  }
}

interface PaymentRuntime {
  provider: PaymentProvider;
  db: Db;
  log: Logger;
  /** Public origin used to build upgrade hints (config.baseUrl). */
  baseUrl: string;
  /** TRIAL_ENABLED flag (D3): gates the B1.3 trial/pro api_clients seam. */
  trialEnabled: boolean;
  /** Credits-only production mode: no per-call proof protocol. */
  creditsMode: boolean;
}

let runtime: PaymentRuntime | null = null;

/**
 * Initialize the payment runtime with the shared config + db pool. Called by
 * buildServer during app wiring; idempotent (last call wins).
 */
export function initPayments(
  config: AppConfig,
  db: Db,
  providerOverride?: PaymentProvider,
): PaymentProvider {
  runtime = {
    provider: providerOverride ?? createPaymentProvider(config, db),
    db,
    log: createLogger(config.logLevel),
    baseUrl: config.baseUrl,
    trialEnabled: config.trialEnabled,
    creditsMode: config.paymentsMode === 'credits',
  };
  return runtime.provider;
}

/** Test hook: clear the module runtime so each test can re-init cleanly. */
export function resetPayments(): void {
  runtime = null;
}

function getRuntime(): PaymentRuntime {
  if (!runtime) {
    throw new Error(
      'Payment runtime is not initialized: buildServer must call initPayments(config, db) before routes handle requests.',
    );
  }
  return runtime;
}

/** The initialized provider (e.g. for mountMcp). Throws if initPayments was not called. */
export function getPaymentProvider(): PaymentProvider {
  return getRuntime().provider;
}

export interface CreditDebitResult {
  ok: boolean;
  clientKey?: string;
  /** 'credit' (prepaid account), 'trial' (api_clients quota key) or
   * 'creem' (one-time credit debit for a creem subscriber, B2.4). */
  provider?: 'credit' | 'trial' | 'creem';
  clientId?: number;
  /** Set when an api_clients row exists but is exhausted/expired (B1.3),
   *  or when a creem key's credit debit found nothing to debit (B2.4). */
  errorCode?: 'trial_exhausted' | 'creem_insufficient';
  kind?: 'quota_exhausted' | 'key_expired';
  message?: string;
  hint?: string;
  /** Unique proof of the debit written to `payments` (refund idempotency key). */
  proof?: string;
  /** Amount debited, in cents, for the compensating refund. */
  amountCents?: number;
  /** credit_accounts key (credit/creem rails) — the trial rail refunds by clientId. */
  balanceKey?: string;
}

/**
 * Atomic prepaid-balance debit for a priced call (P2). Succeeds only when the
 * client account exists AND balance_cents >= cost; the conditional UPDATE
 * guards against double-spend under concurrency (one winner per balance).
 * On success the payment row (provider 'credit', fresh UUID proof) is written
 * in the same transaction. When no row matches (no account / insufficient
 * funds) the transaction rolls back and { ok: false } is returned so callers
 * fall through to the per-call proof flow; a DB error rolls back and throws
 * (fail closed). Bundle purchase endpoints never debit — they top up instead.
 *
 * B1.3 seam (fiat-revenue-rails): keys with the lct_ prefix (trial/pro
 * api_clients rows) are handled by a quota-governed branch that runs BEFORE
 * the credit UPDATE:
 *  - active row (not expired, calls_remaining >= 1 for kind='trial') → atomically decrement
 *    by 1, record a provider 'trial' payment row (0.00), return the hash-on-log
 *    label as clientKey (Decision 6 — never the raw secret);
 *  - exhausted/expired row → { ok:false, errorCode:'trial_exhausted', kind,
 *    message, hint } so callers can answer 403;
 *  - kind='creem' row → falls through to the credit UPDATE below (B2.4):
 *    calls consume ONE-TIME credits keyed by the same lct_ key; the payment
 *    row records provider 'creem'. No (or insufficient) credit row → the
 *    credit UPDATE matches nothing → { ok:false } → 402 (their choice to
 *    refill). calls_remaining is never decremented for creem.
 *  - unknown key or legacy agent row (quota columns NULL) → { ok:false } so
 *    callers keep the existing proof flow (402 for unknown keys in dev mode).
 *    lct_ keys never reach the credit balance path except creem fall-through.
 */
export async function tryCreditDebit(
  db: Db,
  endpointKey: string,
  price: string,
  clientKey: string,
  baseUrl = '',
  /** TRIAL_ENABLED flag (D3, activation readiness). When false, trial/pro
   *  api_clients rows are INERT: lct_ keys revert to the legacy credit/402
   *  path (the pre-B1 behavior). kind='creem' rows keep working — purchased
   *  subscriptions are independent of trial grants. Default true preserves
   *  direct-call compatibility; the REST and MCP production call sites always
   *  pass config.trialEnabled. */
  trialEnabled = true,
): Promise<CreditDebitResult> {
  const costCents = Math.round(Number(price) * 100);
  if (!Number.isFinite(costCents) || costCents <= 0) return { ok: false };
  const proof = randomUUID();
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // B1.3 trial api_clients branch — BEFORE the credit UPDATE so a trial key
    // can never be double-charged against a prepaid balance.
    let creemClientId: number | null = null;
    if (clientKey.startsWith(KEY_PREFIX)) {
      const row = await client.query(
        `SELECT id, kind, calls_remaining, expires_at FROM api_clients WHERE key_hash = $1`,
        [hashKey(clientKey)],
      );
      if (row.rows.length === 1) {
        const r = row.rows[0] as {
          id: number;
          kind: string;
          calls_remaining: number | null;
          expires_at: Date | null;
        };
        if (r.kind === 'creem') {
          // B2.4: creem subscribers skip the trial gate entirely — calls
          // consume ONE-TIME credits from the credit UPDATE below, keyed by
          // this same lct_ key (their choice to refill). calls_remaining is
          // NEVER decremented: one-time credits WIN vs the preserved 25 calls.
          // Independent of TRIAL_ENABLED: subscriptions were purchased.
          creemClientId = r.id;
        } else if (trialEnabled) {
          // Legacy agent rows (001 shape, quota columns NULL) keep the old flow.
          const legacy = r.calls_remaining === null && r.expires_at === null;
          if (!legacy) {
            const failed = (
              kind: 'quota_exhausted' | 'key_expired',
              message: string,
            ): CreditDebitResult => ({
              ok: false,
              errorCode: 'trial_exhausted',
              kind,
              message,
              hint: `Upgrade: see ${baseUrl}/pricing or POST /v1/creem/checkout`,
            });
            const expired = r.expires_at !== null && new Date(r.expires_at).getTime() <= Date.now();
            // Trial quota is counted in calls, not cents: one accepted request
            // consumes exactly 1 call even when the endpoint price is 25¢.
            // Other quota-governed kinds keep the historical cents comparison.
            const minRemaining = r.kind === 'trial' ? 1 : costCents;
            const active = !expired && r.calls_remaining !== null && r.calls_remaining >= minRemaining;
            if (!active) {
              await client.query('ROLLBACK');
              return expired
                ? failed('key_expired', `Trial key expired: ${hashKeyLog(clientKey)} is no longer valid.`)
                : failed(
                    'quota_exhausted',
                    `Trial quota exhausted: ${hashKeyLog(clientKey)} can no longer call ${endpointKey}.`,
                  );
            }
            const updated = await client.query(
              `UPDATE api_clients
               SET calls_remaining = calls_remaining - 1
               WHERE key_hash = $1 AND calls_remaining >= $2
               RETURNING id`,
              [hashKey(clientKey), minRemaining],
            );
            if (updated.rows.length === 0) {
              // lost a concurrent race for the last affordable call
              await client.query('ROLLBACK');
              return failed(
                'quota_exhausted',
                `Trial quota exhausted: ${hashKeyLog(clientKey)} can no longer call ${endpointKey}.`,
              );
            }
            await client.query(
              `INSERT INTO payments (client_id, endpoint, amount_usd, provider, proof, status)
               VALUES ($1, $2, '0.00', 'trial', $3, 'success')`,
              [r.id, endpointKey, proof],
            );
            await client.query('COMMIT');
            return {
              ok: true,
              clientKey: hashKeyLog(clientKey),
              provider: 'trial',
              clientId: r.id,
              proof,
              amountCents: costCents,
            };
          }
        }
      }
if (creemClientId === null) {
        // Unknown lct_ key, legacy agent row, or (D3) a trial/pro row while
        // TRIAL_ENABLED=false: roll back and let the caller use the proof
        // flow. Never touch the credit account with an lct_ key.
        await client.query('ROLLBACK');
        return { ok: false };
      }
    }

    // Creem/API-key accounts live at acct:<key_hash>; arbitrary legacy
    // x-client-key accounts live at the raw key. Try the account key first.
    const candidateKeys = clientKey.startsWith(KEY_PREFIX)
      ? [`acct:${hashKey(clientKey)}`, clientKey]
      : [clientKey];
    let updated: { rows: unknown[] } | null = null;
    let balanceKey = clientKey;
    for (const candidate of candidateKeys) {
      const res = await client.query(
        `UPDATE credit_accounts
         SET balance_cents = balance_cents - $2::int, updated_at = now()
         WHERE client_key = $1 AND balance_cents >= $2::int
         RETURNING balance_cents`,
        [candidate, costCents],
      );
      if (res.rows.length > 0) {
        updated = res;
        balanceKey = candidate;
        break;
      }
    }
    if (updated === null) {
      await client.query('ROLLBACK');
      if (creemClientId !== null) {
        const hint = `Buy prepaid credits with card via Creem: POST /v1/creem/checkout {"email":"<you>","credits":"5"|"10"|"25"}${baseUrl ? ` (or ${baseUrl.replace(/\/+$/, '')}/pricing)` : ''}. Send the API key you receive by email as x-client-key on each paid call.`;
        return {
          ok: false,
          errorCode: 'creem_insufficient' as const,
          message: `Payment required: ${endpointKey} costs $${price} per call. Prepaid balance insufficient.`,
          hint,
        };
      }
      return { ok: false };
    }
    await client.query(
      `INSERT INTO payments (client_id, endpoint, amount_usd, provider, proof, status)
       VALUES ($1, $2, $3, $4, $5, 'success')`,
      [creemClientId, endpointKey, price, creemClientId !== null ? 'creem' : 'credit', proof],
    );
    await client.query('COMMIT');
    return {
      ok: true,
      clientKey,
      provider: creemClientId !== null ? 'creem' : 'credit',
      ...(creemClientId !== null ? { clientId: creemClientId } : {}),
      proof,
      amountCents: costCents,
      balanceKey,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Build the refund descriptor for a successful reversible debit. Shared by the
 *  REST middleware and the MCP tool handler so both refund identically. */
export function buildRefundableCharge(
  endpoint: string,
  debit: CreditDebitResult,
): RefundableCharge | undefined {
  if (debit.provider === undefined || debit.proof === undefined || debit.amountCents === undefined) {
    return undefined;
  }
  if (debit.provider !== 'credit' && debit.provider !== 'trial' && debit.provider !== 'creem') {
    return undefined;
  }
  return {
    endpoint,
    proof: debit.proof,
    provider: debit.provider,
    amountCents: debit.amountCents,
    ...(debit.balanceKey !== undefined ? { balanceKey: debit.balanceKey } : {}),
    ...(debit.clientId !== undefined ? { clientId: debit.clientId } : {}),
  };
}

/** Spread-friendly wrapper for `req.payment = { ..., ...refundFields(...) }`. */
function refundFields(endpoint: string, debit: CreditDebitResult): { debit?: RefundableCharge } {
  const charge = buildRefundableCharge(endpoint, debit);
  return charge ? { debit: charge } : {};
}

/**
 * Compensating refund for a charge we failed to deliver (5xx). Exactly once:
 * the audit row's `proof` is `refund:<original proof>` under the same UNIQUE
 * index, so a second attempt rolls back without touching the balance. The row
 * uses status 'refunded', which every revenue query ignores.
 *
 * Returns true when this call performed the refund, false when it was already
 * refunded (or the rail is not reversible).
 */
export async function refundCharge(db: Db, charge: RefundableCharge): Promise<boolean> {
  if (charge.provider !== 'credit' && charge.provider !== 'trial' && charge.provider !== 'creem') {
    return false;
  }
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    try {
      await client.query(
        `INSERT INTO payments (client_id, endpoint, amount_usd, provider, proof, status)
         VALUES ($1, $2, $3, $4, $5, 'refunded')`,
        [
          charge.clientId ?? null,
          charge.endpoint,
          // Trial calls are free and consume ONE quota unit; their original
          // payments row is 0.00, so the refund row matches it.
          charge.provider === 'trial' ? 0 : charge.amountCents / 100,
          charge.provider,
          `refund:${charge.proof}`,
        ],
      );
    } catch (err) {
      await client.query('ROLLBACK');
      const code = (err as { code?: string }).code;
      if (code === '23505' || /duplicate|unique/i.test(String((err as Error).message))) {
        return false;
      }
      throw err;
    }
    if (charge.provider === 'trial') {
      // tryCreditDebit decrements calls_remaining by 1 per accepted call (the
      // price only gates affordability), so the refund adds exactly one unit.
      await client.query(`UPDATE api_clients SET calls_remaining = calls_remaining + 1 WHERE id = $1`, [
        charge.clientId,
      ]);
    } else if (charge.balanceKey !== undefined) {
      await client.query(
        `UPDATE credit_accounts SET balance_cents = balance_cents + $1, updated_at = now() WHERE client_key = $2`,
        [charge.amountCents, charge.balanceKey],
      );
    }
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}


function creditPurchaseHint(baseUrl: string): string {
  const pricing = baseUrl ? `${baseUrl.replace(/\/+$/, '')}/pricing` : '/pricing';
  return `Buy prepaid credits with card via Creem: POST /v1/creem/checkout {"email":"<you>","credits":"5"|"10"|"25"} (or ${pricing}). Send the API key you receive by email as x-client-key on each paid call.`;
}

function paymentRequiredBody(requirement: PaymentRequirement, message: string) {
  return {
    ...requirement,
    error: {
      code: 'payment_required' as const,
      message,
      hint: requirement.hint,
    },
  };
}

/**
 * x402 v2: the 402 response must also carry the payment requirements as a
 * base64 PAYMENT-REQUIRED header (v2 clients read the header, not the body).
 * The `hint` field is our operator-facing addition and is not part of the
 * protocol object. v1-shaped requirements (dev mode) emit no header, keeping
 * the dev path byte-identical.
 */
function paymentRequiredHeaders(
  requirement: PaymentRequirement,
  message: string,
): Record<string, string> {
  if (requirement.x402Version !== 2) return {};
  const { hint: _hint, ...protocol } = requirement;
  return {
    'PAYMENT-REQUIRED': encodePaymentRequiredHeader({ ...protocol, error: message } as PaymentRequired),
  };
}

/**
 * Fastify preHandler enforcing payment for `endpointKey` (an ENDPOINT_PRICES
 * key like 'GET /v1/search'). Free endpoints ('0.00') mark the request paid
 * and continue. Payment proofs are read from the PAYMENT-SIGNATURE header
 * (x402 v2) or the X-PAYMENT header (v1 legacy; also the dev-token header).
 * Priced endpoints without a valid proof get a 402 in x402 shape plus the
 * standard error envelope (v2 responses also carry a base64 PAYMENT-REQUIRED
 * header); the preHandler sends it and halts the chain. On valid proof the
 * payment row is recorded by the provider (unique proof insert — replay →
 * verify fails with reason 'replay').
 */
export function paymentPreHandler(endpointKey: string): preHandlerHookHandler {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const rt = getRuntime();
    const provider = rt.provider;
    const price = provider.price(endpointKey);
    // Recorded on EVERY request through the gate (migration 014): the log needs
    // to answer "was this a paid endpoint?" even when the call never paid, so
    // price_usd cannot be derived from req.payment (undefined on a 402).
    req.endpointPrice = price;
    if (price === '0.00') {
      req.payment = { paid: true, priceUsd: '0.00' };
      return;
    }

    // Prepaid balance debit (P2): when the request carries x-client-key and the
    // endpoint is not a credit bundle, try to pay from balance first. Failure
    // (no account / insufficient funds) falls through to the per-call proof.
    const clientKeyHeader = req.headers['x-client-key'];
    const clientKey = Array.isArray(clientKeyHeader) ? clientKeyHeader[0] : clientKeyHeader;
    const canDebit = typeof clientKey === 'string' && clientKey.length > 0;
    if (canDebit) {
      const debit = await tryCreditDebit(rt.db, endpointKey, price, clientKey, rt.baseUrl, rt.trialEnabled);
      if (debit.ok) {
        rt.log.info('payment_success', {
          endpoint: endpointKey,
          amount: price,
          client_key: debit.clientKey,
          provider: debit.provider ?? 'credit',
        });
        req.payment = {
          paid: true,
          priceUsd: price,
          clientKey: debit.clientKey,
          ...(debit.provider ? { provider: debit.provider } : {}),
          ...refundFields(endpointKey, debit),
        };
        return;
      }
      if (debit.errorCode === 'trial_exhausted' && debit.kind && debit.message) {
        req.errorCode = 'trial_exhausted';
        req.paymentFailureKind = debit.kind === 'key_expired' ? 'key_expired' : 'quota_exhausted';
        rt.log.info('payment_attempt_failed', {
          endpoint: endpointKey,
          reason: debit.kind,
          client_key: hashKeyLog(clientKey),
        });
        await reply.code(403).send({
          error: {
            code: 'trial_exhausted' as const,
            message: debit.message,
            hint: debit.hint,
          },
        });
        return;
      }
      if (rt.creditsMode) {
        req.errorCode = 'payment_required';
        req.paymentFailureKind = 'payment_required';
        const message = debit.message ?? `Payment required: ${endpointKey} costs $${price} per call.`;
        await reply.code(402).send({
          error: {
            code: 'payment_required' as const,
            message,
            hint: debit.hint ?? creditPurchaseHint(rt.baseUrl),
          },
        });
        return;
      }
    }

    if (rt.creditsMode) {
      req.errorCode = 'payment_required';
      req.paymentFailureKind = 'payment_required';
      await reply.code(402).send({
        error: {
          code: 'payment_required' as const,
          message: `Payment required: ${endpointKey} costs $${price} per call.`,
          hint: creditPurchaseHint(rt.baseUrl),
        },
      });
      return;
    }

    const proofHeader = req.headers['payment-signature'] ?? req.headers['x-payment'];
    const proof = Array.isArray(proofHeader) ? proofHeader[0] : proofHeader;

    // B1.3: trial/pro api_clients keys travel in X-PAYMENT (lct_ prefix).
    // Probe the quota-governed branch before the proof flow: active key → paid;
    // exhausted/expired key → 403 trial_exhausted (quota gate, not a payment
    // gate); unknown key → unchanged 402 proof flow below.
    const trialKey = typeof proof === 'string' && proof.startsWith(KEY_PREFIX) ? proof : undefined;
    if (trialKey !== undefined) {
      const debit = await tryCreditDebit(rt.db, endpointKey, price, trialKey, rt.baseUrl, rt.trialEnabled);
      if (debit.ok) {
        rt.log.info('payment_success', {
          endpoint: endpointKey,
          amount: price,
          client_key: debit.clientKey,
          provider: debit.provider ?? 'trial',
        });
        req.payment = {
          paid: true,
          priceUsd: price,
          clientKey: debit.clientKey,
          ...(debit.provider ? { provider: debit.provider } : {}),
          ...refundFields(endpointKey, debit),
        };
        return;
      }
      if (debit.errorCode === 'trial_exhausted' && debit.kind && debit.message) {
        req.errorCode = 'trial_exhausted';
        req.paymentFailureKind = debit.kind === 'key_expired' ? 'key_expired' : 'quota_exhausted';
        rt.log.info('payment_attempt_failed', {
          endpoint: endpointKey,
          reason: debit.kind,
          client_key: hashKeyLog(trialKey),
        });
        await reply.code(403).send({
          error: {
            code: 'trial_exhausted' as const,
            message: debit.message,
            hint: debit.hint,
          },
        });
        return; // halt: quota gate answered, no proof flow
      }
      if (debit.errorCode === 'creem_insufficient' && debit.message) {
        // B2.4: creem subscriber's credits ran out — 402 with a refill
        // message, NOT the proof flow (their lct_ key is not a proof).
        const requirement = provider.requiredResponse(endpointKey);
        req.errorCode = 'payment_required';
        req.paymentFailureKind = 'payment_required';
        rt.log.info('payment_attempt_failed', {
          endpoint: endpointKey,
          reason: 'creem_insufficient',
          client_key: hashKeyLog(trialKey),
        });
        await reply
          .code(402)
          .headers(paymentRequiredHeaders(requirement, debit.message))
          .send(paymentRequiredBody(requirement, debit.message));
        return; // halt: 402 answered, no proof flow
      }
      // unknown lct_ key or legacy agent row: { ok:false } without errorCode →
      // fall through to the existing proof flow (402 in dev mode).
    }

    if (typeof proof !== 'string' || proof.length === 0) {
      const requirement = provider.requiredResponse(endpointKey);
      req.errorCode = 'payment_required';
      req.paymentFailureKind = 'payment_required';
      const message =
        `Payment required: ${endpointKey} costs $${price} per call.` +
        (canDebit
          ? ' Prepaid balance insufficient — buy credits with card via Creem at POST /v1/creem/checkout.'
          : '');
      await reply
        .code(402)
        .headers(paymentRequiredHeaders(requirement, message))
        .send(paymentRequiredBody(requirement, message));
      return; // halt: response sent
    }

    const verification = await rt.provider.verify(proof, endpointKey);
    if (!verification.ok) {
      req.errorCode = 'payment_required';
      // Map the provider's granular reason to the per-request log tag. The
      // provider returns 'verify_failed' (protocol rejection), 'replay'
      // (proof already used), or 'facilitator_unavailable' (network/timeout).
      const reason = verification.reason ?? 'verify_failed';
      req.paymentFailureKind =
        reason === 'facilitator_unavailable' ? 'facilitator_unavailable' : 'verify_failed';
      rt.log.info('payment_attempt_failed', {
        endpoint: endpointKey,
        reason,
        ...(verification.attempts ? { attempts: verification.attempts } : {}),
      });
      const requirement = rt.provider.requiredResponse(endpointKey);
      const message = `Payment proof rejected (${verification.reason ?? 'invalid'}). Proofs are single-use and expire after 5 minutes.`;
      await reply
        .code(402)
        .headers(paymentRequiredHeaders(requirement, message))
        .send(paymentRequiredBody(requirement, message));
      return; // halt: response sent
    }

    rt.log.info('payment_success', {
      endpoint: endpointKey,
      amount: verification.amount ?? price,
      client_key: verification.clientKey,
      provider: rt.provider.name,
      ...(verification.attempts ? { attempts: verification.attempts } : {}),
      ...(verification.txHash ? { tx_hash: verification.txHash } : {}),
      ...(verification.bazaar !== undefined ? { bazaar: verification.bazaar } : {}),
    });
    req.payment = {
      paid: true,
      priceUsd: verification.amount ?? price,
      ...(verification.clientKey ? { clientKey: verification.clientKey } : {}),
      provider: rt.provider.name,
    };
  };
}
