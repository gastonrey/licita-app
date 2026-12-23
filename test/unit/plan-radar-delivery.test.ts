// A paid Radar/Pro/Team plan must reach the weekly radar with the CPV and
// region chosen at checkout, and must keep access for the whole paid period.

import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import type { Db } from '../../src/db/client.js';
import { sendCustomerRadarDigest, type RadarMailMessage } from '../../src/obs/customer-radar.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { hashKey } from '../../src/pay/keys.js';
import { registerWeb } from '../../src/web/pages.js';
import { startEmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

const SECRET = 'whsec_creem_placeholder';
const PLANS = {
  radarMonthly: 'prod_radar_m',
  radarAnnual: 'prod_radar_y',
  proMonthly: 'prod_pro_m',
  proAnnual: 'prod_pro_y',
  teamMonthly: 'prod_team_m',
};
const DAY = 86_400_000;

const config = makeTestConfig({
  operatorKey: 'test-operator-key',
  resendApiKey: 're_test',
  resendFrom: 'EU Tenders AI <hola@example.com>',
  creem: {
    enabled: true,
    apiKey: 'creem_test_placeholder',
    webhookSecret: SECRET,
    productId: 'prod_legacy',
    priceCents: 3900,
    plans: PLANS,
    creditPacks: { pack5: 'prod_c5', pack10: 'prod_c10', pack25: 'prod_c25' },
  },
});

const fetchMock = vi.fn();
const originalFetch = globalThis.fetch;
let db: Db;
let app: FastifyInstance;

function inDays(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

beforeEach(async () => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    new Response(JSON.stringify({ checkout_url: 'https://checkout.creem.io/c/1', id: 'mail' }), { status: 200 }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  db = await makeTestDb();
  for (const file of ['007_demo_requests', '008_demo_funnel', '012_radar_digest', '016_competitive_plan']) {
    await db.query(readFileSync(new URL(`../../migrations/${file}.sql`, import.meta.url), 'utf8'));
  }
  app = await buildServer(config, db);
});

afterEach(async () => {
  await app.close();
  await db.end();
  resetPayments();
  globalThis.fetch = originalFetch;
});

let eventSeq = 0;
async function webhook(eventType: string, object: Record<string, unknown>) {
  eventSeq += 1;
  const payload = JSON.stringify({ id: `evt_${eventSeq}`, eventType, object });
  const res = await app.inject({
    method: 'POST',
    url: '/v1/creem/webhook',
    headers: {
      'content-type': 'application/json',
      'creem-signature': createHmac('sha256', SECRET).update(payload).digest('hex'),
    },
    payload,
  });
  expect(res.statusCode).toBe(200);
}

function purchase(email: string, product: string, extra: Record<string, unknown> = {}) {
  return webhook('checkout.completed', { id: 'ch_1', customer: { email }, product: { id: product }, ...extra });
}

function renewal(email: string, product: string, start: string, end: string) {
  return webhook('subscription.paid', {
    id: 'sub_1',
    customer: { email },
    product: { id: product },
    current_period_start_date: start,
    current_period_end_date: end,
  });
}

async function lead(email: string) {
  const res = await db.query(
    `SELECT status, channel, cpv, region, locale, unsubscribed_at FROM demo_requests WHERE email = $1`,
    [email],
  );
  return res.rows[0] as Record<string, unknown> | undefined;
}

async function account(email: string) {
  const res = await db.query(`SELECT plan, current_period_end FROM api_clients WHERE lower(email) = $1`, [email]);
  const row = res.rows[0] as { plan: string | null; current_period_end: Date } | undefined;
  return row && { plan: row.plan, days: Math.round((new Date(row.current_period_end).getTime() - Date.now()) / DAY) };
}

async function seedSignals(count: number) {
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, nuts) VALUES (1, 1, 'b1', 'Buyer', 'buyer', 'ES300')`,
  );
  const day = (n: number) => inDays(n).slice(0, 10);
  for (let i = 1; i <= count; i += 1) {
    const cpv = i % 2 === 0 ? '48000000' : '72000000';
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts) VALUES ($1, 1, $2, $3, $4, $5, 1, 'ES300')`,
      [i, `t-${i}`, `Contract ${i}`, cpv, day(-10)],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES ($1, $1, $2, $3)`, [i, `t-${i}`, day(-400)]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, end_date) VALUES ($1, $1, 1, $2, $3, $4)`,
      [i, cpv, `Contract ${i}`, day(220)],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence)
       VALUES ($1, 1, $2, $1, 'duration_expiry', $3, $4, 'medium')`,
      [i, cpv, day(30), day(210)],
    );
  }
}

async function digest(): Promise<RadarMailMessage[]> {
  const sent: RadarMailMessage[] = [];
  await sendCustomerRadarDigest({
    db,
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    resendApiKey: 're_test',
    from: 'EU Tenders AI <hola@example.com>',
    baseUrl: 'https://eutendersai.com',
    operatorKey: 'test-operator-key',
    deliver: async (message) => {
      sent.push(message);
      return true;
    },
  });
  return sent;
}

describe('plan checkout carries the radar selection', () => {
  async function checkout(payload: Record<string, unknown>) {
    const res = await app.inject({ method: 'POST', url: '/v1/creem/checkout', payload });
    const call = fetchMock.mock.calls[0];
    return { res, body: call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined };
  }

  it('sends CPV, region and locale to Creem as metadata', async () => {
    const { res, body } = await checkout({ email: 'a@example.com', plan: 'radar', cpv: '72', region: 'es30', locale: 'es' });
    expect(res.statusCode).toBe(303);
    expect(body.metadata).toEqual({ radar_cpv: '72', radar_region: 'ES30', radar_locale: 'es' });
  });

  it('marks blank form selections as an explicit "any"', async () => {
    const { body } = await checkout({ email: 'a@example.com', plan: 'radar', cpv: '', region: '', locale: 'en' });
    expect(body.metadata).toEqual({ radar_cpv: 'any', radar_region: 'any', radar_locale: 'en' });
  });

  it('keeps an explicit "any" when the caller sends no locale', async () => {
    const { body } = await checkout({ email: 'a@example.com', plan: 'radar', cpv: '', region: ' ' });
    expect(body.metadata).toEqual({ radar_cpv: 'any', radar_region: 'any' });
  });

  it('states only the fields the caller sent, so the others keep their earlier value', async () => {
    const { body } = await checkout({ email: 'a@example.com', plan: 'radar', locale: 'es' });
    expect(body.metadata).toEqual({ radar_locale: 'es' });
  });

  it('rejects an unsupported region before calling Creem', async () => {
    const { res } = await checkout({ email: 'a@example.com', plan: 'radar', region: 'ZZ' });
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends no metadata for a credit pack or for a caller without a selection', async () => {
    const pack = await checkout({ email: 'a@example.com', credits: '5', cpv: '72' });
    expect(pack.res.statusCode).toBe(303);
    expect(pack.body).not.toHaveProperty('metadata');
    fetchMock.mockClear();
    const plain = await checkout({ email: 'a@example.com', plan: 'radar' });
    expect(plain.body).not.toHaveProperty('metadata');
    fetchMock.mockClear();
    const legacy = await checkout({ email: 'a@example.com', cpv: '72' });
    expect(legacy.body).not.toHaveProperty('metadata');
  });

  it('does not subscribe anyone before the payment is confirmed', async () => {
    await checkout({ email: 'a@example.com', plan: 'radar', cpv: '72', region: 'ES30', locale: 'es' });
    expect(await lead('a@example.com')).toBeUndefined();
  });
});

describe('a paid plan joins the weekly radar', () => {
  it('stores the selection and sends the full filtered list to a direct buyer', async () => {
    await seedSignals(20);
    await purchase('direct@example.com', PLANS.radarMonthly, {
      metadata: { radar_cpv: '72', radar_region: 'ES30', radar_locale: 'es' },
    });
    expect(await lead('direct@example.com')).toMatchObject({
      status: 'paid', channel: 'creem', cpv: '72', region: 'ES30', locale: 'es', unsubscribed_at: null,
    });
    const [mail, ...rest] = await digest();
    expect(rest).toEqual([]);
    expect(mail.to).toBe('direct@example.com');
    expect(mail.subject).toBe('EU Tenders AI: 10 renovaciones de software e IT');
    expect(mail.html).toContain('Contract 1<');
    expect(mail.html).not.toContain('Contract 2<');
  });

  it('replaces the filters of an earlier free signup, including an explicit "any"', async () => {
    await seedSignals(4);
    await db.query(
      `INSERT INTO demo_requests (email, channel, source_url, cpv, region, locale, unsubscribed_at)
       VALUES ('lead@example.com', 'homepage', '/v1/demo/request?cpv=72&region=ES511', '72', 'ES511', 'en', now())`,
    );
    await purchase('Lead@Example.com', PLANS.radarMonthly, {
      metadata: { radar_cpv: 'any', radar_region: 'any', radar_locale: 'en' },
    });
    expect(await lead('lead@example.com')).toMatchObject({ status: 'paid', channel: 'homepage', unsubscribed_at: null });
    const [mail] = await digest();
    expect(mail.subject).toBe('EU Tenders AI: 4 software and IT renewals');
  });

  it('keeps earlier filters when the purchase carries no selection', async () => {
    await db.query(
      `INSERT INTO demo_requests (email, channel, cpv, region, locale) VALUES ('keep@example.com', 'homepage', '48', 'ES300', 'es')`,
    );
    await purchase('keep@example.com', PLANS.radarMonthly);
    expect(await lead('keep@example.com')).toMatchObject({ cpv: '48', region: 'ES300', locale: 'es', status: 'paid' });
  });

  it('reads the selection from the subscription when the checkout metadata is empty', async () => {
    await purchase('sub@example.com', PLANS.radarMonthly, {
      metadata: {}, subscription: { metadata: { radar_cpv: '48', radar_region: 'any', radar_locale: 'es' } },
    });
    expect(await lead('sub@example.com')).toMatchObject({ cpv: '48', region: '', locale: 'es' });
  });

  it('ignores selection values that are not supported', async () => {
    await purchase('odd@example.com', PLANS.radarMonthly, {
      metadata: { radar_cpv: '45', radar_region: 'ZZ', radar_locale: 'xx' },
    });
    expect(await lead('odd@example.com')).toMatchObject({ cpv: null, region: null, locale: null });
  });

  it('does not enrol a credit-pack buyer', async () => {
    await purchase('credits@example.com', 'prod_c5');
    expect(await lead('credits@example.com')).toBeUndefined();
  });

  it.each([['the legacy product', 'prod_legacy'], ['no product id', undefined]])(
    'does not enrol a purchase of %s, which grants no plan',
    async (_label, product) => {
      await webhook('checkout.completed', {
        customer: { email: 'legacy@example.com' }, ...(product ? { product: { id: product } } : {}),
      });
      expect(await account('legacy@example.com')).toEqual({ plan: null, days: 30 });
      expect(await lead('legacy@example.com')).toBeUndefined();
    },
  );

  it('recovers active subscribers who paid before enrolment existed, and only those', async () => {
    await seedSignals(12);
    await db.query(
      `INSERT INTO api_clients (key_hash, kind, email, plan, current_period_end) VALUES
        ('h1', 'creem', 'Old@Example.com', 'pro', $1),
        ('h2', 'creem', 'lapsed@example.com', 'radar', $2),
        ('h3', 'creem', 'noplan@example.com', NULL, $1)`,
      [inDays(10), inDays(-1)],
    );
    const mails = await digest();
    expect(mails.map((m) => m.to)).toEqual(['old@example.com']);
    expect(mails[0].subject).toBe('EU Tenders AI: 12 software and IT renewals');
    expect(await digest()).toEqual([]);
  });

  it('respects an unsubscribe across renewals', async () => {
    await purchase('stop@example.com', PLANS.radarMonthly);
    await db.query(`UPDATE demo_requests SET unsubscribed_at = now() WHERE email = 'stop@example.com'`);
    await renewal('stop@example.com', PLANS.radarMonthly, inDays(30), inDays(60));
    expect((await lead('stop@example.com'))?.unsubscribed_at).toBeTruthy();
    expect(await digest()).toEqual([]);
  });

  it('never purges the row of an active subscriber in the 180-day sweep', async () => {
    await purchase('yearly@example.com', PLANS.radarAnnual);
    await db.query(
      `INSERT INTO demo_requests (email, channel, status) VALUES ('gone@example.com', 'homepage', 'lost')`,
    );
    await db.query(`UPDATE demo_requests SET created_at = $1`, [inDays(-200)]);
    const res = await app.inject({ method: 'POST', url: '/v1/demo/request', payload: { email: 'new@example.com' } });
    expect(res.statusCode).toBeLessThan(300);
    expect(await lead('gone@example.com')).toBeUndefined();
    expect(await lead('yearly@example.com')).toBeDefined();
  });
});

describe('retention between the end of a period and its renewal', () => {
  async function sweep(email: string, endedDaysAgo: number) {
    await purchase(email, PLANS.radarMonthly, { metadata: { radar_cpv: '72', radar_region: 'ES30' } });
    await db.query(`UPDATE demo_requests SET created_at = $1, unsubscribed_at = now()`, [inDays(-200)]);
    await db.query(`UPDATE api_clients SET current_period_end = $1`, [inDays(-endedDaysAgo)]);
    await app.inject({ method: 'POST', url: '/v1/demo/request', payload: { email: 'new@example.com' } });
  }

  it('keeps the filters and the unsubscribe while a renewal is pending', async () => {
    await sweep('gap@example.com', 0.01);
    await renewal('gap@example.com', PLANS.radarMonthly, inDays(0), inDays(30));
    expect(await lead('gap@example.com')).toMatchObject({ cpv: '72', region: 'ES30' });
    expect((await digest()).map((m) => m.to)).not.toContain('gap@example.com');
  });

  it('purges the row once the plan has been over for more than 30 days', async () => {
    await sweep('left@example.com', 31);
    expect(await lead('left@example.com')).toBeUndefined();
  });
});

describe('plan access lasts for the paid period', () => {
  it('uses the period end reported by Creem', async () => {
    await purchase('p@example.com', PLANS.radarMonthly, { subscription: { current_period_end_date: inDays(31) } });
    expect(await account('p@example.com')).toEqual({ plan: 'radar', days: 31 });
  });

  it('gives an annual plan a year when Creem reports no period', async () => {
    await purchase('y@example.com', PLANS.proAnnual);
    expect(await account('y@example.com')).toEqual({ plan: 'pro', days: 365 });
  });

  it('extends access when a renewal is paid', async () => {
    await purchase('r@example.com', PLANS.radarMonthly, { subscription: { current_period_end_date: inDays(1) } });
    await renewal('r@example.com', PLANS.radarMonthly, inDays(1), inDays(31));
    expect(await account('r@example.com')).toEqual({ plan: 'radar', days: 31 });
  });

  it('never shortens access when an older renewal arrives late', async () => {
    await purchase('l@example.com', PLANS.radarMonthly, { subscription: { current_period_end_date: inDays(30) } });
    await renewal('l@example.com', PLANS.radarMonthly, inDays(-31), inDays(-1));
    expect(await account('l@example.com')).toEqual({ plan: 'radar', days: 30 });
  });

  it('does not downgrade an active Pro when a leftover Radar subscription renews', async () => {
    await purchase('u@example.com', PLANS.proMonthly, { subscription: { current_period_end_date: inDays(20) } });
    await renewal('u@example.com', PLANS.radarMonthly, inDays(0), inDays(30));
    expect(await account('u@example.com')).toEqual({ plan: 'pro', days: 20 });
  });

  it('does not downgrade or shorten a plan without an end date', async () => {
    await db.query(`INSERT INTO api_clients (key_hash, kind, email, plan) VALUES ('h1', 'creem', 'open@example.com', 'team')`);
    await renewal('open@example.com', PLANS.radarMonthly, inDays(0), inDays(30));
    const stored = await db.query(`SELECT plan, current_period_end FROM api_clients WHERE email = 'open@example.com'`);
    expect(stored.rows[0]).toEqual({ plan: 'team', current_period_end: null });
  });

  it('applies a downgrade once the higher plan has run out', async () => {
    await purchase('d@example.com', PLANS.proMonthly, { subscription: { current_period_end_date: inDays(0) } });
    await renewal('d@example.com', PLANS.radarMonthly, inDays(0), inDays(30));
    expect(await account('d@example.com')).toEqual({ plan: 'radar', days: 30 });
  });

  it('grants nothing for a renewal of an unknown product or unknown account', async () => {
    await renewal('ghost@example.com', PLANS.radarMonthly, inDays(0), inDays(30));
    expect(await account('ghost@example.com')).toBeUndefined();
    await purchase('x@example.com', PLANS.radarMonthly, { subscription: { current_period_end_date: inDays(5) } });
    await renewal('x@example.com', 'prod_unknown', inDays(5), inDays(35));
    expect(await account('x@example.com')).toEqual({ plan: 'radar', days: 5 });
  });
});

describe('plan welcome email', () => {
  function mails(): Array<{ to: string[]; subject: string; html: string }> {
    return fetchMock.mock.calls
      .filter((call) => String(call[0]).includes('api.resend.com'))
      .map((call) => JSON.parse(String((call[1] as RequestInit).body)));
  }

  it('confirms the weekly radar and its filters, and only shows calls the plan includes', async () => {
    await purchase('w@example.com', PLANS.radarMonthly, {
      metadata: { radar_cpv: '72', radar_region: 'ES30', radar_locale: 'es' },
    });
    await vi.waitFor(() => expect(mails()).toHaveLength(1));
    const [mail] = mails();
    expect(mail.to).toEqual(['w@example.com']);
    expect(mail.subject).toBe('Tu plan Radar de EU Tenders AI está activo');
    expect(mail.html).toContain('CPV 72');
    expect(mail.html).toContain('ES30');
    expect(mail.html).toMatch(/lct_/);
    expect(mail.html).toContain('/v1/radar/list');
    expect(mail.html).not.toContain('/v1/search');
    expect(mail.html).not.toContain('/v1/plans/buyers');
  });

  it('welcomes an existing API customer without issuing or showing a new key', async () => {
    const key = 'lct_existingcreditskey0001';
    await db.query(`INSERT INTO api_clients (key_hash, kind, email) VALUES ($1, 'creem', 'api@example.com')`, [hashKey(key)]);
    await purchase('api@example.com', PLANS.proMonthly);
    await vi.waitFor(() => expect(mails()).toHaveLength(1));
    const [mail] = mails();
    expect(mail.subject).toBe('Your EU Tenders AI Pro plan is active');
    expect(mail.html).not.toMatch(/lct_/);
    expect(mail.html).toContain('/v1/plans/buyers');
    const stored = await db.query(`SELECT key_hash FROM api_clients WHERE email = 'api@example.com'`);
    expect(stored.rows[0]).toEqual({ key_hash: hashKey(key) });
  });

  it('mentions only the filters the purchase stated', async () => {
    await purchase('one@example.com', PLANS.radarMonthly, { metadata: { radar_cpv: '48' } });
    await vi.waitFor(() => expect(mails()).toHaveLength(1));
    expect(mails()[0].html).toContain('<strong>CPV 48</strong>');
    expect(mails()[0].html).not.toContain('all regions');
    await purchase('two@example.com', PLANS.radarMonthly, { metadata: { radar_region: 'any' } });
    await vi.waitFor(() => expect(mails()).toHaveLength(2));
    expect(mails()[1].html).toContain('<strong>all regions</strong>');
    expect(mails()[1].html).not.toContain('CPV 48');
  });

  it('sends a legacy buyer the API key email, never a plan welcome', async () => {
    await purchase('legacy@example.com', 'prod_legacy');
    await vi.waitFor(() => expect(mails()).toHaveLength(1));
    expect(mails()[0].subject).toBe('Your EU Tenders AI API key — welcome to the monthly plan');
    expect(mails()[0].html).not.toContain('/v1/radar/list');
    await purchase('legacy@example.com', 'prod_legacy');
    await new Promise((r) => setTimeout(r, 10));
    expect(mails()).toHaveLength(1);
  });

  it('does not send another welcome on renewal', async () => {
    await purchase('once@example.com', PLANS.radarMonthly);
    await vi.waitFor(() => expect(mails()).toHaveLength(1));
    await renewal('once@example.com', PLANS.radarMonthly, inDays(30), inDays(60));
    await new Promise((r) => setTimeout(r, 10));
    expect(mails()).toHaveLength(1);
  });
});

describe('pricing form', () => {
  it('posts the selected CPV, region and locale with a plan checkout', async () => {
    const web = Fastify({ logger: false });
    registerWeb(web, config);
    const page = await web.inject({ method: 'GET', url: '/es/pricing?plan=radar&interval=annual' });
    await web.close();
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const dom = new JSDOM(page.body, {
      url: 'https://eutendersai.com/es/pricing?plan=radar&interval=annual',
      runScripts: 'dangerously',
      beforeParse(window) {
        Object.assign(window, {
          fetch: async (url: string, init?: { body?: string }) => {
            if (init?.body) requests.push({ url, body: JSON.parse(init.body) });
            return { ok: false, status: 500, json: async () => ({}) };
          },
        });
      },
    });
    const { document, Event } = dom.window;
    const form = document.querySelector<HTMLFormElement>('form[data-checkout="1"]')!;
    const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    // Browsers expose fields as form.<name>; jsdom does not.
    for (const name of ['email', 'cpv', 'region', 'plan', 'interval']) {
      Object.defineProperty(form, name, { value: field(name) });
    }
    field('email').value = 'buyer@example.com';
    field('cpv').value = '48';
    field('region').value = 'ES30';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(requests.some((r) => r.url === '/v1/creem/checkout')).toBe(true));
    dom.window.close();
    expect(requests.find((r) => r.url === '/v1/creem/checkout')!.body).toMatchObject({
      email: 'buyer@example.com', plan: 'radar', interval: 'annual', cpv: '48', region: 'ES30', locale: 'es',
    });
  });
});

describe('on PostgreSQL with every migration applied', () => {
  it('runs enrolment, recovery, renewal and the sweep', async () => {
    const pg = await startEmbeddedTestDb(55474, 'licita-plan-radar-');
    await app.close();
    await db.end();
    db = pg.db;
    app = await buildServer(config, db);
    try {
      await purchase('real@example.com', PLANS.radarMonthly, {
        metadata: { radar_cpv: '72', radar_region: 'any', radar_locale: 'es' },
        subscription: { current_period_end_date: inDays(1) },
      });
      expect(await lead('real@example.com')).toMatchObject({ status: 'paid', cpv: '72', region: '', locale: 'es' });
      await renewal('real@example.com', PLANS.radarMonthly, inDays(1), inDays(31));
      expect(await account('real@example.com')).toEqual({ plan: 'radar', days: 31 });
      await db.query(
        `INSERT INTO api_clients (key_hash, kind, email, plan, current_period_end) VALUES ('h1', 'creem', 'Old@Example.com', 'pro', $1)`,
        [inDays(10)],
      );
      expect((await digest()).map((m) => m.to).sort()).toEqual(['old@example.com', 'real@example.com']);
      await db.query(`INSERT INTO demo_requests (email, status) VALUES ('gone@example.com', 'lost')`);
      await db.query(`UPDATE demo_requests SET created_at = now() - interval '200 days'`);
      await app.inject({ method: 'POST', url: '/v1/demo/request', payload: { email: 'new@example.com' } });
      const left = await db.query(`SELECT email FROM demo_requests ORDER BY email`);
      expect(left.rows.map((r) => (r as { email: string }).email)).toEqual(['new@example.com', 'old@example.com', 'real@example.com']);
    } finally {
      await app.close();
      await pg.stop();
      db = await makeTestDb();
      app = await buildServer(config, db);
    }
  }, 60_000);
});
