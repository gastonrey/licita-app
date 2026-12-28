// Extensions ("prórrogas") a TED notice allows: how they are read, stored and
// shown on the radar. A length that is not explicit must stay unknown.

import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TedNotice } from '../../src/domain/types.js';
import { extensionMonths, parseExtensionOptions } from '../../src/domain/extension-options.js';
import { dateStr } from '../../src/api/routes/common.js';
import { radarPreviewData } from '../../src/api/routes/radar.js';
import { recomputeSignals } from '../../src/forecast/signals.js';
import { addMonthsIso, persistNotice } from '../../src/ingest/normalize.js';
import { TED_FIELDS } from '../../src/ingest/ted.js';
import { renderCustomerRadarEmail, type RadarMailRow } from '../../src/obs/customer-radar.js';
import { radarScript } from '../../src/web/preview-script.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';

describe('extension length', () => {
  it.each([
    ['Una prórroga de 24 meses', 1, 24],
    ['Dos (2) prórrogas de DOCE (12) meses cada una de ellas', 2, 24],
    ['3 prórrogas anuales', 3, 36],
    ['El contrato podrá prorrogarse por un (1) año más, con un preaviso de 2 meses', 1, 12],
    ['Posible prórroga anual hasta máximo 3 años adicionales', 3, 36],
  ])('reads "%s"', (text, max, months) => {
    expect(extensionMonths(text, max)).toBe(months);
  });

  it.each([
    ['the text disagrees with the published number', '2 prórrogas de 12 meses', 1],
    ['total length, extensions included', 'Prorrogable hasta una duración total de 5 años', 2],
    ['a length that may be each or all', 'Prorrogable por dos años', 2],
    ['a ceiling that may be each or all', 'Duración prórrogas: hasta 12 meses', 2],
    ['different lengths', 'Prórroga de 1 año y otra prórroga de 6 meses', 2],
    ['different rules per lot', 'Solo se prorrogará el lote 2, 24 meses', 1],
    ['a pointer to another document', 'Véase cláusula 6 del PCAP', 1],
    ['another language', 'One extension of 12 months', 1],
  ])('stays unknown for %s', (_why, text, max) => {
    expect(extensionMonths(text, max)).toBeNull();
  });
});

describe('extension fields of a notice', () => {
  it('keeps the number, the length and the original text', () => {
    expect(parseExtensionOptions(['2', '2'], { spa: ['2 prórrogas de 1 año', '2 prórrogas de 1 año'], eng: ['x'] })).toEqual({
      allowed: true, max_extensions: 2, extension_months: 24, text: '2 prórrogas de 1 año',
    });
  });
  it('reads zero as not extendable, unless a text says otherwise', () => {
    expect(parseExtensionOptions(['0'], undefined)).toEqual({ allowed: false, max_extensions: 0, extension_months: null, text: null });
    expect(parseExtensionOptions(['0'], { spa: ['Una prórroga de 24 meses'] })).toBeNull();
  });
  it('is unknown when nothing is published or only some lots can be extended', () => {
    expect(parseExtensionOptions(undefined, undefined)).toBeNull();
    expect(parseExtensionOptions(['x'], undefined)).toBeNull();
    expect(parseExtensionOptions(['0', '1'], undefined)).toBeNull();
  });
  it('does not read a length typed as a number of extensions', () => {
    expect(parseExtensionOptions(['24'], { spa: ['Prórroga de 24 meses'] })).toMatchObject({ allowed: true, max_extensions: null, extension_months: null });
  });
  it('cuts very long texts', () => {
    expect(parseExtensionOptions(['1'], { spa: ['a'.repeat(2000)] })?.text).toHaveLength(500);
  });
});

const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const END = day(250);

function notice(ref: string, over: Partial<TedNotice> = {}): TedNotice {
  return {
    'publication-number': ref, 'notice-type': 'can-standard', 'publication-date': '2026-07-01+02:00',
    'procedure-identifier': `proc-${ref}`,
    'buyer-name': { spa: ['Ministerio de Prueba'] }, 'buyer-country': ['ESP'], 'place-of-performance': ['ES300'],
    'classification-cpv': ['72000000'], 'title-proc': { spa: [`Servicio ${ref}`] },
    'winner-name': { spa: ['ACME SL'] }, 'winner-country': ['ESP'], 'winner-decision-date': ['2026-06-01'],
    'contract-duration-start-date-lot': ['2025-01-01'], 'contract-duration-end-date-lot': [END],
    ...over,
  } as unknown as TedNotice;
}
const OPTION = { 'renewal-maximum-lot': ['1'], 'renewal-description-lot': { spa: ['Una prórroga de 12 meses'] } };

describe('extensions on the radar (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;
  beforeAll(async () => {
    pg = await startEmbeddedTestDb(55482, 'licita-extension-');
    await pg.db.query(`INSERT INTO sources (id, code, name) VALUES (1, 'ted', 'TED'), (2, 'other', 'Other') ON CONFLICT DO NOTHING`);
  }, 120_000);
  afterAll(async () => { if (pg) await pg.stop(); }, 30_000);
  beforeEach(async () => { await pg.db.query('TRUNCATE forecast_signals, contract_events, contracts, awards, tenders CASCADE'); });

  const contract = async (...notices: TedNotice[]) => {
    const { rows } = await pg.db.query(`SELECT id FROM sources WHERE code = 'ted'`);
    for (const n of notices) await persistNotice(pg.db, Number(rows[0].id), n);
    await recomputeSignals(pg.db);
    const data = await radarPreviewData(pg.db, { window_months: 12, min_confidence: 'low' });
    const list = (data.renewals as { rows: Array<{ contract: Record<string, unknown> }> }).rows;
    expect(list).toHaveLength(1);
    return list[0].contract;
  };

  it('asks TED for the fields', () => {
    expect(TED_FIELDS).toEqual(expect.arrayContaining(['procedure-identifier', 'renewal-maximum-lot', 'renewal-description-lot']));
  });

  it('uses the award notice and leaves the contract end as it was', async () => {
    const got = await contract(notice('1-2026', OPTION));
    const { rows } = await pg.db.query('SELECT end_date, end_date = CAST($1 AS date) AS same FROM contracts', [END]);
    const end = dateStr(rows[0].end_date) as string;
    expect(rows[0].same).toBe(true);
    expect(got.end_date).toBe(end);
    expect(got.extension).toEqual({
      allowed: true, max_extensions: 1, extension_months: 12, latest_end_date: addMonthsIso(end, 12),
      text: 'Una prórroga de 12 meses', source_ref: '1-2026', url: 'https://ted.europa.eu/en/notice/-/detail/1-2026',
    });
  });

  it('falls back to the contract notice of the same procedure and cites it', async () => {
    const cn = (ref: string, over: object) => notice(ref, { 'notice-type': 'cn-standard', 'winner-name': undefined, ...over });
    const got = await contract(
      cn('2-2026', { 'procedure-identifier': 'p', 'publication-date': '2025-02-01', ...OPTION }),
      cn('3-2026', { 'procedure-identifier': 'p', 'publication-date': '2025-03-01', 'renewal-maximum-lot': ['2'] }),
      cn('4-2026', { 'procedure-identifier': 'other', 'publication-date': '2025-04-01', 'renewal-maximum-lot': ['3'] }),
      notice('5-2026', { 'procedure-identifier': 'p' }),
    );
    expect(got.extension).toMatchObject({ allowed: true, max_extensions: 2, extension_months: null, latest_end_date: null, source_ref: '3-2026' });
  });

  it('prefers what the award notice says', async () => {
    const got = await contract(
      notice('2-2026', { 'notice-type': 'cn-standard', 'procedure-identifier': 'p', ...OPTION }),
      notice('5-2026', { 'procedure-identifier': 'p', 'renewal-maximum-lot': ['0'] }),
    );
    expect(got.extension).toMatchObject({ allowed: false, latest_end_date: null, source_ref: '5-2026' });
  });

  it('is null when no notice says it', async () => {
    expect((await contract(notice('1-2026'))).extension).toBeNull();
  });

  it('gives no latest end when the shown end is the 48-month framework limit', async () => {
    const start = addMonthsIso(END, -48);
    const got = await contract(notice('1-2026', {
      ...OPTION, 'framework-agreement-lot': ['fa-wo-rc'], 'contract-duration-end-date-lot': undefined, 'contract-duration-start-date-lot': [start],
    }));
    expect(got.extension).toMatchObject({ allowed: true, extension_months: 12, latest_end_date: null });
  });
});

const EXTENSIONS = [
  { allowed: true, max_extensions: 2, extension_months: 24, latest_end_date: '2029-07-10' },
  { allowed: true, max_extensions: 2, extension_months: null, latest_end_date: null },
  { allowed: true, max_extensions: null, extension_months: null, latest_end_date: null },
  { allowed: false, max_extensions: 0, extension_months: null, latest_end_date: null },
  null,
];

describe('weekly email', () => {
  const render = (locale: 'en' | 'es') => EXTENSIONS.map((extension) => renderCustomerRadarEmail({
    rows: [{
      title: 'Support', buyer: 'Buyer', value: null, currency: null, source: 'ted', contractEnd: '2027-07-10', confidence: 'low', extension,
    } as RadarMailRow],
    total: 1, filter: {}, radarUrl: 'https://x.test/radar', unsubscribeUrl: 'https://x.test/baja', locale,
  }).match(/(?:Extensions|Prórrogas): ([^<]*)</)?.[1]);

  it('has one extension line per contract in both languages', () => {
    expect(render('en')).toEqual([
      'possible until 10 July 2029 (calculated)', 'possible (max. 2)', 'possible', 'none', 'Not reported',
    ]);
    expect(render('es')).toEqual([
      'posibles hasta el 10 de julio de 2029 (calculado)', 'posibles (máx. 2)', 'posibles', 'ninguna', 'No consta',
    ]);
  });
});

describe('radar table in the browser', () => {
  it('adds the extension under the contract end', async () => {
    const rows = EXTENSIONS.map((extension) => ({
      signal_type: 'duration_expiry', source: 'ted', contract: { title: 'S', end_date: '2027-07-10', end_date_kind: 'reported', extension },
    }));
    const body = { data: { renewals: { rows, shown: 5, total: 5 }, opportunities: { rows: [], shown: 0, total: 0 } } };
    const dom = new JSDOM(
      `<html lang="en"><body><div id="radar-app"><div id="radar-renewals"></div></div>${radarScript()}</body></html>`,
      {
        url: 'https://x.test/radar', runScripts: 'dangerously',
        beforeParse(window) {
          (window as unknown as { fetch: unknown }).fetch = async () => ({ ok: true, json: async () => body });
        },
      },
    );
    const el = dom.window.document;
    await vi.waitFor(() => expect(el.querySelectorAll('tbody tr')).toHaveLength(5));
    expect([...el.querySelectorAll('tbody tr')].map((tr) => tr.querySelectorAll('td')[4].textContent)).toEqual([
      'Jul 10, 2027Can be extended until Jul 10, 2029', 'Jul 10, 2027Can be extended (max. 2)',
      'Jul 10, 2027Can be extended', 'Jul 10, 2027No extensions', 'Jul 10, 2027',
    ]);
  });
});
