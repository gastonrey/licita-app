// High confidence claims "explicit extension terms". The payload must expose
// the extension evidence that justified that label, with no contradiction.

import { describe, expect, it } from 'vitest';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { contractSignals } from '../../src/forecast/signals.js';
import { makeTestDb } from './testdb.js';

function isoInDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

describe('high confidence extension evidence', () => {
  it('does not award high confidence when TED only stored allowed=false with empty text', () => {
    const [signal] = contractSignals({
      contract_id: 1,
      buyer_id: 1,
      company_id: 1,
      cpv: '48985000',
      framework: false,
      end_date: '2027-06-29',
      award_date: '2024-07-04',
      explicit_end_date: '2027-06-29',
      start_date: '2023-08-01',
      duration_months: null,
      extension_options: { allowed: false, max_extensions: 0, extension_months: null, text: null },
      source_ref: '644393-2024',
      tender_source_ref: '644393-2024',
    });
    expect(signal.confidence).toBe('medium');
    expect(String(signal.basis.confidence_rule)).not.toMatch(/explicit extension terms/);
  });

  it('keeps high confidence when the notice states positive extension terms, and exposes them', async () => {
    const db = await makeTestDb();
    const end = isoInDays(220);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Universiteit Leiden', 'universiteit leiden', 'NLD', 'NL33')`,
    );
    await db.query(
      `INSERT INTO companies (id, source_id, source_ref, name, name_norm)
       VALUES (1, 1, 'c1', 'Bloomreach BV', 'bloomreach bv')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts, extension_options)
       VALUES (1, 1, '296275-2024', 'Bloomreach', '48220000', $1, 1, 'NL33', $2::jsonb)`,
      [
        isoInDays(-10),
        JSON.stringify({
          allowed: true,
          max_extensions: 3,
          extension_months: 36,
          text: 'Drie maal 12 maanden.',
        }),
      ],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES (1, 1, 'a1', $1, $2)`,
      [isoInDays(-400), end],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, company_id, cpv, title, value, currency, end_date)
       VALUES (1, 1, 1, 1, '48220000', 'Bloomreach Experience Subscription', 366417, 'EUR', $1)`,
      [end],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, incumbent_company_id, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (1, 1, '48220000', 1, 1, 'duration_expiry', $1, $2, 'high', $3::jsonb)`,
      [
        isoInDays(130),
        isoInDays(310),
        JSON.stringify({
          rule: 'explicit_end_date',
          confidence_rule: 'high: the award notice carried an explicit end date and explicit extension terms',
          end_date: end,
        }),
      ],
    );

    const data = await radarPreviewData(db, { window_months: 12, min_confidence: 'high' });
    const row = (data.renewals as {
      rows: Array<{
        confidence: string;
        basis: { confidence_rule: string };
        contract: { extension: { allowed: boolean; max_extensions: number | null; text: string | null } | null };
      }>;
    }).rows[0];
    expect(row.confidence).toBe('high');
    expect(row.basis.confidence_rule).toMatch(/extension/i);
    expect(row.contract.extension).not.toBeNull();
    expect(row.contract.extension?.allowed).toBe(true);
    expect(row.contract.extension?.text).toBe('Drie maal 12 maanden.');
    expect(row.contract.extension?.max_extensions).toBe(3);
    await db.end();
  });

  it('never labels a high row whose extension payload says allowed=false with empty text as explicit extension terms', async () => {
    const db = await makeTestDb();
    const end = isoInDays(220);
    await db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED')`);
    await db.query(
      `INSERT INTO buyers (id, source_id, source_ref, name, name_norm, country, nuts)
       VALUES (1, 1, 'b1', 'Ayuntamiento de Terrassa', 'ayuntamiento de terrassa', 'ESP', 'ES51')`,
    );
    await db.query(
      `INSERT INTO tenders (id, source_id, source_ref, title, cpv_main, publication_date, buyer_id, nuts, extension_options)
       VALUES (1, 1, '644393-2024', 'Uniface', '48985000', $1, 1, 'ES51', $2::jsonb)`,
      [isoInDays(-10), JSON.stringify({ allowed: false, max_extensions: 0, extension_months: null, text: null })],
    );
    await db.query(
      `INSERT INTO awards (id, tender_id, source_ref, award_date, end_date) VALUES (1, 1, 'a1', $1, $2)`,
      [isoInDays(-400), end],
    );
    await db.query(
      `INSERT INTO contracts (id, award_id, buyer_id, cpv, title, value, currency, end_date)
       VALUES (1, 1, 1, '48985000', 'Uniface licences', 900000, 'EUR', $1)`,
      [end],
    );
    await db.query(
      `INSERT INTO forecast_signals (id, buyer_id, cpv, contract_id, signal_type, window_start, window_end, confidence, basis)
       VALUES (1, 1, '48985000', 1, 'duration_expiry', $1, $2, 'high', $3::jsonb)`,
      [
        isoInDays(130),
        isoInDays(310),
        JSON.stringify({
          rule: 'explicit_end_date',
          confidence_rule: 'high: the award notice carried an explicit end date and explicit extension terms',
          end_date: end,
        }),
      ],
    );

    const data = await radarPreviewData(db, { window_months: 12, min_confidence: 'low' });
    const row = (data.renewals as {
      rows: Array<{
        confidence: string;
        basis: { confidence_rule?: string };
        contract: { extension: { allowed: boolean | null; text: string | null } | null };
      }>;
    }).rows[0];
    const claimsExtensionTerms = /explicit extension terms/i.test(String(row.basis.confidence_rule ?? ''));
    const emptyNegative =
      row.contract.extension?.allowed === false &&
      (row.contract.extension?.text == null || row.contract.extension.text === '');
    expect(claimsExtensionTerms && emptyNegative).toBe(false);
    await db.end();
  });
});
