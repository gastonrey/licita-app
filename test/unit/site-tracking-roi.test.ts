// Site, tracking, GDPR, VAT, ROI and ads conversion contracts for EU Tenders AI.
// Written before the implementation.

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { JSDOM } from 'jsdom';
import { buildServer } from '../../src/api/server.js';
import { registerWeb } from '../../src/web/pages.js';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { resetPayments } from '../../src/pay/middleware.js';
import type { Db } from '../../src/db/client.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

const MIG007 = readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8');
const MIG008 = readFileSync(new URL('../../migrations/008_demo_funnel.sql', import.meta.url), 'utf8');
const MIG012 = readFileSync(new URL('../../migrations/012_radar_digest.sql', import.meta.url), 'utf8');
const MIG016 = readFileSync(new URL('../../migrations/016_competitive_plan.sql', import.meta.url), 'utf8');
const MIG020 = readFileSync(new URL('../../migrations/020_demo_utm.sql', import.meta.url), 'utf8');

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function seedRadar(db: Db): Promise<void> {
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts) VALUES
      (1, 1, 'b1', 'Ayuntamiento de Test', 'ayuntamiento de test', 'ES', 'ES511')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm) VALUES (1, 1, 'c1', 'Soft SL', 'soft sl')`,
  );
  await db.query(
    `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, estimated_value, currency, nuts, url, deadline)
     VALUES (1, 1, '111-2026', 'Servicios IT', '72000000', $1, 1, 180000, 'EUR', 'ES511', NULL, $2)`,
    [isoInDays(-10), `${isoInDays(20)}T12:00:00Z`],
  );
  await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'a1', $1)`, [isoInDays(-400)]);
  await db.query(
    `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date)
     VALUES (1, 1, 1, 1, '72000000', 'Mantenimiento ciber', 120000, 'EUR', $1)`,
    [isoInDays(220)],
  );
  await db.query(
    `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis)
     VALUES (1, 1, '72000000', 1, 1, 'duration_expiry', $1, $2, 'medium', '{"rule":"explicit_end_date"}'::jsonb)`,
    [isoInDays(30), isoInDays(120)],
  );
}

async function demoDb(): Promise<Db> {
  const db = await makeTestDb();
  await db.query(MIG007);
  await db.query(MIG008);
  await db.query(MIG012);
  await db.query(MIG016);
  await db.query(MIG020);
  return db;
}

async function web(url: string, opts: { db?: Db; config?: ReturnType<typeof makeTestConfig> } = {}) {
  const app = Fastify({ logger: false });
  registerWeb(app, opts.config ?? makeTestConfig(), opts.db);
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res;
}

describe('GET /health survives a slow SELECT 1 that radar queries also survive', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    await app?.close();
    resetPayments();
  });

  it('returns 200 when SELECT 1 takes longer than one second', async () => {
    const db = {
      query: async () => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return { rows: [{ '?column?': 1 }] };
      },
      on: () => undefined,
      end: async () => undefined,
    } as unknown as Db;
    app = await buildServer(makeTestConfig(), db);
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', db: 'up' });
  }, 10_000);
});

describe('GET /api', () => {
  it('301-redirects /api and /api/ to /docs', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());
    const bare = await app.inject({ method: 'GET', url: '/api' });
    const slash = await app.inject({ method: 'GET', url: '/api/' });
    expect(bare.statusCode).toBe(301);
    expect(bare.headers.location).toBe('/docs');
    expect(slash.statusCode).toBe(301);
    expect(slash.headers.location).toBe('/docs');
    await app.close();
  });
});

describe('public GitHub links and radar defaults', () => {
  it('removes github.com/gastonrey/licita-app from / and /radar', async () => {
    for (const url of ['/', '/es', '/radar', '/es/radar']) {
      const res = await web(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).not.toContain('github.com/gastonrey/licita-app');
    }
  });

  it('loads the homepage sample with cpv=72 and keeps radar default cpv=72', async () => {
    const home = await web('/');
    expect(home.body).toContain('/v1/radar/preview?cpv=72&window_months=12');
    expect(home.body).not.toContain("fetch('/v1/radar/preview?window_months=12')");
    const radar = await web('/radar');
    expect(radar.body).toContain('value="72" selected');
    expect(radar.body).toContain('window_months');
  });
});

describe('EU-wide B2B VAT copy', () => {
  it('does not assume 21% Spanish VAT on every checkout', async () => {
    for (const url of ['/pricing', '/es/pricing', '/terms', '/es/terms', '/docs', '/developers']) {
      const res = await web(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.body, url).not.toMatch(/21\s*%|21 %|47[.,]19/);
      expect(res.body, url).toMatch(/reverse charge|inversión del sujeto pasivo/i);
    }
  });
});

describe('ROI, use cases, consent, pixels and calendar CTA', () => {
  it('renders an evidence-based CPV 72 ROI block from a real preview row', async () => {
    const db = await makeTestDb();
    await seedRadar(db);
    const data = await radarPreviewData(db, { cpv: '72', window_months: 12 });
    const row = (data.renewals as { rows: Array<Record<string, unknown>> }).rows[0];
    expect(row.buyer).toMatchObject({ country: 'ES' });
    const home = await web('/', { db });
    expect(home.body).toContain('id="roi-evidence"');
    expect(home.body).toContain('€120,000');
    expect(home.body).toContain('ES');
    expect(home.body).toContain('€39');
    expect(home.body).toContain('Mantenimiento ciber');
    const radar = await web('/radar', { db });
    expect(radar.body).toContain('id="roi-evidence"');
    expect(radar.body).toContain('€120,000');
    await db.end();
  });

  it('shows an honest empty ROI state when no upcoming CPV 72 value exists', async () => {
    const db = await makeTestDb();
    const home = await web('/', { db });
    expect(home.body).toContain('id="roi-evidence"');
    expect(home.body).toMatch(/No upcoming CPV 72 renewal with a reported contract value|No hay una renovación CPV 72/);
    expect(home.body).not.toContain('€120,000');
    await db.end();
  });

  it('lists the three procurement use cases in EN and ES on / and /radar', async () => {
    const enHome = await web('/');
    const enRadar = await web('/radar');
    const esHome = await web('/es');
    const esRadar = await web('/es/radar');
    for (const body of [enHome.body, enRadar.body]) {
      expect(body).toContain('expire in 6-12 months');
      expect(body).toContain('competitors');
      expect(body).toContain('Prepare bids months ahead');
    }
    for (const body of [esHome.body, esRadar.body]) {
      expect(body).toMatch(/6-12 meses|6–12 meses/);
      expect(body).toMatch(/competidor/i);
      expect(body).toMatch(/meses de antelación|con meses de antelación/i);
    }
  });

  it('ships a GDPR marketing-consent banner and does not boot pixels before consent', async () => {
    const config = makeTestConfig({
      metaPixelId: '1234567890',
      xPixelId: 'xpixel99',
      xConversionEventId: 'tw-conv-1',
    });
    const en = await web('/', { config });
    const es = await web('/es', { config });
    expect(en.body).toContain('id="consent-banner"');
    expect(en.body).toContain('Accept');
    expect(en.body).toContain('Reject');
    expect(es.body).toContain('Aceptar');
    expect(es.body).toContain('Rechazar');
    expect(en.body).toContain('1234567890');
    expect(en.body).toContain('xpixel99');
    expect(en.body).not.toContain('connect.facebook.net');
    expect(en.body).not.toContain('static.ads-twitter.com');
    const boot = en.body;
    expect(boot).toMatch(/marketingConsent|euTendersMarketingConsent/);
  });

  it('renders the optional 15-minute call only when CALENDAR_BOOKING_URL is set', async () => {
    const off = await web('/radar');
    expect(off.body).not.toContain('15-minute');
    expect(off.body).not.toContain('data-calendar-url');
    const offHome = await web('/');
    expect(offHome.body).not.toContain('15-minute');
    expect(offHome.body).not.toContain('data-calendar-url');
    const config = makeTestConfig({ calendarBookingUrl: 'https://cal.example/eu-tenders' });
    for (const url of ['/radar', '/', '/pricing']) {
      const on = await web(url, { config });
      expect(on.body, url).toContain('data-calendar-url="https://cal.example/eu-tenders"');
      expect(on.body, url).toMatch(/15-minute|15 minutos/);
    }
  });

  it('rejects a non-https CALENDAR_BOOKING_URL instead of rendering it', async () => {
    const res = await web('/', {
      config: makeTestConfig({ calendarBookingUrl: 'javascript:alert(1)' }),
    });
    expect(res.body).not.toContain('data-calendar-url');
    expect(res.body).not.toContain('javascript:alert(1)');
  });

  it('exposes a cookie-settings control that reopens the consent banner (EN/ES)', async () => {
    for (const [url, label] of [['/', 'Cookie settings'], ['/es', 'Configurar cookies']] as const) {
      const res = await web(url);
      expect(res.body, url).toContain('data-consent-open');
      expect(res.body, url).toContain(label);
    }
    const html = (await web('/')).body;
    const dom = new JSDOM(html, {
      url: 'https://eutendersai.com/',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        (window as unknown as { fetch: unknown }).fetch = async () => ({
          ok: true,
          status: 200,
          json: async () => ({ data: { renewals: { rows: [], shown: 0, total: 0 }, opportunities: { rows: [], shown: 0, total: 0 } } }),
        });
      },
    });
    const doc = dom.window.document;
    const banner = doc.getElementById('consent-banner') as HTMLElement;
    expect(banner.hidden).toBe(false);
    (doc.querySelector('[data-consent="reject"]') as HTMLButtonElement).click();
    expect(banner.hidden).toBe(true);
    expect(dom.window.localStorage.getItem('euTendersMarketingConsent')).toBe('rejected');
    (doc.querySelector('[data-consent-open]') as HTMLButtonElement).click();
    expect(banner.hidden).toBe(false);
    dom.window.close();
  });
});

describe('UTM capture and demo request persistence', () => {
  it('stores utm, referrer and landing_path with a new signup', async () => {
    const db = await demoDb();
    const app = await buildServer(makeTestConfig({ operatorKey: 'utm' }), db);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=radar',
      payload: {
        email: 'buyer@example.com',
        cpv: '72',
        utm_source: 'meta',
        utm_medium: 'paid',
        utm_campaign: 'radar_test1',
        utm_content: 'hook1',
        utm_term: 'cpv72',
        referrer: 'https://facebook.com/',
        landing_path: '/radar?cpv=72&window_months=12&utm_source=meta',
        event_id: 'evt-utm-1',
        marketing_consent: false,
      },
    });
    expect(res.statusCode).toBe(201);
    const row = (await db.query('SELECT * FROM demo_requests WHERE email = $1', ['buyer@example.com'])).rows[0] as Record<
      string,
      unknown
    >;
    expect(row.utm_source).toBe('meta');
    expect(row.utm_medium).toBe('paid');
    expect(row.utm_campaign).toBe('radar_test1');
    expect(row.utm_content).toBe('hook1');
    expect(row.utm_term).toBe('cpv72');
    expect(row.referrer).toBe('https://facebook.com/');
    expect(String(row.landing_path)).toContain('/radar?cpv=72');
    await app.close();
    await db.end();
  });

  it('stores a direct visit referrer as null instead of the page URL from the Referer header', async () => {
    const db = await demoDb();
    const app = await buildServer(makeTestConfig({ operatorKey: 'utm' }), db);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=radar',
      headers: { referer: 'https://eutendersai.com/radar?utm_source=meta' },
      payload: {
        email: 'direct@example.com',
        landing_path: '/radar',
        event_id: 'evt-direct-1',
        marketing_consent: false,
      },
    });
    expect(res.statusCode).toBe(201);
    const row = (await db.query('SELECT referrer, landing_path FROM demo_requests WHERE email = $1', ['direct@example.com'])).rows[0] as Record<string, unknown>;
    expect(row.referrer).toBeNull();
    expect(row.landing_path).toBe('/radar');
    await app.close();
    await db.end();
  });

  it('is replay-safe when migration 020 is applied twice', async () => {
    const db = await demoDb();
    await db.query(MIG020);
    await db.end();
  });
});

describe('Meta CAPI CompleteRegistration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetPayments();
  });

  it('posts CompleteRegistration with the shared event_id when consent and token are set', async () => {
    const db = await demoDb();
    const fetchMock = vi.fn(async () => new Response('{"events_received":1}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const app = await buildServer(
      makeTestConfig({
        metaPixelId: '1234567890',
        metaCapiAccessToken: 'capi-token',
      }),
      db,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/v1/demo/request',
      payload: {
        email: 'capi@example.com',
        event_id: 'shared-event-1',
        marketing_consent: true,
      },
    });
    expect(res.statusCode).toBe(201);
    await new Promise((r) => setTimeout(r, 20));
    const capiCall = fetchMock.mock.calls.find((call) => String(call[0]).includes('graph.facebook.com'));
    expect(capiCall).toBeTruthy();
    const body = JSON.parse(String((capiCall?.[1] as RequestInit | undefined)?.body ?? '{}')) as {
      data: Array<{ event_name: string; event_id: string }>;
    };
    expect(body.data[0].event_name).toBe('CompleteRegistration');
    expect(body.data[0].event_id).toBe('shared-event-1');
    await app.close();
    await db.end();
  });

  it('does not call Meta CAPI without marketing consent', async () => {
    const db = await demoDb();
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const app = await buildServer(
      makeTestConfig({ metaPixelId: '1234567890', metaCapiAccessToken: 'capi-token' }),
      db,
    );
    await app.inject({
      method: 'POST',
      url: '/v1/demo/request',
      payload: { email: 'noconsent@example.com', event_id: 'e2', marketing_consent: false },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('graph.facebook.com'))).toBe(false);
    await app.close();
    await db.end();
  });
});

describe('client identifiers and landing UTM persistence', () => {
  it('renames remaining relicita JS identifiers to euTenders*', async () => {
    const home = await web('/');
    expect(home.body).toContain('euTendersEsc');
    expect(home.body).toContain('euTendersRenewalTable');
    expect(home.body).toContain('euTendersLoad');
    expect(home.body).not.toContain('relicitaEsc');
    expect(home.body).not.toContain('relicitaLoad');
    expect(home.body).not.toContain('relicitaRenewalTable');
  });

  it('keeps the first-touch referrer (including an empty direct referrer) across pages', async () => {
    const html = (await web('/')).body;
    const stored = new Map<string, string>();
    const storage = {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => {
        stored.set(k, v);
      },
      removeItem: (k: string) => stored.delete(k),
    };
    const parse = (url: string, referrer?: string) => {
      const dom = new JSDOM(html, {
        url,
        ...(referrer ? { referrer } : {}),
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        beforeParse(window) {
          (window as unknown as { fetch: unknown }).fetch = async () => ({
            ok: true,
            status: 200,
            json: async () => ({ data: { renewals: { rows: [], shown: 0, total: 0 }, opportunities: { rows: [], shown: 0, total: 0 } } }),
          });
          Object.defineProperty(window, 'sessionStorage', { value: storage });
        },
      });
      return dom;
    };
    const first = parse('https://eutendersai.com/?utm_source=meta&utm_campaign=first');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const afterFirst = JSON.parse(stored.get('euTendersAttribution') || '{}') as Record<string, string>;
    expect(afterFirst.utm_source).toBe('meta');
    expect(afterFirst.utm_campaign).toBe('first');
    expect(afterFirst.referrer).toBe('');
    first.window.close();

    const second = parse(
      'https://eutendersai.com/radar?utm_source=x&utm_campaign=second',
      'https://eutendersai.com/',
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    const afterSecond = JSON.parse(stored.get('euTendersAttribution') || '{}') as Record<string, string>;
    expect(afterSecond.utm_source).toBe('meta');
    expect(afterSecond.utm_campaign).toBe('first');
    expect(afterSecond.referrer).toBe('');
    expect(afterSecond.landing_path).toContain('utm_source=meta');
    second.window.close();
  });

  it('keeps the paid landing query selectable and stores UTMs in sessionStorage on page load', async () => {
    const html = (await web('/radar?cpv=72&window_months=12&utm_source=meta&utm_medium=paid&utm_campaign=radar_test1&utm_content=hook1')).body;
    const requested: string[] = [];
    const stored = new Map<string, string>();
    const dom = new JSDOM(html, {
      url: 'https://eutendersai.com/radar?cpv=72&window_months=12&utm_source=meta&utm_medium=paid&utm_campaign=radar_test1&utm_content=hook1',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        (window as unknown as { fetch: unknown }).fetch = async (url: string) => {
          requested.push(String(url));
          return {
            ok: true,
            status: 200,
            json: async () => ({ data: { renewals: { rows: [], shown: 0, total: 0 }, opportunities: { rows: [], shown: 0, total: 0 } } }),
          };
        };
        Object.defineProperty(window, 'sessionStorage', {
          value: {
            getItem: (k: string) => stored.get(k) ?? null,
            setItem: (k: string, v: string) => {
              stored.set(k, v);
            },
            removeItem: (k: string) => stored.delete(k),
          },
        });
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((dom.window.document.querySelector('#radar-filters select[name="cpv"]') as HTMLSelectElement).value).toBe('72');
    expect((dom.window.document.querySelector('#radar-filters select[name="window_months"]') as HTMLSelectElement).value).toBe('12');
    expect(requested.some((url) => url.includes('cpv=72') && url.includes('window_months=12'))).toBe(true);
    const attribution = [...stored.values()].join(' ');
    expect(attribution).toContain('meta');
    expect(attribution).toContain('radar_test1');
    expect(attribution).toContain('hook1');
    dom.window.close();
  });
});
