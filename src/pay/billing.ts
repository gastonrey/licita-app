// B2.2 Billing lifecycle — the single place that turns a completed Creem
// MoR checkout into api_clients state.
//
// completeCheckout(email) runs ONLY from the checkout.completed
// webhook (never at checkout session creation):
//  - email unknown → INSERT api_clients row kind='creem' for the paid period;
//  - email known (trial/agent/pro legacy) → UPGRADE to kind='creem'
//    for the paid period, preserving the row id.
// extendSubscription() runs from subscription.paid and only moves the period
// of an existing account; it never creates accounts or keys.
// Replay-safe: SELECT-first upsert against the lower(email) UNIQUE index —
// a replayed event id never creates a second row and never re-grants
// anything. Full event-id idempotency (webhook_events table) lands in
// C1/C2 with migration 100.
//
// Credits: NO credits are granted at checkout. The Creem subscriber's
// per-call entitlement is ONE-TIME credits — the existing credit_accounts
// facade (P2 bundles) — which they top up themselves (B2.4 fall-through).
// Keep switch: CREEM_ENABLED=false → throw (fail closed).

import { createHash } from 'node:crypto';
import type { AppConfig } from '../config.js';
import type { Db } from '../db/client.js';
import { CREDIT_PACKS, type CreditPack } from '../domain/types.js';
import { KEY_PREFIX, generateKey, hashKey } from './keys.js';

/** Period length used when Creem reports no period end (design B2). */
export const CREEM_PERIOD_MS = 30 * 24 * 3600 * 1000;
export const CREEM_ANNUAL_PERIOD_MS = 365 * 24 * 3600 * 1000;

/**
 * Deterministic, inert key_hash for email-only creem clients: a brand-new
 * subscriber has no lct_ key yet, but api_clients.key_hash is UNIQUE NOT
 * NULL. 'creem:' prefix can never collide with an lct_ key hash (the
 * middleware only matches sha256 of lct_ keys), so the row is pure
 * lifecycle accounting until C2 wires key delivery.
 *
 * @deprecated Used only by legacy rows in production and existing tests.
 * New checkout completions use generateKey()/hashKey() from keys.ts instead.
 * Kept exported for backward compatibility; do NOT use in new code paths.
 */
export function creemKeyHash(email: string): string {
  return `creem:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex')}`;
}

export interface CompleteCheckoutInput {
  email: string;
  /** Creem event id (carried for C2 webhook_events idempotency). */
  eventId?: string;
  /** Public plan stored on api_clients.plan. Omitted keeps the previous plan. */
  plan?: 'radar' | 'pro' | 'team';
  /** End of the paid period. Defaults to 30 days from now. */
  periodEnd?: Date;
}

export interface CompleteCheckoutResult {
  ok: true;
  clientId: number;
  /** true when the api_clients row was created by this call. */
  created: boolean;
  /** The previous kind when upgrading an existing row ('trial'|'agent'|'pro'|'creem'). */
  kindBefore?: string;
  /** Real lct_ API key — present only when a NEW key was generated (new row
   *  or legacy 'creem:' hash repaired). The key is never persisted to DB;
   *  only the hash is stored. Callers must deliver it (e.g. by email) and
   *  never log or persist the raw value. */
  issuedKey?: string;
}

export async function completeCheckout(
  db: Db,
  config: AppConfig,
  input: CompleteCheckoutInput,
): Promise<CompleteCheckoutResult> {
  if (!config.creem?.enabled) {
    throw new Error('CREEM_ENABLED is false — checkout completion is disabled (kill switch).');
  }
  const email = input.email.trim().toLowerCase();
  const periodEnd = input.periodEnd ?? new Date(Date.now() + CREEM_PERIOD_MS);
  const plan = input.plan ?? null;
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, kind, key_hash FROM api_clients WHERE lower(email) = lower($1)`,
      [email],
    );
    let clientId: number;
    let created: boolean;
    let kindBefore: string | undefined;
    let issuedKey: string | undefined;
    if (found.rows.length === 1) {
      const row = found.rows[0] as { id: number; kind: string; key_hash: string };
      clientId = row.id;
      kindBefore = row.kind;
      created = false;
      // Legacy repair: a subscriber whose key_hash still has the inert 'creem:'
      // prefix has never had a real lct_ key. Generate one now so they can
      // authenticate via x-client-key.
      if (row.kind === 'creem' && row.key_hash.startsWith('creem:')) {
        const key = generateKey();
        issuedKey = key;
        await client.query(
          `UPDATE api_clients
           SET kind = 'creem', current_period_end = $2, key_hash = $3, plan = COALESCE($5, plan)
           WHERE id = $1 AND lower(email) = lower($4)`,
          [clientId, periodEnd, hashKey(key), email, plan],
        );
      } else {
        await client.query(
          `UPDATE api_clients
           SET kind = 'creem', current_period_end = $2, plan = COALESCE($4, plan)
           WHERE id = $1 AND lower(email) = lower($3)`,
          [clientId, periodEnd, email, plan],
        );
      }
    } else {
      const key = generateKey();
      const keyHash = hashKey(key);
      const inserted = await client.query(
        `INSERT INTO api_clients (key_hash, kind, email, current_period_end, plan)
         VALUES ($1, 'creem', $2, $3, $4)
         ON CONFLICT (lower(email)) DO NOTHING
         RETURNING id`,
        [keyHash, email, periodEnd, plan],
      );
      if (inserted.rows.length === 0) {
        // lost a concurrent race (same email inserted between SELECT and
        // INSERT): the row exists — upgrade it instead, mirroring the
        // found-branch semantics.
        const raced = await client.query(
          `SELECT id, kind, key_hash FROM api_clients WHERE lower(email) = lower($1)`,
          [email],
        );
        const row = raced.rows[0] as { id: number; kind: string; key_hash: string };
        clientId = row.id;
        kindBefore = row.kind;
        created = false;
        if (row.kind === 'creem' && row.key_hash.startsWith('creem:')) {
          const raceKey = generateKey();
          issuedKey = raceKey;
          await client.query(
            `UPDATE api_clients
             SET kind = 'creem', current_period_end = $2, key_hash = $3, plan = COALESCE($5, plan)
             WHERE id = $1 AND lower(email) = lower($4)`,
            [clientId, periodEnd, hashKey(raceKey), email, plan],
          );
        } else {
          await client.query(
            `UPDATE api_clients
             SET kind = 'creem', current_period_end = $2, plan = COALESCE($4, plan)
             WHERE id = $1 AND lower(email) = lower($3)`,
            [clientId, periodEnd, email, plan],
          );
        }
      } else {
        clientId = (inserted.rows[0] as { id: number }).id;
        created = true;
        issuedKey = key;
      }
    }
    await client.query('COMMIT');
    return {
      ok: true,
      clientId,
      created,
      ...(kindBefore !== undefined ? { kindBefore } : {}),
      ...(issuedKey !== undefined ? { issuedKey } : {}),
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const PLAN_RANK = { radar: 1, pro: 2, team: 3 } as const;
/** Tolerance when comparing the end of one plan with the start of the next. */
const PLAN_OVERLAP_MS = 24 * 3600 * 1000;

/**
 * Move an existing account to a newly paid period. Returns false, changing
 * nothing, when there is no account, when the event's period is over or older
 * than the stored one, or when a leftover cheaper subscription renews while a
 * higher plan is still running.
 */
export async function extendSubscription(
  db: Db,
  input: { email: string; plan?: 'radar' | 'pro' | 'team'; period: { start: Date; end: Date } },
): Promise<boolean> {
  const found = await db.query(
    `SELECT id, plan, current_period_end FROM api_clients WHERE lower(email) = lower($1)`,
    [input.email],
  );
  const row = found.rows[0] as
    | { id: number; plan: string | null; current_period_end: string | Date | null }
    | undefined;
  if (!row) return false;
  const { start, end } = input.period;
  if (end.getTime() <= Date.now()) return false;
  // A plan stored without an end date is open-ended, not over.
  const openEnd = row.plan ? Infinity : 0;
  const currentEnd = row.current_period_end ? new Date(row.current_period_end).getTime() : openEnd;
  const currentRank = PLAN_RANK[row.plan as keyof typeof PLAN_RANK] ?? 0;
  const newRank = input.plan ? PLAN_RANK[input.plan] : currentRank;
  if (newRank === currentRank && end.getTime() <= currentEnd) return false;
  if (newRank < currentRank && currentEnd > start.getTime() + PLAN_OVERLAP_MS) return false;
  await db.query(
    `UPDATE api_clients SET kind = 'creem', current_period_end = $2, plan = COALESCE($3, plan) WHERE id = $1`,
    [row.id, end, input.plan ?? null],
  );
  return true;
}

/** Deterministic storage key for a credit account owned by an lct_ API key. */
export function creditAccountKeyForHash(keyHash: string): string {
  return `acct:${keyHash}`;
}

/**
 * Resolve a credit account by API key. lct_ keys map to acct:<sha256(key)>
 * (with a legacy fallback to the raw key for pre-Creem x402 rows); arbitrary
 * legacy x-client-key values still resolve directly.
 */
export async function resolveCreditAccount(
  db: Pick<Db, 'query'>,
  clientKey: string,
): Promise<{ client_key: string; balance_cents: number } | null> {
  const candidates = clientKey.startsWith(KEY_PREFIX)
    ? [creditAccountKeyForHash(hashKey(clientKey)), clientKey]
    : [clientKey];
  for (const candidate of candidates) {
    const res = await db.query(
      'SELECT client_key, balance_cents FROM credit_accounts WHERE client_key = $1',
      [candidate],
    );
    const row = res.rows[0] as { client_key: string; balance_cents: number | string } | undefined;
    if (row) return { client_key: String(row.client_key), balance_cents: Number(row.balance_cents) };
  }
  return null;
}

export interface CompleteCreditPurchaseResult {
  ok: true;
  clientId: number;
  created: boolean;
  balanceCents: number;
  /** Present only when a new lct_ key was issued (new account or legacy repair). */
  issuedKey?: string;
}

/**
 * Complete a Creem one-time credit-pack purchase for an email:
 * - find or create the api_clients row by lower(email); issue a new lct_ key
 *   only for a new account (or repair an inert legacy 'creem:' hash);
 * - add the pack cents to the account's deterministic credit_accounts row
 *   (`acct:<key_hash>`), so repeat purchases accumulate without re-issuing keys.
 * Replay safety for Creem event ids is enforced by webhook_events before call.
 */
export async function completeCreditPurchase(
  db: Db,
  config: AppConfig,
  input: { email: string; pack: CreditPack; eventId?: string },
): Promise<CompleteCreditPurchaseResult> {
  if (!config.creem?.enabled) {
    throw new Error('CREEM_ENABLED is false — credit purchase completion is disabled (kill switch).');
  }
  const amountCents = CREDIT_PACKS[input.pack];
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error(`Unknown credit pack "${String(input.pack)}".`);
  }
  const email = input.email.trim().toLowerCase();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, kind, key_hash FROM api_clients WHERE lower(email) = lower($1)`,
      [email],
    );
    let clientId: number;
    let created: boolean;
    let issuedKey: string | undefined;
    let keyHash: string;
    if (found.rows.length === 1) {
      const row = found.rows[0] as { id: number; kind: string; key_hash: string };
      clientId = row.id;
      created = false;
      if (row.kind === 'creem' && row.key_hash.startsWith('creem:')) {
        const key = generateKey();
        issuedKey = key;
        keyHash = hashKey(key);
        await client.query(
          `UPDATE api_clients SET kind = 'creem', key_hash = $2 WHERE id = $1`,
          [clientId, keyHash],
        );
      } else {
        keyHash = row.key_hash;
        if (row.kind !== 'creem') {
          await client.query(`UPDATE api_clients SET kind = 'creem' WHERE id = $1`, [clientId]);
        }
      }
    } else {
      const key = generateKey();
      issuedKey = key;
      keyHash = hashKey(key);
      const inserted = await client.query(
        `INSERT INTO api_clients (key_hash, kind, email)
         VALUES ($1, 'creem', $2)
         ON CONFLICT (lower(email)) DO NOTHING
         RETURNING id`,
        [keyHash, email],
      );
      if (inserted.rows.length === 0) {
        const raced = await client.query(
          `SELECT id, kind, key_hash FROM api_clients WHERE lower(email) = lower($1)`,
          [email],
        );
        const row = raced.rows[0] as { id: number; kind: string; key_hash: string };
        clientId = row.id;
        created = false;
        if (row.kind === 'creem' && row.key_hash.startsWith('creem:')) {
          const raceKey = generateKey();
          issuedKey = raceKey;
          keyHash = hashKey(raceKey);
          await client.query(
            `UPDATE api_clients SET kind = 'creem', key_hash = $2 WHERE id = $1`,
            [clientId, keyHash],
          );
        } else {
          keyHash = row.key_hash;
          issuedKey = undefined;
          if (row.kind !== 'creem') {
            await client.query(`UPDATE api_clients SET kind = 'creem' WHERE id = $1`, [clientId]);
          }
        }
      } else {
        clientId = (inserted.rows[0] as { id: number }).id;
        created = true;
      }
    }
    const accountKey = creditAccountKeyForHash(keyHash);
    const res = await client.query(
      `INSERT INTO credit_accounts (client_key, balance_cents)
       VALUES ($1, $2)
       ON CONFLICT (client_key) DO UPDATE
         SET balance_cents = credit_accounts.balance_cents + EXCLUDED.balance_cents,
             updated_at = now()
       RETURNING balance_cents`,
      [accountKey, amountCents],
    );
    const balanceCents = Number((res.rows[0] as { balance_cents: number }).balance_cents);
    await client.query('COMMIT');
    return {
      ok: true,
      clientId,
      created,
      balanceCents,
      ...(issuedKey !== undefined ? { issuedKey } : {}),
    };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original */ }
    throw err;
  } finally {
    client.release();
  }
}
