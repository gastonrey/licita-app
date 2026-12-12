// request_logs writer contract: a row must carry the charge facts the operator
// ledger needs — price_usd (what the gate charged, $0.00 for free endpoints)
// and payment_provider (which rail satisfied the gate).
//
// Regression: without these columns the dashboard could not tell a free
// GET /v1/radar/preview call from a charged one, so every free call showed the
// same "paid" badge and the operator went looking for the money in Creem.

import { describe, expect, it } from 'vitest';
import { logRequest, type RequestLogEntry } from '../../src/obs/requestlog.js';
import { createLogger } from '../../src/obs/log.js';
import type { Db } from '../../src/db/client.js';

interface Captured {
  text: string;
  values: unknown[];
}

function captureDb(): { db: Db; calls: Captured[] } {
  const calls: Captured[] = [];
  const db = {
    query: async (text: string, values: unknown[] = []) => {
      calls.push({ text, values });
      return { rows: [] };
    },
  } as unknown as Db;
  return { db, calls };
}

function baseEntry(overrides: Partial<RequestLogEntry> = {}): RequestLogEntry {
  return {
    client_key: 'ip_abc',
    endpoint: 'GET /v1/search',
    method: 'GET',
    status: 200,
    latency_ms: 12,
    paid: true,
    source: 'rest',
    ...overrides,
  };
}

/** Column list of the INSERT, in statement order. */
function insertColumns(text: string): string[] {
  const match = text.match(/INSERT INTO request_logs \(([^)]+)\)/i);
  if (!match) throw new Error('request_logs INSERT not found: ' + text);
  return match[1].split(',').map((c) => c.trim());
}

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('request_logs writer charge columns', () => {
  it('persists price_usd and payment_provider for a charged request', async () => {
    const { db, calls } = captureDb();
    logRequest(
      db,
      createLogger('error'),
      baseEntry({ endpoint: 'GET /v1/renewals', price_usd: '0.25', payment_provider: 'creem' }),
    );
    await tick();

    const columns = insertColumns(calls[0].text);
    expect(columns).toContain('price_usd');
    expect(columns).toContain('payment_provider');
    expect(columns).toHaveLength(calls[0].values.length);
    expect(calls[0].values[columns.indexOf('price_usd')]).toBe('0.25');
    expect(calls[0].values[columns.indexOf('payment_provider')]).toBe('creem');
  });

  it('records a free call as price 0.00 with no provider', async () => {
    const { db, calls } = captureDb();
    logRequest(
      db,
      createLogger('error'),
      baseEntry({ endpoint: 'GET /v1/radar/preview', price_usd: '0.00' }),
    );
    await tick();

    const columns = insertColumns(calls[0].text);
    expect(calls[0].values[columns.indexOf('price_usd')]).toBe('0.00');
    expect(calls[0].values[columns.indexOf('payment_provider')]).toBeNull();
  });

  it('writes NULL for both when the caller has no charge facts (legacy callers)', async () => {
    const { db, calls } = captureDb();
    logRequest(db, createLogger('error'), baseEntry());
    await tick();

    const columns = insertColumns(calls[0].text);
    expect(calls[0].values[columns.indexOf('price_usd')]).toBeNull();
    expect(calls[0].values[columns.indexOf('payment_provider')]).toBeNull();
  });
});
