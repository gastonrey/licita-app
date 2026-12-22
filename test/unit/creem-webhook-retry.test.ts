// Creem retries a webhook that did not get a 200. A delivery that fails while
// it is being processed must leave no trace, so the retry applies it once.
// Runs on real PostgreSQL: pg-mem has no triggers, sessions or concurrent transactions.

import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';

const SECRET = 'whsec_creem_placeholder';
const RADAR = 'prod_radar_m';
const PACK_10 = 'prod_pack_10';
const DAY = 86_400_000;

const config = makeTestConfig({
  resendApiKey: 're_test',
  creem: {
    enabled: true,
    apiKey: 'creem_test_placeholder',
    webhookSecret: SECRET,
    productId: 'prod_legacy',
    priceCents: 3900,
    plans: { radarMonthly: RADAR, radarAnnual: '', proMonthly: '', proAnnual: '', teamMonthly: '' },
    creditPacks: { pack5: '', pack10: PACK_10, pack25: '' },
    apiBaseUrl: 'https://test-api.creem.io',
  },
});

let pg: EmbeddedTestDb;
let app: FastifyInstance;
const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));

const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

function deliver(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  return app.inject({
    method: 'POST',
    url: '/v1/creem/webhook',
    headers: {
      'content-type': 'application/json',
      'creem-signature': createHmac('sha256', SECRET).update(payload).digest('hex'),
    },
    payload,
  });
}

const checkout = (id: string, email: string, product: string) => ({
  id,
  eventType: 'checkout.completed',
  object: {
    id: `ch_${id}`,
    customer: { email },
    product: { id: product },
    metadata: { radar_cpv: '72', radar_region: 'ES30' },
    subscription: { current_period_start_date: inDays(0), current_period_end_date: inDays(30) },
  },
});

const renewal = (id: string, email: string) => ({
  id,
  eventType: 'subscription.paid',
  object: {
    id: `sub_${id}`,
    customer: { email },
    product: { id: RADAR },
    current_period_start_date: inDays(30),
    current_period_end_date: inDays(60),
  },
});

/** Make every write to a table fail, at the statement or at COMMIT. */
async function breakWrites(table: string, when: 'statement' | 'commit' = 'statement') {
  await pg.db.query(
    when === 'statement'
      ? `CREATE TRIGGER break_writes BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION break_writes()`
      : `CREATE CONSTRAINT TRIGGER break_writes AFTER INSERT OR UPDATE ON ${table}
         DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION break_writes()`,
  );
  return () => pg.db.query(`DROP TRIGGER break_writes ON ${table}`);
}

async function rows<T>(sql: string, values: unknown[] = []): Promise<T[]> {
  return (await pg.db.query(sql, values)).rows as T[];
}

const eventStatus = async (id: string) =>
  (await rows<{ status: string }>('SELECT status FROM webhook_events WHERE event_id = $1', [id])).map((r) => r.status);

const daysLeft = async (email: string) =>
  (await rows<{ current_period_end: Date }>('SELECT current_period_end FROM api_clients WHERE email = $1', [email])).map(
    (r) => Math.round((r.current_period_end.getTime() - Date.now()) / DAY),
  );

const balances = async () =>
  (await rows<{ balance_cents: number }>('SELECT balance_cents FROM credit_accounts')).map((r) => Number(r.balance_cents));

beforeAll(async () => {
  pg = await startEmbeddedTestDb(55475, 'licita-webhook-retry-');
  await pg.db.query(
    `CREATE FUNCTION break_writes() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'database unavailable'; END $$`,
  );
  await pg.db.query(
    `CREATE FUNCTION slow_claim() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END $$`,
  );
  vi.stubGlobal('fetch', fetchMock);
  app = await buildServer(config, pg.db);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await pg?.stop();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  fetchMock.mockClear();
  await pg.db.query('TRUNCATE webhook_events, api_clients, demo_requests, credit_accounts RESTART IDENTITY CASCADE');
});

describe('Creem webhook retries', () => {
  it('activates a plan on the retry after the first delivery failed', async () => {
    const event = checkout('evt_plan', 'buyer@example.com', RADAR);
    const repair = await breakWrites('api_clients');
    expect((await deliver(event)).statusCode).toBe(500);
    await repair();
    expect(await eventStatus('evt_plan')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    const retry = await deliver(event);
    expect([retry.statusCode, retry.json()]).toEqual([200, { ok: true }]);
    expect(await daysLeft('buyer@example.com')).toEqual([30]);
    expect(await rows('SELECT email, cpv, region FROM demo_requests')).toEqual([
      { email: 'buyer@example.com', cpv: '72', region: 'ES30' },
    ]);
    expect(await eventStatus('evt_plan')).toEqual(['completed']);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('extends a renewal on the retry after the first delivery failed', async () => {
    await deliver(checkout('evt_first', 'renews@example.com', RADAR));
    const repair = await breakWrites('api_clients');
    expect((await deliver(renewal('evt_renewal', 'renews@example.com'))).statusCode).toBe(500);
    await repair();
    expect(await daysLeft('renews@example.com')).toEqual([30]);

    expect((await deliver(renewal('evt_renewal', 'renews@example.com'))).json()).toEqual({ ok: true });
    expect(await daysLeft('renews@example.com')).toEqual([60]);
  });

  it.each([
    ['plan checkout', checkout('evt_lost', 'lost@example.com', RADAR), [30]],
    ['renewal', renewal('evt_lost', 'lost@example.com'), [60]],
  ])('survives a connection lost during a %s and applies the retry', async (_name, event, expected) => {
    if (event.eventType === 'subscription.paid') await deliver(checkout('evt_first', 'lost@example.com', RADAR));
    const blocker = await pg.db.connect();
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE api_clients IN ACCESS EXCLUSIVE MODE');
    const pending = deliver(event);
    // As a PostgreSQL restart would: end the session while it is mid-transaction.
    await vi.waitFor(async () => {
      const killed = await blocker.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()`,
      );
      expect(killed.rows).toHaveLength(1);
    });
    expect((await pending).statusCode).toBe(500);
    await blocker.query('ROLLBACK');
    blocker.release();
    expect(await eventStatus('evt_lost')).toEqual([]);

    expect((await deliver(event)).json()).toEqual({ ok: true });
    expect(await daysLeft('lost@example.com')).toEqual(expected);
  });

  it('credits a pack exactly once when the first delivery failed at commit', async () => {
    const event = checkout('evt_pack', 'dev@example.com', PACK_10);
    const repair = await breakWrites('credit_accounts', 'commit');
    expect((await deliver(event)).statusCode).toBe(500);
    await repair();
    expect(await balances()).toEqual([]);
    expect(await rows('SELECT id FROM api_clients')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    expect((await deliver(event)).json()).toEqual({ ok: true });
    expect((await deliver(event)).json()).toEqual({ ok: true, replay: true });
    expect(await balances()).toEqual([1000]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('credits a pack once when the same event is delivered several times at once', async () => {
    await deliver(checkout('evt_seed', 'dev@example.com', PACK_10));
    const event = checkout('evt_parallel', 'dev@example.com', PACK_10);
    // Slow the event insert down so every delivery is in flight together.
    await pg.db.query('CREATE TRIGGER slow_claim BEFORE INSERT ON webhook_events FOR EACH ROW EXECUTE FUNCTION slow_claim()');
    const replies = await Promise.all(Array.from({ length: 6 }, () => deliver(event)));
    await pg.db.query('DROP TRIGGER slow_claim ON webhook_events');
    expect(replies.map((r) => r.statusCode)).toEqual(Array(6).fill(200));
    expect(replies.filter((r) => r.json().replay !== true)).toHaveLength(1);
    expect(await balances()).toEqual([2000]);
  });

  it('keeps access when only the weekly radar enrolment fails', async () => {
    const repair = await breakWrites('demo_requests');
    const reply = await deliver(checkout('evt_enrol', 'access@example.com', RADAR));
    await repair();
    expect(reply.statusCode).toBe(200);
    expect(await daysLeft('access@example.com')).toEqual([30]);
    expect(await eventStatus('evt_enrol')).toEqual(['completed']);
  });

  it('records a malformed checkout as failed and does not process it again', async () => {
    const event = { id: 'evt_bad', eventType: 'checkout.completed', object: { id: 'ch_bad' } };
    expect((await deliver(event)).statusCode).toBe(400);
    expect(await eventStatus('evt_bad')).toEqual(['failed']);
    expect((await deliver(event)).json()).toEqual({ ok: true, replay: true });
    expect(await rows('SELECT id FROM api_clients')).toEqual([]);
  });
});
