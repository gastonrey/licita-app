// POST /v1/trial — 14-day no-card trial key issuance.
//
// Contract:
// - TRIAL_ENABLED=false → 404 (same gate style as CREEM_ENABLED on /v1/creem/*).
// - Valid email → 201 with the lct_ key once; api_clients stores only the hash,
//   kind='trial', calls_remaining=25, expires_at ≈ now + 14 days.
// - Same email (case/space-insensitive) → 409, no new key, stored hash unchanged.
// - Invalid email → 400, nothing stored.
// - Welcome email via Resend carries the key; missing RESEND_API_KEY or a
//   Resend failure never loses the created trial.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import { hashKey } from '../../src/pay/keys.js';
import { tryCreditDebit } from '../../src/pay/middleware.js';
import { trialRequestSchema } from '../../src/api/routes/trial.js';
import { classifyRateLimit } from '../../src/api/ratelimit-policy.js';
import { makeTestDb, countRows } from './testdb.js';
import { makeTestConfig } from './testconfig.js';

type Db = Awaited<ReturnType<typeof makeTestDb>>;

const RESEND_TEST_KEY = 're_test_trial_0000000000000000000000';

async function clientRow(db: Db, email: string) {
  const res = await db.query(
    'SELECT id, key_hash, kind, email, calls_remaining, expires_at FROM api_clients WHERE lower(email) = lower($1)',
    [email],
  );
  return res.rows as Array<{ id: number; key_hash: string; kind: string; email: string; calls_remaining: number; expires_at: Date | string }>;
}

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));

describe('POST /v1/trial', () => {
  let originalFetch: typeof globalThis.fetch;
  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('issues a 14-day trial key once, storing only its hash', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true, baseUrl: 'https://eutendersai.com' }), db);
    const before = Date.now();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/trial',
      payload: { email: '  Buyer@Example.COM ', name: 'Ana', company: 'Acme', countries: ['es'], cpv: '72' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.data.api_key).toMatch(/^lct_[A-Za-z0-9_-]{32}$/);
    expect(body.data.kind).toBe('trial');
    expect(body.data.quota).toBe(25);
    expect(body.data.trial_days).toBe(14);
    const exp = new Date(body.data.expires_at).getTime();
    expect(exp).toBeGreaterThan(before + 13.9 * 86_400_000);
    expect(exp).toBeLessThan(before + 14.1 * 86_400_000);
    expect(body.data.quickstart.rest.curl).toContain(`x-client-key: ${body.data.api_key}`);
    expect(body.data.quickstart.rest.curl).toContain('https://eutendersai.com/v1/radar/list');
    expect(body.data.quickstart.mcp.url).toBe('https://eutendersai.com/mcp');
    expect(body.meta).toMatchObject({ price_usd: '0.00', paid: false });

    const rows = await clientRow(db, 'buyer@example.com');
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('buyer@example.com');
    expect(rows[0].kind).toBe('trial');
    expect(Number(rows[0].calls_remaining)).toBe(25);
    expect(rows[0].key_hash).toBe(hashKey(body.data.api_key));
    expect(rows[0].key_hash).not.toContain(body.data.api_key);
    await app.close();
    await db.end();
  });

  it('dedupes by lower(email): a repeat request is 409 and never re-issues a key', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const first = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'dup@example.com' } });
    expect(first.statusCode).toBe(201);
    const firstKey = first.json().data.api_key as string;
    const storedHash = (await clientRow(db, 'dup@example.com'))[0].key_hash;

    const again = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: ' DUP@Example.com ' } });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: { code: 'invalid_query' } });
    expect(again.body).not.toContain('lct_');
    expect(again.body).not.toContain(firstKey);

    const rows = await clientRow(db, 'dup@example.com');
    expect(rows).toHaveLength(1);
    expect(rows[0].key_hash).toBe(storedHash);
    expect(await countRows(db, 'api_clients')).toBe(1);
    await app.close();
    await db.end();
  });

  it('answers 409 when the email already belongs to a non-trial api_clients row', async () => {
    const db = await makeTestDb();
    await db.query("INSERT INTO api_clients (key_hash, kind, email) VALUES ('creem:paid', 'creem', 'paid@example.com')");
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'PAID@example.com' } });
    expect(res.statusCode).toBe(409);
    const rows = await clientRow(db, 'paid@example.com');
    expect(rows[0].kind).toBe('creem');
    expect(rows[0].key_hash).toBe('creem:paid');
    await app.close();
    await db.end();
  });

  it('answers 404 when TRIAL_ENABLED=false and stores nothing', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: false }), db);
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'off@example.com' } });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'not_found' } });
    expect(await countRows(db, 'api_clients')).toBe(0);
    await app.close();
    await db.end();
  });

  it('rejects an invalid or missing email with 400', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    for (const payload of [{ email: 'not-an-email' }, {}, { email: '' }, { email: 'ok@example.com', countries: ['Spain!'] }]) {
      const res = await app.inject({ method: 'POST', url: '/v1/trial', payload });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'invalid_query' } });
    }
    expect(await countRows(db, 'api_clients')).toBe(0);
    await app.close();
    await db.end();
  });

  it('normalizes the email and optional fields in the schema', () => {
    expect(trialRequestSchema.parse({ email: ' A@B.com ', countries: 'es, pt', cpv: '48,72' })).toEqual({
      email: 'a@b.com',
      countries: ['ES', 'PT'],
      cpv: ['48', '72'],
    });
  });

  it('emails the trial key via Resend', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response('{"id":"abc"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true, resendApiKey: RESEND_TEST_KEY }), db);
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'mail@example.com' } });
    expect(res.statusCode).toBe(201);
    await tick();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    expect(calls[0].body.to).toEqual(['mail@example.com']);
    expect(String(calls[0].body.html)).toContain(res.json().data.api_key);
    await app.close();
    await db.end();
  });

  it('skips the email when RESEND_API_KEY is empty but still creates the trial', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true, resendApiKey: '' }), db);
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'nokey@example.com' } });
    expect(res.statusCode).toBe(201);
    await tick();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await countRows(db, 'api_clients')).toBe(1);
    await app.close();
    await db.end();
  });

  it('keeps the created trial when Resend fails', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof globalThis.fetch;
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true, resendApiKey: RESEND_TEST_KEY }), db);
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email: 'fail@example.com' } });
    expect(res.statusCode).toBe(201);
    await tick();
    const rows = await clientRow(db, 'fail@example.com');
    expect(rows).toHaveLength(1);
    expect(rows[0].key_hash).toBe(hashKey(res.json().data.api_key));
    await app.close();
    await db.end();
  });

  it('shares the public demo-capture rate-limit class', () => {
    expect(classifyRateLimit('POST', '/v1/trial')).toBe('demo');
    expect(classifyRateLimit('POST', '/v1/demo/request')).toBe('demo');
  });
});

describe('trial keys on plan and priced endpoints', () => {
  async function issueTrial(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
    const res = await app.inject({ method: 'POST', url: '/v1/trial', payload: { email } });
    expect(res.statusCode).toBe(201);
    return res.json().data.api_key as string;
  }

  it('lets an active trial key call GET /v1/radar/list and decrements calls_remaining', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const key = await issueTrial(app, 'radar-trial@example.com');
    expect(Number((await clientRow(db, 'radar-trial@example.com'))[0].calls_remaining)).toBe(25);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/radar/list?min_confidence=medium',
      headers: { 'x-client-key': key },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveProperty('renewals');
    expect(Number((await clientRow(db, 'radar-trial@example.com'))[0].calls_remaining)).toBe(24);
    await app.close();
    await db.end();
  });

  it('rejects an expired trial key on GET /v1/radar/list with 403', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const key = await issueTrial(app, 'expired-trial@example.com');
    await db.query(`UPDATE api_clients SET expires_at = now() - interval '1 day' WHERE lower(email) = 'expired-trial@example.com'`);
    const res = await app.inject({
      method: 'GET',
      url: '/v1/radar/list?min_confidence=medium',
      headers: { 'x-client-key': key },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toBe('Trial period has ended');
    expect(Number((await clientRow(db, 'expired-trial@example.com'))[0].calls_remaining)).toBe(25);
    await app.close();
    await db.end();
  });

  it('rejects a trial key with no calls left on GET /v1/radar/list with 403', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const key = await issueTrial(app, 'empty-trial@example.com');
    await db.query(`UPDATE api_clients SET calls_remaining = 0 WHERE lower(email) = 'empty-trial@example.com'`);
    const res = await app.inject({
      method: 'GET',
      url: '/v1/radar/list?min_confidence=medium',
      headers: { 'x-client-key': key },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toBe('Trial call quota exhausted');
    expect(Number((await clientRow(db, 'empty-trial@example.com'))[0].calls_remaining)).toBe(0);
    await app.close();
    await db.end();
  });

  it('lets an active trial key call a priced endpoint with x-client-key', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const key = await issueTrial(app, 'search-trial@example.com');
    await db.query(`INSERT INTO sources (id, code, name, base_url) VALUES (1, 'ted', 'TED', 'https://ted.europa.eu')`);
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date) VALUES (1, 1, '111-2026', 'Servicios de ciberseguridad', '72000000', '2026-01-10')`,
    );
    const res = await app.inject({
      method: 'GET',
      url: '/v1/tenders/1',
      headers: { 'x-client-key': key },
    });
    expect(res.statusCode).toBe(200);
    await app.close();
    await db.end();
  });

  it('debits one call on GET /v1/renewals even when the endpoint costs 25 cents', async () => {
    // GET /v1/renewals uses count(*) OVER(), which pg-mem cannot run, and a 500
    // refunds the trial call. Exercise tryCreditDebit directly at the 25-cent price.
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig({ trialEnabled: true }), db);
    const key = await issueTrial(app, 'renewals-trial@example.com');
    await db.query(`UPDATE api_clients SET calls_remaining = 5 WHERE lower(email) = 'renewals-trial@example.com'`);

    const ok = await tryCreditDebit(db, 'GET /v1/renewals', '0.25', key, 'https://licita.test', true);
    expect(ok.ok).toBe(true);
    expect(ok.provider).toBe('trial');
    expect(Number((await clientRow(db, 'renewals-trial@example.com'))[0].calls_remaining)).toBe(4);

    await db.query(`UPDATE api_clients SET calls_remaining = 1 WHERE lower(email) = 'renewals-trial@example.com'`);
    const last = await tryCreditDebit(db, 'GET /v1/renewals', '0.25', key, 'https://licita.test', true);
    expect(last.ok).toBe(true);
    expect(Number((await clientRow(db, 'renewals-trial@example.com'))[0].calls_remaining)).toBe(0);

    const exhausted = await tryCreditDebit(db, 'GET /v1/renewals', '0.25', key, 'https://licita.test', true);
    expect(exhausted.ok).toBe(false);
    expect(exhausted.errorCode).toBe('trial_exhausted');
    expect(Number((await clientRow(db, 'renewals-trial@example.com'))[0].calls_remaining)).toBe(0);
    await app.close();
    await db.end();
  });
});
