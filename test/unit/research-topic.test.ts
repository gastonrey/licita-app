// POST /v1/research used to feed the whole topic string into every leg: the
// tender leg required ALL words to appear in one notice, the name legs ran a
// LIKE on the full sentence, and the renewal leg did a substring match on it.
// A plausible topic such as "AI application development Germany" therefore
// returned zero findings for $0.50.
//
// The topic is now interpreted before querying: geography becomes a region
// filter, domain words expand to their cross-language equivalents, and the
// remaining words drive name matching. A brief with no findings is refunded.

import { afterEach, describe, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import type { Db } from '../../src/db/client.js';
import { interpretResearchTopic, mentionsTerm } from '../../src/domain/research-topic.js';
import { researchData, renewalRelevant, ZERO_RESULT_REFUND_ENDPOINTS } from '../../src/api/routes/research.js';
import { buildServer } from '../../src/api/server.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { TEST_SCHEMA_SQL } from './testdb.js';

const SECRET = 'research-topic-secret';
const DAY = 86_400_000;
const daysAgo = (n: number): string => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

// --- topic interpretation ----------------------------------------------------------

describe('interpretResearchTopic', () => {
  it('turns a country name into a NUTS region and drops it from the search text', () => {
    const t = interpretResearchTopic('AI application development Germany');
    expect(t.region).toBe('DE');
    expect(t.phrases[0]).toBe('AI application development');
    expect(t.keywords).not.toContain('germany');
  });

  it('expands an AI topic to its cross-language equivalents, most specific first', () => {
    const t = interpretResearchTopic('AI application development Germany');
    expect(t.phrases).toContain('artificial intelligence');
    expect(t.phrases).toContain('inteligencia artificial');
    expect(t.phrases).toContain('KI');
    expect(t.phrases[0]).toBe('AI application development');
  });

  it('expands a cybersecurity topic and understands Spanish geography and stopwords', () => {
    const t = interpretResearchTopic('ciberseguridad para hospitales en España');
    expect(t.region).toBe('ES');
    expect(t.phrases[0]).toBe('ciberseguridad hospitales');
    expect(t.phrases).toContain('cybersecurity');
    expect(t.keywords).toEqual(expect.arrayContaining(['ciberseguridad', 'hospitales']));
  });

  it('is accent- and case-insensitive when detecting geography and synonyms', () => {
    const t = interpretResearchTopic('Inteligencia Artificial Alemania');
    expect(t.region).toBe('DE');
    expect(t.phrases[0]).toBe('Inteligencia Artificial');
  });

  it('leaves a plain topic alone: no region, no invented synonyms', () => {
    const t = interpretResearchTopic('software');
    expect(t).toMatchObject({ original: 'software', phrases: ['software'], keywords: ['software'], region: null });
    const h = interpretResearchTopic('health sector IT services');
    expect(h.region).toBeNull();
    expect(h.phrases).toEqual(['health sector IT services']);
  });

  it('still searches when the topic is only geography or stopwords', () => {
    const onlyCountry = interpretResearchTopic('Germany');
    expect(onlyCountry.region).toBe('DE');
    expect(onlyCountry.phrases).toEqual([]);
    expect(onlyCountry.keywords).toEqual([]);
    expect(interpretResearchTopic('  ')).toMatchObject({ phrases: [], keywords: [], region: null });
  });
});

// --- relevance ----------------------------------------------------------------------

describe('renewalRelevant with interpreted topics', () => {
  const row = {
    incumbent: { name: 'ACME S.A.' },
    buyer: { name: 'Ministerio de Salud' },
    contract: { title: 'Entwicklung einer KI-gestützten Anwendung' },
  };
  it('accepts a list of terms and matches any of them', () => {
    expect(renewalRelevant(row, ['artificial intelligence', 'KI', 'application'])).toBe(true);
    expect(renewalRelevant(row, ['cybersecurity', 'hospital'])).toBe(false);
  });
  it('matches words, not letters inside other words', () => {
    const other = { incumbent: { name: 'Polski Dom' }, buyer: { name: 'Maintenance Oy' }, contract: { title: 'Server' } };
    expect(renewalRelevant(other, ['AI', 'KI'])).toBe(false);
    expect(renewalRelevant({ ...other, contract: { title: 'Ciberseguridad' } }, ['ciberseg'])).toBe(true);
  });
  it('folds letters that have no combining accent, like the full-text index does', () => {
    expect(mentionsTerm('Usługi informatyczne', 'uslugi')).toBe(true);
    expect(mentionsTerm('Straßenbau Software', 'Strassenbau')).toBe(true);
    expect(mentionsTerm('Miljøstyrelsen', 'miljo')).toBe(true);
  });
  it('keeps the single-string form working', () => {
    expect(renewalRelevant(row, 'acme')).toBe(true);
    expect(renewalRelevant(row, '')).toBe(false);
  });
});

// --- orchestration over a recording fake db -----------------------------------------

const TENDER_ROW = (id: number, title: string) => ({
  row_id: id,
  source_ref: `${id}-2026`,
  tender_id: id,
  tender_source_ref: `${id}-2026`,
  title,
  row_date: daysAgo(2),
  buyer_id: 1,
  buyer_name: 'Freistaat Bayern',
  company_id: null,
  company_name: null,
  value: null,
  currency: null,
  cpv: '72260000',
  notice_type: 'cn-standard',
  deadline: new Date(Date.now() + 20 * DAY).toISOString(),
  tender_status: 'open',
  total_count: 1,
});

interface Recorded {
  text: string;
  values: unknown[];
}

function makeRecordingDb(rowsForFts: (values: unknown[]) => unknown[]): { db: Db; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const db = {
    query: async (text: string, values: unknown[] = []) => {
      calls.push({ text: text.replace(/\s+/g, ' '), values });
      if (text.includes('plainto_tsquery')) return { rows: rowsForFts(values) };
      if (text.includes('FROM tenders t JOIN sources s')) return { rows: [{ id: 1, source_code: 'ted', url: null }] };
      return { rows: [] };
    },
  } as unknown as Db;
  return { db, calls };
}

describe('researchData topic interpretation', () => {
  it('falls back from the literal topic to a cross-language equivalent and applies the region', async () => {
    // The literal phrase matches nothing (AND of every word); the synonym does.
    const { db, calls } = makeRecordingDb((values) =>
      values[0] === 'artificial intelligence' ? [TENDER_ROW(1, 'KI-Bürgerchatbots')] : [],
    );
    const data = await researchData(db, 'AI application development Germany', 5);

    const fts = calls.filter((c) => c.text.includes('plainto_tsquery'));
    expect(fts.length).toBeGreaterThan(1);
    expect(fts[0].values[0]).toBe('AI application development');
    expect(fts.map((c) => c.values[0])).toContain('artificial intelligence');
    // Every tender query is scoped to the detected country.
    for (const c of fts) expect(c.values).toContain('DE%');

    expect(data.findings.map((f) => f.type)).toContain('tender');
    expect(data.interpreted).toMatchObject({ region: 'DE' });
    expect(data.interpreted?.phrases_tried[0]).toBe('AI application development');
  });

  it('does not run synonym queries once the literal topic already fills the brief', async () => {
    const { db, calls } = makeRecordingDb(() => [TENDER_ROW(1, 'Softwareentwicklung')]);
    await researchData(db, 'software', 1);
    expect(calls.filter((c) => c.text.includes('plainto_tsquery'))).toHaveLength(1);
  });

  it('scopes the renewal leg to the detected region', async () => {
    const { db, calls } = makeRecordingDb(() => []);
    await researchData(db, 'AI application development Germany', 5);
    const renewals = calls.filter((c) => c.text.includes('FROM forecast_signals fs'));
    expect(renewals).not.toHaveLength(0);
    for (const c of renewals) expect(c.values).toContain('DE%');
  });

  it('matches companies and buyers on the topic words, not on the whole sentence', async () => {
    const { db, calls } = makeRecordingDb(() => []);
    await researchData(db, 'AI application development Germany', 5);
    const nameQueries = calls.filter((c) => c.text.includes('name_norm LIKE') || c.text.includes('b.name_norm LIKE'));
    const matched = nameQueries.flatMap((c) => c.values).filter((v): v is string => typeof v === 'string');
    expect(matched).toContain('ai');
    // Generic words match unrelated names ("Regional Development Agency").
    expect(matched).not.toContain('application');
    expect(matched).not.toContain('development');
    expect(matched).not.toContain('AI application development Germany');
    expect(matched).not.toContain('germany');
  });
});

// --- refund when the brief is empty ---------------------------------------------------

const PAYMENT_TABLES = /payments|credit_accounts|api_clients|request_logs/i;

/** Real ledger tables; every data query comes back empty (a topic with no evidence). */
async function makeEmptyDb(): Promise<Db> {
  const mem = newDb({ noAstCoverageCheck: true });
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  await pool.query(TEST_SCHEMA_SQL);
  return {
    query: async (text: string, values: unknown[] = []) =>
      PAYMENT_TABLES.test(text) ? pool.query(text, values) : { rows: [] },
    connect: async () => pool.connect(),
    end: async () => pool.end(),
  } as unknown as Db;
}

afterEach(() => resetPayments());

describe('empty research brief refund', () => {
  it('names research as the only endpoint that refunds an empty answer', () => {
    expect([...ZERO_RESULT_REFUND_ENDPOINTS]).toEqual(['POST /v1/research']);
  });

  it('REST: refunds the credit debit, reports it in meta and keeps the audit rows', async () => {
    const db = await makeEmptyDb();
    await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_research', 100)`);
    const app = await buildServer(makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' }), db);
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/research',
        headers: { 'x-client-key': 'acct_research' },
        payload: { query: 'quantum knitting Lithuania' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.findings).toEqual([]);
      expect(body.data.interpreted.region).toBe('LT');
      expect(body.meta).toMatchObject({ price_usd: '0.50', paid: false, refunded: true, refund_reason: 'no_findings' });
    } finally {
      await app.close();
    }
    const balance = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_research'`);
    expect(balance.rows).toEqual([{ balance_cents: 100 }]);
    const rows = await db.query(`SELECT status FROM payments ORDER BY id`);
    expect(rows.rows.map((r) => r.status)).toEqual(['success', 'refunded']);
  });

  it('REST: a brief with findings is charged and not refunded', async () => {
    const mem = newDb({ noAstCoverageCheck: true });
    const { Pool } = mem.adapters.createPg();
    const pool = new Pool();
    await pool.query(TEST_SCHEMA_SQL);
    const db = {
      query: async (text: string, values: unknown[] = []) => {
        const t = text.replace(/\s+/g, ' ');
        if (PAYMENT_TABLES.test(t)) return pool.query(text, values);
        if (t.includes('FROM buyers b JOIN sources s')) {
          return {
            rows: [
              {
                id: 1,
                name: 'Ministerio de Prueba',
                country: 'ESP',
                source_ref: 'b-1',
                source_code: 'ted',
                awards_total: 2,
                last_award_date: daysAgo(3),
              },
            ],
          };
        }
        return { rows: [] };
      },
      connect: async () => pool.connect(),
      end: async () => pool.end(),
    } as unknown as Db;
    await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_charged', 100)`);
    const app = await buildServer(makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' }), db);
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/research',
        headers: { 'x-client-key': 'acct_charged' },
        payload: { query: 'prueba' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.findings).toHaveLength(1);
      expect(res.json().meta).toMatchObject({ paid: true, refunded: false });
    } finally {
      await app.close();
    }
    const balance = await db.query(`SELECT balance_cents FROM credit_accounts WHERE client_key = 'acct_charged'`);
    expect(balance.rows).toEqual([{ balance_cents: 50 }]);
  });
});
