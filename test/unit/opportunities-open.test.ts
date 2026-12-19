// Company opportunities must only surface tenders a supplier can still bid on.
//
// Before: any notice published in the last 90 days that shared buyer or CPV
// with the company's award history counted as an "opportunity", including
// award notices that were already decided. Now: only open tenders (submission
// deadline in the future) are candidates, and every row states its status.

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Db } from '../../src/db/client.js';
import { OPPORTUNITIES_SQL, SCORE_EXPLANATION } from '../../src/api/routes/companies.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';

const DAY = 86_400_000;

async function seed(db: Db): Promise<void> {
  await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
  await db.query(`INSERT INTO cpvs (code) VALUES ('72000000') ON CONFLICT DO NOTHING`);
  await db.query(
    `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
     VALUES (1, 1, 'b-1', 'Stadt Muster', 'stadt muster', 'DEU', 'DE300')`,
  );
  await db.query(
    `INSERT INTO companies (id, source_id, source_ref, name, name_norm, country)
     VALUES (1, 1, 'acme|DEU', 'ACME GmbH', 'acme gmbh', 'DEU')`,
  );
  const insertTender = (id: number, noticeType: string, deadline: string | null): string =>
    `INSERT INTO tenders (id, source_id, source_ref, notice_type, publication_date, buyer_id, title, cpv_main, deadline)
     VALUES (${id}, 1, '${id}-2026', '${noticeType}', CURRENT_DATE - 1, 1, 'Softwareentwicklung ${id}', '72000000', ${deadline})`;
  await db.query(insertTender(1, 'can-standard', 'NULL'));
  await db.query(
    `INSERT INTO awards (id, tender_id, source_ref, award_date, winner_company_id, value)
     VALUES (1, 1, '1-2026', CURRENT_DATE - 30, 1, 100000)`,
  );
  // Open tender with the same buyer → a real opportunity.
  await db.query(insertTender(2, 'cn-standard', `now() + interval '10 days'`));
  // Award notice published yesterday, same buyer → already decided, NOT an opportunity.
  await db.query(insertTender(3, 'can-standard', 'NULL'));
  // Same buyer, but the submission deadline has passed.
  await db.query(insertTender(4, 'cn-standard', `now() - interval '1 day'`));
}

async function callOpportunities(db: Db): Promise<Record<string, unknown>> {
  const config = makeTestConfig({ payHmacSecret: 'opportunities-secret', operatorKey: 'op' });
  await db.query(`INSERT INTO credit_accounts (client_key, balance_cents) VALUES ('acct_opp', 100)`);
  const provider = new DevPaymentProvider({ secret: 'opportunities-secret', db });
  const server = buildMcpServer(provider, db, config, { clientIp: '203.0.113.20' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'opportunities-test', version: '0.0.1' });
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  try {
    const result = (await client.callTool({
      name: 'get_company_opportunities',
      arguments: { id: 1, client_key: 'acct_opp' },
    })) as { content: Array<{ type: string; text: string }>; isError?: boolean };
    expect(result.isError).toBeFalsy();
    return JSON.parse(result.content[0].text) as Record<string, unknown>;
  } finally {
    await client.close();
  }
}

afterEach(() => resetPayments());

describe('company opportunities are open tenders only (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55471, 'licita-opps-');
    await seed(pg.db);
  }, 120_000);

  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  it('excludes award notices and expired deadlines from the candidate set', async () => {
    const res = await pg.db.query(OPPORTUNITIES_SQL, [1, 20, 0]);
    expect(res.rows.map((r) => Number(r.id))).toEqual([2]);
    expect(Number(res.rows[0].total_count)).toBe(1);
  });

  it('returns an empty set when nothing matching is still open', async () => {
    await pg.db.query(`UPDATE tenders SET deadline = now() - interval '1 hour' WHERE id = 2`);
    const res = await pg.db.query(OPPORTUNITIES_SQL, [1, 20, 0]);
    expect(res.rows).toEqual([]);
    await pg.db.query(`UPDATE tenders SET deadline = now() + interval '10 days' WHERE id = 2`);
  });

  it('does not resurface a tender once its deadline passes', async () => {
    const before = await pg.db.query(OPPORTUNITIES_SQL, [1, 20, 0]);
    expect(before.rows.length).toBeGreaterThanOrEqual(1);
    await pg.db.query(`UPDATE tenders SET deadline = $1 WHERE id = 2`, [new Date(Date.now() - DAY)]);
    const after = await pg.db.query(OPPORTUNITIES_SQL, [1, 20, 0]);
    expect(after.rows).toEqual([]);
    await pg.db.query(`UPDATE tenders SET deadline = now() + interval '10 days' WHERE id = 2`);
  });

  it('MCP rows carry status "open" and the explanation names the open-only rule', async () => {
    const body = await callOpportunities(pg.db);
    const data = body.data as Record<string, unknown>;
    expect(data.total).toBe(1);
    const rows = data.opportunities as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 2, status: 'open' });
    expect(new Date(rows[0].deadline as string).getTime()).toBeGreaterThan(Date.now());
    expect(String(data.score_explanation)).toBe(SCORE_EXPLANATION);
    expect(SCORE_EXPLANATION).toMatch(/OPEN tenders/i);
  });
});
