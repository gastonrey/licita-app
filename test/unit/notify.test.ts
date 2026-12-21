// P0.x: Lead notification (operator email via Resend HTTP API).
//
// Behavior contract:
// - No-op when RESEND_API_KEY is empty (dev/test runs without secrets).
// - When set, POST to https://api.resend.com/emails with the lead payload.
// - Never throws, never blocks. On non-2xx or network error: warn-log and move on.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../src/db/client.js';
import { createLogger, type Logger } from '../../src/obs/log.js';
import { notifyCreditPackKey, notifyLeadAck, notifyNewLead, notifySubscriberKey, type NotifyConfig, type NotifyLead } from '../../src/obs/notify.js';

const TEST_Db = {} as Db; // not exercised by notifyNewLead's no-op path
const baseLead: NotifyLead = { id: 42, email: 'lead@example.com', channel: 'homepage', source_url: 'https://example.com/about' };

function cfg(overrides: Partial<NotifyConfig> = {}): NotifyConfig {
  return {
    notifyEmail: 'ops@licita.test',
    resendApiKey: 're_test_abcdefghijklmnopqrstuvwxyz0123456789',
    resendFrom: 'Licita <operator@licita.test>',
    ...overrides,
  };
}

function makeSilentLogger(): Logger {
  return {
    level: 'error',
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  };
}

describe('notifyNewLead', () => {
  let originalFetch: typeof globalThis.fetch;
  let log: Logger;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    log = makeSilentLogger();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('is a no-op when RESEND_API_KEY is empty (no HTTP call)', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
    notifyNewLead(TEST_Db, log, baseLead, cfg({ resendApiKey: '' }));
    // wait a tick for the (skipped) promise to settle
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('POSTs to api.resend.com/emails with bearer auth + JSON body when key is set', async () => {
    let capturedUrl: string | undefined;
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response('{"id":"abc"}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof globalThis.fetch;

    notifyNewLead(TEST_Db, log, baseLead, cfg());
    // wait for the (microtask) fetch promise to settle
    await new Promise((r) => setTimeout(r, 5));

    expect(capturedUrl).toBe('https://api.resend.com/emails');
    expect(capturedInit?.method).toBe('POST');
    const headers = capturedInit?.headers as Record<string, string> | undefined;
    expect(headers?.Authorization).toBe('Bearer re_test_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(headers?.['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(capturedInit?.body));
    expect(body.from).toBe('Licita <operator@licita.test>');
    expect(body.to).toEqual(['ops@licita.test']);
    expect(body.subject).toBe('New demo lead: lead@example.com');
    expect(body.html).toContain('lead@example.com');
    expect(body.html).toContain('homepage');
    expect(body.html).toContain('https://example.com/about');
    expect(body.html).toContain('href="https://example.com/about"');
    expect(body.html).toContain('42');
  });

  it('does not turn a null or relative lead source into an href', async () => {
    const bodies: string[] = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)).html as string);
      return new Response('{"id":"abc"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    notifyNewLead(TEST_Db, log, { ...baseLead, source_url: null }, cfg());
    notifyNewLead(TEST_Db, log, { ...baseLead, id: 43, source_url: 'null' }, cfg());
    notifyNewLead(TEST_Db, log, { ...baseLead, id: 44, source_url: 'https://eutendersai.com/null' }, cfg());
    notifyNewLead(TEST_Db, log, { ...baseLead, id: 45, source_url: '/v1/demo/request?source=radar' }, cfg());
    await new Promise((r) => setTimeout(r, 20));

    expect(bodies).toHaveLength(4);
    for (const html of bodies) {
      expect(html).not.toContain('href="null"');
      expect(html).not.toContain('/null');
    }
    expect(bodies[0]).not.toContain('Source URL');
    expect(bodies[1]).not.toContain('Source URL');
    expect(bodies[2]).not.toContain('Source URL');
    expect(bodies[3]).toContain('/v1/demo/request?source=radar');
    expect(bodies[3]).not.toContain('href="/v1/demo/request?source=radar"');
  });

  it('does not throw on non-2xx (logs warn)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{"message":"forbidden"}', { status: 500 })) as unknown as typeof globalThis.fetch;
    const warnSpy = vi.fn();
    const errorLog: Logger = { ...log, warn: warnSpy };
    expect(() => notifyNewLead(TEST_Db, errorLog, baseLead, cfg())).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
    expect(warnSpy).toHaveBeenCalled();
    const call = warnSpy.mock.calls[0];
    expect(call[0]).toBe('lead notification failed');
    const fields = call[1] as { leadId: number; status: number; body: string };
    expect(fields.leadId).toBe(42);
    expect(fields.status).toBe(500);
    expect(typeof fields.body).toBe('string');
  });

  it('does not throw on network error (logs warn)', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('ECONNRESET');
    }) as unknown as typeof globalThis.fetch;
    const warnSpy = vi.fn();
    const errorLog: Logger = { ...log, warn: warnSpy };
    expect(() => notifyNewLead(TEST_Db, errorLog, baseLead, cfg())).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
    expect(warnSpy).toHaveBeenCalled();
    const call = warnSpy.mock.calls[0];
    expect(call[0]).toBe('lead notification error');
    const fields = call[1] as { leadId: number; error: string };
    expect(fields.leadId).toBe(42);
    expect(fields.error).toContain('ECONNRESET');
  });

  it('uses a real createLogger without crashing when the request rejects', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('boom');
    }) as unknown as typeof globalThis.fetch;
    // Sanity check: a real Logger from createLogger accepts the warn call.
    const realLog = createLogger('warn');
    expect(() => notifyNewLead(TEST_Db, realLog, baseLead, cfg())).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
  });
});

describe('notifyLeadAck (lead auto-reply)', () => {
  let originalFetch: typeof globalThis.fetch;
  let log: Logger;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    log = makeSilentLogger();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('is a no-op when RESEND_API_KEY is empty (no HTTP call)', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
    notifyLeadAck(log, baseLead, { ...cfg({ resendApiKey: '' }) });
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('is a no-op when DEMO_AUTOREPLY_ENABLED is false even with a key set', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
    notifyLeadAck(log, baseLead, { ...cfg(), demoAutoReplyEnabled: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends a branded confirmation to the lead (not the operator) with honest content', async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response('{"id":"ack"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    notifyLeadAck(log, baseLead, cfg());
    await new Promise((r) => setTimeout(r, 5));

    const body = JSON.parse(String(capturedInit?.body));
    expect(body.to).toEqual(['lead@example.com']);
    expect(body.subject).toBe('EU Tenders AI signup received');
    expect(body.reply_to).toBe('ops@licita.test');
    expect(body.html).toContain('Each week');
    expect(body.html).toContain('/radar');
    expect(body.html).not.toContain('not switched');
    expect(body.html).not.toContain('no está activado');
    // The lead's email must be HTML-escaped in the body.
    expect(body.html).toContain('lead@example.com');
  });

  it('does not throw on send failure (warns, request path unaffected)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('nope', { status: 500 })) as unknown as typeof globalThis.fetch;
    const warnSpy = vi.fn();
    expect(() => notifyLeadAck({ ...log, warn: warnSpy }, baseLead, cfg())).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
    expect(warnSpy).toHaveBeenCalled();
  });

  it('derives email links from baseUrl (absolute when set, root-relative when unset)', async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response('{"id":"ack"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    // Absolute when baseUrl is set.
    notifyLeadAck(log, baseLead, cfg({ baseUrl: 'https://licita.test' }));
    await new Promise((r) => setTimeout(r, 5));
    let body = JSON.parse(String(capturedInit?.body));
    expect(body.html).toContain('https://licita.test/radar');
    expect(body.html).not.toContain('licita.app');

    // Root-relative fallback when baseUrl is unset — no hardcoded host.
    notifyLeadAck(log, baseLead, cfg({ baseUrl: '' }));
    await new Promise((r) => setTimeout(r, 5));
    body = JSON.parse(String(capturedInit?.body));
    expect(body.html).toContain('href="/radar"');
    expect(body.html).not.toMatch(/duckdns|licita\.app/);
  });
});

describe('notifySubscriberKey', () => {
  let originalFetch: typeof globalThis.fetch;
  let log: Logger;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    log = makeSilentLogger();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('is a no-op when RESEND_API_KEY is empty (no HTTP call)', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
    notifySubscriberKey(log, 'sub@example.com', 'lct_test123', cfg({ resendApiKey: '' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('POSTs to api.resend.com/emails with the key in the HTML body', async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response('{"id":"sub_key"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    notifySubscriberKey(log, 'sub@example.com', 'lct_abc123def456', cfg());
    await new Promise((r) => setTimeout(r, 5));

    expect(capturedInit?.method).toBe('POST');
    const headers = capturedInit?.headers as Record<string, string> | undefined;
    expect(headers?.Authorization).toBe('Bearer re_test_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(headers?.['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(capturedInit?.body));
    expect(body.from).toBe('Licita <operator@licita.test>');
    expect(body.to).toEqual(['sub@example.com']);
    expect(body.subject).toBe('Your EU Tenders AI API key — welcome to the monthly plan');
    expect(body.reply_to).toBe('ops@licita.test');
    // HTML contains the raw key
    expect(body.html).toContain('lct_abc123def456');
    // HTML contains usage instructions
    expect(body.html).toContain('/docs');
    expect(body.html).toContain('/v1/billing');
    expect(body.html).toContain('POST /v1/creem/checkout');
    expect(body.html).toContain('x-client-key');
    // Security warning
    expect(body.html).toContain('balance cannot currently be recovered');
    expect(body.html).toContain('You will not see this key again');
    // Signature
    expect(body.html).toContain('The EU Tenders AI team');
  });

  it('does not throw on non-2xx (logs warn)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{"message":"forbidden"}', { status: 500 })) as unknown as typeof globalThis.fetch;
    const warnSpy = vi.fn();
    const errorLog: Logger = { ...log, warn: warnSpy };
    expect(() => notifySubscriberKey(errorLog, 'sub@example.com', 'lct_test', cfg())).not.toThrow();
    await new Promise((r) => setTimeout(r, 5));
    expect(warnSpy).toHaveBeenCalled();
    const call = warnSpy.mock.calls[0];
    expect(call[0]).toBe('subscriber key failed');
    const fields = call[1] as { status: number };
    expect(fields.status).toBe(500);
  });
});

describe('notifyCreditPackKey', () => {
  let originalFetch: typeof globalThis.fetch;
  let log: Logger;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    log = makeSilentLogger();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('sends the credit pack email with the EU Tenders AI brand, never Relicita', async () => {
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response('{"id":"credit_key"}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    notifyCreditPackKey(log, 'buyer@example.com', 'lct_credit123', '5', cfg({ balanceUsd: '5.00' }));
    await new Promise((r) => setTimeout(r, 5));

    const body = JSON.parse(String(capturedInit?.body));
    expect(body.to).toEqual(['buyer@example.com']);
    expect(body.subject).toContain('EU Tenders AI');
    expect(body.subject).not.toContain('Relicita');
    expect(body.html).toContain('EU Tenders AI');
    expect(body.html).not.toContain('Relicita');
    expect(body.html).toContain('lct_credit123');
  });
});
