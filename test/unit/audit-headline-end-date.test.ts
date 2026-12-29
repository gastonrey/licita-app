// Headline contract.end_date must be the best-evidence date. PDF-verified
// PLACSP rows currently expose the duration-derived contracts.end_date while
// basis.end_date holds the clause date.

import { describe, expect, it } from 'vitest';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { mapRenewalRow } from '../../src/api/routes/renewals.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe('headline end date uses best evidence', () => {
  it('shows the PDF-verified basis.end_date, not the estimated contracts.end_date', async () => {
    const db = await makeTestDb();
    const estimated = isoInDays(200);
    const verified = isoInDays(247);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'placsp', 'PLACSP')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Junta de Castilla y León', 'junta de castilla y leon', 'ESP', 'ES41')`,
    );
    await db.query(
      `INSERT INTO companies (id, source_id, source_ref, name, name_norm)
       VALUES (1, 1, 'c1', 'WALINWA S.L.', 'walinwa s.l.')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, estimated_value, currency, nuts, deadline)
       VALUES (1, 1, 'placsp:A2026/005516', 'Licencias', '48931000', $1, 1, 66000, 'EUR', 'ES41', $2)`,
      [isoInDays(-10), `${isoInDays(20)}T12:00:00Z`],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES (1, 1, 'a1', $1, NULL)`,
      [isoInDays(-40)],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, start_date, end_date, duration_months)
       VALUES (1, 1, 1, 1, '48931000', 'Licencias de ortografía', 66000, 'EUR', $1, $2, 12)`,
      [isoInDays(-40), estimated],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (1, 1, '48931000', 1, 1, 'duration_expiry', $1, $2, 'medium', $3::jsonb)`,
      [
        isoInDays(157),
        isoInDays(337),
        JSON.stringify({
          rule: 'pdf_explicit_end_date',
          confidence_rule: 'medium: official tender PDF states an explicit contract end date',
          end_date: verified,
        }),
      ],
    );

    const data = await radarPreviewData(db, { window_months: 12, min_confidence: 'medium' });
    const rows = (data.renewals as { rows: Array<{ contract: { end_date: string; end_date_kind: string }; basis: { end_date: string } }> }).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].contract.end_date).toBe(verified);
    expect(rows[0].contract.end_date).toBe(rows[0].basis.end_date);
    expect(rows[0].contract.end_date).not.toBe(estimated);
    expect(rows[0].contract.end_date_kind).toBe('verified');
    await db.end();
  });

  it('maps GET /v1/renewals contract.end_date from the same best-evidence date', () => {
    const mapped = mapRenewalRow({
      id: 1,
      signal_type: 'duration_expiry',
      cpv: '72000000',
      window_start: '2027-06-01',
      window_end: '2027-12-01',
      confidence: 'medium',
      basis: { rule: 'pdf_explicit_end_date', end_date: '2027-08-31' },
      contract_id: 9,
      contract_title: 'Licencias',
      contract_value: 66000,
      contract_currency: 'EUR',
      contract_start: '2026-07-15',
      contract_end: '2027-07-15',
      contract_framework: false,
    });
    expect((mapped.contract as { end_date: string; end_date_kind?: string }).end_date).toBe('2027-08-31');
    expect((mapped.contract as { end_date_kind?: string }).end_date_kind).toBe('verified');
  });

  it('keeps estimated labeling when the date was derived from duration', async () => {
    const db = await makeTestDb();
    const estimated = isoInDays(210);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Buyer', 'buyer', 'ESP', 'ES30')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts)
       VALUES (1, 1, '111-2026', 'Support', '72000000', $1, 1, 'ES30')`,
      [isoInDays(-10)],
    );
    await db.query(`INSERT INTO awards (id, tender_id, source_ref, award_date) VALUES (1, 1, 'a1', $1)`, [isoInDays(-40)]);
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date, duration_months)
       VALUES (1, 1, 1, '72000000', 'Support', 40000, 'EUR', $1, 12)`,
      [estimated],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (1, 1, '72000000', 1, 'duration_expiry', $1, $2, 'low', $3::jsonb)`,
      [isoInDays(120), isoInDays(300), JSON.stringify({ rule: 'derived_from_duration', end_date: estimated })],
    );
    const data = await radarPreviewData(db, { window_months: 12, min_confidence: 'low' });
    const row = (data.renewals as { rows: Array<{ contract: { end_date: string; end_date_kind: string } }> }).rows[0];
    expect(row.contract.end_date).toBe(estimated);
    expect(row.contract.end_date_kind).toBe('estimated');
    await db.end();
  });
});
