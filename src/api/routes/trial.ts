// POST /v1/trial — self-serve 14-day trial key, no card required.
//
// Gated by TRIAL_ENABLED (default false): when off the route answers 404,
// mirroring the CREEM_ENABLED gate on /v1/creem/*.
//
// One trial per email: api_clients has a UNIQUE index on lower(email)
// (009_trial_api_keys.sql). A second request for a known email — trial or any
// other kind — answers 409 and never issues, rotates or reveals a key.
// Only the sha256 hash of the key is stored; the raw lct_ key is returned
// once in the 201 response and emailed via Resend (best-effort).

import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { generateKey, hashKey, hashKeyLog } from '../../pay/keys.js';
import { notifyTrialWelcome } from '../../obs/notify.js';
import { absoluteUrl } from '../../config.js';
import { enrolTrialBuyer } from '../../domain/radar-subscription.js';
import { envelope, HttpError, type RouteCtx, validate } from './common.js';

/** Documented trial quota (calls_remaining), see the trial-key note on /docs. */
export const TRIAL_QUOTA_CALLS = 25;
export const TRIAL_DAYS = 14;

function optionalText(max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );
}

const countryList = z.preprocess(
  (value) => {
    if (typeof value === 'string') {
      const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
      return parts.length === 0 ? undefined : parts;
    }
    if (Array.isArray(value) && value.length === 0) return undefined;
    return value;
  },
  z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2,3}$/, 'countries must be ISO country codes')).max(30).optional(),
);

const cpvList = z.preprocess(
  (value) => {
    if (typeof value === 'string') {
      const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
      return parts.length === 0 ? undefined : parts;
    }
    if (typeof value === 'number') return [String(value)];
    if (Array.isArray(value) && value.length === 0) return undefined;
    return value;
  },
  z.array(z.union([z.string(), z.number()]).transform(String).pipe(z.string().trim().regex(/^\d{2,8}$/, 'cpv must be 2 to 8 digits'))).max(20).optional(),
);

export const trialRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('invalid email').max(254),
  name: optionalText(120),
  company: optionalText(200),
  countries: countryList,
  cpv: cpvList,
});
export const trialRequestValidation = validate(trialRequestSchema, 'body');

export type TrialRequest = z.infer<typeof trialRequestSchema>;

function trialDisabled(): HttpError {
  return new HttpError(404, 'not_found', 'Trial signup is not enabled on this deployment.');
}

function trialAlreadyExists(): HttpError {
  return new HttpError(
    409,
    'invalid_query',
    'A trial or API key has already been issued for this email.',
    'Use the key you received by email, or see /pricing to upgrade. Keys are never re-issued.',
  );
}

export function trialQuickstart(baseUrl: string, key: string) {
  const radar = absoluteUrl(baseUrl, '/v1/radar/list?min_confidence=medium');
  const mcp = absoluteUrl(baseUrl, '/mcp');
  return {
    rest: {
      header: 'x-client-key',
      curl: `curl -H "x-client-key: ${key}" "${radar}"`,
    },
    mcp: {
      url: mcp,
      header: 'x-client-key',
      alternative_header: 'Authorization: Bearer <api_key>',
      note: 'Send the key as an HTTP header on every /mcp request so it stays out of the model context.',
    },
    docs: absoluteUrl(baseUrl, '/docs'),
  };
}

export function trialHandler(ctx: RouteCtx) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!ctx.config.trialEnabled) throw trialDisabled();
    const body = req.body as TrialRequest;

    const existing = await ctx.db.query('SELECT id FROM api_clients WHERE lower(email) = lower($1) LIMIT 1', [body.email]);
    if (existing.rows.length > 0) throw trialAlreadyExists();

    const key = generateKey();
    const inserted = await ctx.db.query(
      `INSERT INTO api_clients (key_hash, kind, email, calls_remaining, expires_at)
       VALUES ($1, 'trial', $2, $3, now() + interval '${TRIAL_DAYS} days')
       ON CONFLICT (lower(email)) DO NOTHING
       RETURNING id, expires_at, calls_remaining`,
      [hashKey(key), body.email, TRIAL_QUOTA_CALLS],
    );
    if (inserted.rows.length === 0) throw trialAlreadyExists();
    const row = inserted.rows[0] as { id: number; expires_at: Date | string; calls_remaining: number };
    const expiresAt = new Date(row.expires_at).toISOString();

    ctx.log.info('trial key issued', { clientId: row.id, client: hashKeyLog(key) });

    try {
      const cpv = body.cpv?.find((code) => code === '48' || code === '72' || code.startsWith('48') || code.startsWith('72'));
      const region = body.countries?.[0];
      await enrolTrialBuyer(ctx.db, body.email, {
        ...(cpv === '48' || cpv === '72' ? { cpv } : cpv?.startsWith('48') ? { cpv: '48' } : cpv?.startsWith('72') ? { cpv: '72' } : {}),
        ...(region && region.length >= 2 ? { region: region.slice(0, 2) } : {}),
      });
    } catch (err: unknown) {
      ctx.log.warn('trial radar enrolment failed', {
        clientId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Best-effort: the trial already exists, so a mail failure is only logged.
    try {
      notifyTrialWelcome(
        ctx.log,
        body.email,
        key,
        { expiresAt, quota: Number(row.calls_remaining), name: body.name },
        {
          resendApiKey: ctx.config.resendApiKey,
          resendFrom: ctx.config.resendFrom,
          baseUrl: ctx.config.baseUrl,
        },
      );
    } catch (err: unknown) {
      ctx.log.warn('trial welcome email error', {
        clientId: row.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    return reply.code(201).send(
      envelope(
        req,
        {
          api_key: key,
          kind: 'trial',
          expires_at: expiresAt,
          quota: Number(row.calls_remaining),
          trial_days: TRIAL_DAYS,
          quickstart: trialQuickstart(ctx.config.baseUrl, key),
          note: 'Store this key now: it is shown only once and only its hash is kept.',
        },
        { meta: { price_usd: '0.00', paid: false } },
      ),
    );
  };
}
