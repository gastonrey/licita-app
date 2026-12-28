// Plan entitlements for Radar / Pro / Team. These routes authenticate with
// x-client-key and the stored api_clients.plan. They do not debit prepaid
// API credits. Anonymous callers receive 401.

import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { hashKey, hashKeyLog } from '../../pay/keys.js';
import { envelope, HttpError, notFound, validate, type RouteCtx } from './common.js';
import { radarPreviewData, radarPreviewQuerySchema, RADAR_LIST_LIMIT } from './radar.js';
import { buyerHistoryHandler } from './buyers.js';
import { companyProfileHandler } from './companies.js';
import { idParamSchema } from '../validate.js';

export const TEAM_SEAT_LIMIT = 5;
export const TEAM_READ_QUOTA = 500;

export type PlanName = 'radar' | 'pro' | 'team';

export interface PlanClient {
  id: number;
  email: string | null;
  plan: PlanName;
}

const PLAN_RANK: Record<PlanName, number> = { radar: 1, pro: 2, team: 3 };

export async function loadPlanClient(ctx: RouteCtx, req: FastifyRequest): Promise<PlanClient> {
  const header = req.headers['x-client-key'];
  const key = Array.isArray(header) ? header[0] : header;
  if (!key || typeof key !== 'string') {
    throw new HttpError(401, 'payment_required', 'A plan API key is required', 'Send x-client-key from a Radar, Pro or Team subscription.');
  }
  const res = await ctx.db.query(
    `SELECT id, email, plan, current_period_end, kind, calls_remaining, expires_at FROM api_clients WHERE key_hash = $1`,
    [hashKey(key)],
  );
  const row = res.rows[0] as
    | {
        id: number;
        email: string | null;
        plan: string | null;
        current_period_end: unknown;
        kind: string | null;
        calls_remaining: number | null;
        expires_at: unknown;
      }
    | undefined;
  if (!row) {
    throw new HttpError(401, 'payment_required', 'Unknown API key', 'Use the key emailed after checkout.');
  }
  const plan = row.plan === 'radar' || row.plan === 'pro' || row.plan === 'team' ? row.plan : null;
  if (!plan && row.kind === 'trial' && ctx.config.trialEnabled) {
    const expired = row.expires_at != null && new Date(String(row.expires_at)).getTime() <= Date.now();
    if (expired) {
      throw new HttpError(403, 'payment_required', 'Trial period has ended', 'Subscribe on /pricing to keep using the radar.');
    }
    const remaining = row.calls_remaining == null ? 0 : Number(row.calls_remaining);
    if (!Number.isFinite(remaining) || remaining <= 0) {
      throw new HttpError(403, 'payment_required', 'Trial call quota exhausted', 'Subscribe on /pricing to keep using the radar.');
    }
    const debited = await ctx.db.query(
      `UPDATE api_clients SET calls_remaining = calls_remaining - 1 WHERE id = $1 AND calls_remaining > 0 RETURNING calls_remaining`,
      [row.id],
    );
    if (debited.rows.length === 0) {
      throw new HttpError(403, 'payment_required', 'Trial call quota exhausted', 'Subscribe on /pricing to keep using the radar.');
    }
    req.payment = {
      paid: false,
      priceUsd: '0.00',
      clientKey: hashKeyLog(key),
    };
    return { id: Number(row.id), email: row.email, plan: 'radar' };
  }
  if (!plan) {
    throw new HttpError(403, 'payment_required', 'This key has no Radar, Pro or Team plan', 'Subscribe on /pricing.');
  }
  if (row.current_period_end) {
    const end = new Date(String(row.current_period_end)).getTime();
    if (Number.isFinite(end) && end < Date.now()) {
      throw new HttpError(403, 'payment_required', 'The subscription period has ended', 'Renew the plan on /pricing.');
    }
  }
  req.payment = {
    paid: false,
    priceUsd: '0.00',
    clientKey: hashKeyLog(key),
  };
  return { id: Number(row.id), email: row.email, plan };
}

export function requirePlan(min: PlanName) {
  return (client: PlanClient) => {
    if (PLAN_RANK[client.plan] < PLAN_RANK[min]) {
      throw new HttpError(403, 'payment_required', `This action needs the ${min} plan`, `Upgrade to ${min} on /pricing.`);
    }
  };
}

export const radarListValidation = validate(radarPreviewQuerySchema, 'query');
export const planIdValidation = validate(idParamSchema, 'params');
export const teamInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('invalid email'),
});
export const teamInviteValidation = validate(teamInviteSchema, 'body');
export const followSchema = z.object({
  buyer_id: z.coerce.number().int().positive().optional(),
  // Stored codes carry no check digit.
  cpv: z.string().trim().max(16).transform((s) => s.replace(/-\d$/, '')).optional(),
  contract_id: z.coerce.number().int().positive().optional(),
});
export const followValidation = validate(followSchema, 'body');

export function radarListHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    if (client.plan === 'team') {
      const used = await ctx.db.query(
        `SELECT count(*)::int AS n FROM request_logs
         WHERE client_key = $1 AND endpoint = 'GET /v1/radar/list'
           AND ts >= now() - interval '30 days'`,
        [req.payment?.clientKey ?? ''],
      );
      const n = Number((used.rows[0] as { n: number } | undefined)?.n ?? 0);
      if (n >= TEAM_READ_QUOTA) {
        throw new HttpError(429, 'invalid_query', 'Team read quota reached for this period', teamQuotaNote());
      }
    }
    const q = radarPreviewQuerySchema.parse(req.query);
    const data = await radarPreviewData(ctx.db, q, RADAR_LIST_LIMIT);
    return reply.send(envelope(req, data, { meta: { sample: false, plan_list: true, read_quota: client.plan === 'team' ? TEAM_READ_QUOTA : null } }));
  };
}

export function planBuyerHandler(ctx: RouteCtx) {
  const inner = buyerHistoryHandler(ctx);
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    requirePlan('pro')(client);
    return inner(req, reply);
  };
}

export function planCompanyHandler(ctx: RouteCtx) {
  const inner = companyProfileHandler(ctx);
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    requirePlan('pro')(client);
    return inner(req, reply);
  };
}

export function teamInviteHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    requirePlan('team')(client);
    const { email } = teamInviteSchema.parse(req.body);
    const count = await ctx.db.query(`SELECT count(*)::int AS n FROM team_seats WHERE owner_client_id = $1`, [client.id]);
    const n = Number((count.rows[0] as { n: number } | undefined)?.n ?? 0);
    if (n >= TEAM_SEAT_LIMIT) {
      throw new HttpError(409, 'invalid_query', 'Team is limited to five invited seats', 'Remove a seat before inviting another address.');
    }
    try {
      const inserted = await ctx.db.query(
        `INSERT INTO team_seats (owner_client_id, email) VALUES ($1, $2) RETURNING id, email, invited_at`,
        [client.id, email],
      );
      return reply.code(201).send(envelope(req, inserted.rows[0], { meta: { seats_used: n + 1, seats_limit: TEAM_SEAT_LIMIT } }));
    } catch {
      throw new HttpError(409, 'invalid_query', 'That address is already invited', 'Invite a different email.');
    }
  };
}

export function followHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    const body = followSchema.parse(req.body);
    if (!body.buyer_id && !body.contract_id && !body.cpv) {
      throw new HttpError(400, 'invalid_query', 'Follow a buyer, contract or CPV', 'Send buyer_id, contract_id or cpv.');
    }
    const inserted = await ctx.db.query(
      `INSERT INTO contract_follows (client_id, buyer_id, cpv, contract_id) VALUES ($1, $2, $3, $4)
       RETURNING id, buyer_id, cpv, contract_id, created_at`,
      [client.id, body.buyer_id ?? null, body.cpv ?? null, body.contract_id ?? null],
    );
    return reply.code(201).send(envelope(req, inserted.rows[0]));
  };
}

export function noticeAlertsHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const client = await loadPlanClient(ctx, req);
    const rows = await ctx.db.query(
      `SELECT na.id, na.tender_id, na.created_at, na.sent_at, t.title, t.source_ref, t.deadline
       FROM notice_alerts na
       JOIN contract_follows cf ON cf.id = na.follow_id
       JOIN tenders t ON t.id = na.tender_id
       WHERE cf.client_id = $1
       ORDER BY na.id DESC
       LIMIT 50`,
      [client.id],
    );
    return reply.send(envelope(req, rows.rows));
  };
}

/** Record an alert when a newly indexed tender matches a followed buyer/CPV/contract. */
export async function matchNoticeAlerts(db: RouteCtx['db'], tenderId: number): Promise<number> {
  const tender = await db.query(
    `SELECT t.id, t.buyer_id, t.cpv_main FROM tenders t WHERE t.id = $1`,
    [tenderId],
  );
  const row = tender.rows[0] as { id: number; buyer_id: number | null; cpv_main: string | null } | undefined;
  if (!row) return 0;
  const follows = await db.query(
    `SELECT id, buyer_id, cpv, contract_id FROM contract_follows
     WHERE (buyer_id IS NOT NULL AND buyer_id = $1)
        OR (cpv IS NOT NULL AND $2 LIKE cpv || '%')
        OR (contract_id IS NOT NULL AND contract_id IN (SELECT c.id FROM contracts c JOIN awards a ON a.id = c.award_id WHERE a.tender_id = $3))`,
    [row.buyer_id, row.cpv_main ?? '', tenderId],
  );
  let n = 0;
  for (const follow of follows.rows as Array<{ id: number }>) {
    const inserted = await db.query(
      `INSERT INTO notice_alerts (follow_id, tender_id) VALUES ($1, $2)
       ON CONFLICT (follow_id, tender_id) DO NOTHING
       RETURNING id`,
      [follow.id, tenderId],
    );
    if (inserted.rows[0]) n += 1;
  }
  return n;
}

export function teamQuotaNote(): string {
  return `Team includes ${TEAM_SEAT_LIMIT} invited seats and a read key capped at ${TEAM_READ_QUOTA} plan-list calls per period.`;
}

export { notFound };
