import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDeExport } from '../../src/ingest/national/parse-de.js';
import { ensureNationalSource, persistNationalNotice } from '../../src/ingest/national/persist.js';
import { makeTestDb } from './testdb.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'national');

describe('persistNationalNotice', () => {
  it('stores a German award with provenance fields and a null-safe amount', async () => {
    const db = await makeTestDb();
    const sourceId = await ensureNationalSource(db, 'de');
    const notices = parseDeExport(JSON.parse(readFileSync(join(dir, 'de-export.json'), 'utf8')));
    const counts = await persistNationalNotice(db, sourceId, notices[0]);
    expect(counts.tenders).toBe(1);
    expect(counts.awards).toBe(1);

    const tender = await db.query(
      `SELECT t.source_ref, t.title, t.url, t.estimated_value, s.code
       FROM tenders t JOIN sources s ON s.id = t.source_id`,
    );
    expect(tender.rows[0].code).toBe('de');
    expect(tender.rows[0].source_ref).toBe('de:63e74c26-ad69-4bbe-b6a1-e97855198ff1');
    expect(tender.rows[0].title).toBe('Software Niederspannungsleitsystem');

    const award = await db.query(`SELECT value, currency FROM awards`);
    expect(Number(award.rows[0].value)).toBe(45600);
    expect(award.rows[0].currency).toBe('EUR');

    const again = await persistNationalNotice(db, sourceId, notices[0]);
    expect(again.tenders).toBe(1);
    const n = await db.query(`SELECT count(*)::int AS n FROM tenders`);
    expect(n.rows[0].n).toBe(1);
    await db.end();
  });
});
