import { describe, expect, it } from 'vitest';
import { parseExtensionOptions } from '../../src/domain/extension-options.js';
import { contractSignals, extractRawStartDate } from '../../src/forecast/signals.js';
import { parseTedNotice } from '../../src/ingest/normalize.js';
import { TED_FIELDS } from '../../src/ingest/ted.js';
import { parsePlacspEntry, parseAtomFeed } from '../../src/ingest/placsp-parse.js';
import { parsePtBase } from '../../src/ingest/national/parse-pt.js';
import { parseDeExport } from '../../src/ingest/national/parse-de.js';
import { parseNlTenderNed } from '../../src/ingest/national/parse-nl.js';
import {
  buildRenewalCountQuery,
  buildRenewalProcedureQuery,
  radarPreviewQuerySchema,
} from '../../src/api/routes/radar.js';

describe('W0 Fix 1 — TED per-lot dates and durations', () => {
  it('assigns each winner its own lot end date, start date, duration, and framework flag', () => {
    const rows = parseTedNotice({
      'publication-number': ['262116-2025'],
      'notice-type': ['can-standard'],
      'publication-date': ['2025-05-01+02:00'],
      'buyer-name': { pol: ['Ministerstwo Cyfryzacji'] },
      'buyer-country': ['POL'],
      'classification-cpv': ['72260000'],
      'winner-name': { pol: ['Winner A', 'Winner B', 'Winner C'] },
      'winner-country': ['POL', 'POL', 'POL'],
      'contract-duration-start-date-lot': ['2025-06-01+02:00', '2025-07-01+02:00', '2025-08-01+02:00'],
      'contract-duration-end-date-lot': ['2026-02-21+01:00', '2026-11-14+01:00', '2026-01-27+01:00'],
      'duration-period-value-lot': ['12', '24', '6'],
      'duration-period-unit-lot': ['MONTH', 'MONTH', 'MONTH'],
      'framework-agreement-lot': ['none', 'fa-wo-rc', 'none'],
    } as never);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      sourceRef: '262116-2025#0',
      startDate: '2025-06-01',
      endDate: '2026-02-21',
      durationMonths: 12,
      framework: false,
    });
    expect(rows[1]).toMatchObject({
      sourceRef: '262116-2025#1',
      startDate: '2025-07-01',
      endDate: '2026-11-14',
      durationMonths: 24,
      framework: true,
    });
    expect(rows[2]).toMatchObject({
      sourceRef: '262116-2025#2',
      startDate: '2025-08-01',
      endDate: '2026-01-27',
      durationMonths: 6,
      framework: false,
    });
  });

  it('maps winners to lots via identifier-lot + result-lot-identifier when order differs', () => {
    const rows = parseTedNotice({
      'publication-number': ['999001-2026'],
      'notice-type': ['can-standard'],
      'publication-date': ['2026-01-10Z'],
      'buyer-name': { eng: ['EU Agency'] },
      'buyer-country': ['DEU'],
      'classification-cpv': ['72000000'],
      'identifier-lot': ['LOT-0001', 'LOT-0002'],
      'result-lot-identifier': ['LOT-0002', 'LOT-0001', 'LOT-0002'],
      'winner-name': { eng: ['W1', 'W2', 'W3'] },
      'winner-country': ['DEU', 'DEU', 'DEU'],
      'contract-duration-end-date-lot': ['2027-03-31Z', '2028-09-30Z'],
    } as never);

    expect(rows).toHaveLength(3);
    expect(rows[0].endDate).toBe('2028-09-30');
    expect(rows[1].endDate).toBe('2027-03-31');
    expect(rows[2].endDate).toBe('2028-09-30');
  });
});

describe('W0 Fix 2 — TED option-description-lot', () => {
  it('requests option-description-lot and lot identifiers within TED field budget', () => {
    expect(TED_FIELDS).toEqual(
      expect.arrayContaining(['option-description-lot', 'identifier-lot', 'result-lot-identifier']),
    );
    expect(TED_FIELDS.length * 250).toBeLessThanOrEqual(10000);
  });

  it('extracts extension options from option-description-lot when renewal-maximum-lot is absent', () => {
    const ext = parseExtensionOptions(undefined, undefined, {
      eng: ['Option for 2 renewals of 12 months each.'],
    });
    expect(ext).toEqual({
      allowed: true,
      max_extensions: 2,
      extension_months: null,
      text: 'Option for 2 renewals of 12 months each.',
    });

    const esExt = parseExtensionOptions(undefined, undefined, {
      spa: ['Dos prórrogas de un año cada una.'],
    });
    expect(esExt).toEqual({
      allowed: true,
      max_extensions: 2,
      extension_months: 24,
      text: 'Dos prórrogas de un año cada una.',
    });
  });

  it('ignores non-extension option descriptions and handles negated clauses', () => {
    expect(
      parseExtensionOptions(undefined, undefined, { eng: ['Option to purchase 50 additional laptops'] }),
    ).toBeNull();
    expect(
      parseExtensionOptions(undefined, undefined, { spa: ['Sin posibilidad de prórroga'] }),
    ).toMatchObject({ allowed: false, max_extensions: 0 });
  });

  it('captures option-description-lot renewal when renewal-maximum-lot is 0 and renewal-description is empty', () => {
    const ext = parseExtensionOptions(['0'], undefined, {
      eng: ['Contract renewal period of 12 months'],
    });
    expect(ext).toEqual({
      allowed: true,
      max_extensions: null,
      extension_months: 12,
      text: 'Contract renewal period of 12 months',
    });
  });
});

describe('W0 Fix 3 — PLACSP ContractExtension and signals.ts rules', () => {
  it('extracts cac:ContractExtension from PLACSP CODICE XML', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"
      xmlns:cac-place-ext="urn:dgpe:names:draft:codice-place-ext:schema:xsd:CommonAggregateComponents-2"
      xmlns:cbc-place-ext="urn:dgpe:names:draft:codice-place-ext:schema:xsd:CommonBasicComponents-2"
      xmlns:cac="urn:dgpe:names:draft:codice:schema:xsd:CommonAggregateComponents-2"
      xmlns:cbc="urn:dgpe:names:draft:codice:schema:xsd:CommonBasicComponents-2">
  <entry>
    <id>https://contrataciondelestado.es/sindicacion/licitacionesPerfilContratante/1</id>
    <updated>2026-06-01T10:00:00Z</updated>
    <link href="https://contrataciondelestado.es/wps/poc?id=1" />
    <cac-place-ext:ContractFolderStatus>
      <cbc:ContractFolderID>EXP-2026-EXT</cbc:ContractFolderID>
      <cbc-place-ext:ContractFolderStatusCode>ADJ</cbc-place-ext:ContractFolderStatusCode>
      <cac-place-ext:LocatedContractingParty>
        <cac:Party>
          <cac:PartyName><cbc:Name>Ayuntamiento Test</cbc:Name></cac:PartyName>
        </cac:Party>
      </cac-place-ext:LocatedContractingParty>
      <cac:ProcurementProject>
        <cbc:Name>Mantenimiento ERP</cbc:Name>
        <cac:RequiredCommodityClassification>
          <cbc:ItemClassificationCode>72267000</cbc:ItemClassificationCode>
        </cac:RequiredCommodityClassification>
        <cac:PlannedPeriod>
          <cbc:StartDate>2026-07-01</cbc:StartDate>
          <cbc:DurationMeasure unitCode="MON">24</cbc:DurationMeasure>
        </cac:PlannedPeriod>
        <cac:ContractExtension>
          <cac:OptionValidityPeriod>
            <cbc:Description>Dos prórrogas de un año cada una.</cbc:Description>
          </cac:OptionValidityPeriod>
        </cac:ContractExtension>
      </cac:ProcurementProject>
    </cac-place-ext:ContractFolderStatus>
  </entry>
</feed>`;
    const entries = parseAtomFeed(xml, 'licitaciones').entries;
    const doc = parsePlacspEntry(entries[0]);
    expect(doc?.extensionOptions).toEqual({
      allowed: true,
      max_extensions: 2,
      extension_months: 24,
      text: 'Dos prórrogas de un año cada una.',
    });
  });

  it('distinguishes framework derived_from_duration, explicit_start_and_duration, and lcsp_48m_cap', () => {
    const base = {
      contract_id: 1,
      buyer_id: 2,
      company_id: 3,
      cpv: '72260000',
      framework: true,
      end_date: '2027-09-01',
      award_date: '2025-09-01',
      explicit_end_date: null,
      start_date: '2025-09-01',
      duration_months: 24,
      source_ref: '100-2025',
      tender_source_ref: '100-2025',
    };

    // Published duration <= 48m without explicit start -> derived_from_duration (NOT lcsp_48m_cap)
    const s1 = contractSignals(base);
    expect(s1[0].basis.rule).toBe('derived_from_duration');
    expect(s1[0].confidence).toBe('low');

    // Published duration <= 48m WITH explicit start -> explicit_start_and_duration, medium
    const s2 = contractSignals({ ...base, explicit_start_date: '2025-09-01' });
    expect(s2[0].basis.rule).toBe('explicit_start_and_duration');
    expect(s2[0].confidence).toBe('medium');

    // Capped duration (> 48m) -> lcsp_48m_cap, low
    const s3 = contractSignals({ ...base, duration_months: 60, explicit_start_date: '2025-09-01' });
    expect(s3[0].basis.rule).toBe('lcsp_48m_cap');
    expect(s3[0].confidence).toBe('low');

    // Explicit end date + explicit extension terms -> high
    const s4 = contractSignals({
      ...base,
      framework: false,
      explicit_end_date: '2027-09-01',
      extension_options: { allowed: true, max_extensions: 2, extension_months: 24, text: '2x12m' },
    });
    expect(s4[0].basis.rule).toBe('explicit_end_date');
    expect(s4[0].confidence).toBe('high');

    expect(extractRawStartDate(['2026-04-01Z'])).toBe('2026-04-01');
    expect(extractRawStartDate({ '#text': '2026-05-15' })).toBe('2026-05-15');
  });
});

describe('W0 Fix 4 — National feed duration and date parsing', () => {
  it('parses PT prazoExecucao days into durationMonths', () => {
    const doc = parsePtBase({
      idcontrato: '999',
      adjudicante: [{ descEntContrato: 'Municipio Lisboa' }],
      CPV: [{ cpvID: '72260000-5' }],
      prazoExecucao: '365',
      dataCelebracaoContrato: '2026-10-01',
      adjudicatarios: [{ descEntContrato: 'Acme PT' }],
    });
    expect(doc?.durationMonths).toBeCloseTo(12, 0);
  });

  it('parses DE durationPeriod + durationPeriodUnit into durationMonths', () => {
    const docs = parseDeExport({
      'notice.csv': [{ noticeIdentifier: 'n1', procedureLegalBasis: 'de-uvgo', formType: 'result', noticeType: 'can-standard', publicationDate: '2026-10-01' }],
      'classification.csv': [{ noticeIdentifier: 'n1', mainClassificationCode: '72260000' }],
      'organisation.csv': [
        { noticeIdentifier: 'n1', organisationRole: 'buyer', organisationName: 'Stadt Berlin', organisationCountryCode: 'DEU' },
        { noticeIdentifier: 'n1', organisationRole: 'winner', organisationName: 'IT GmbH', organisationCountryCode: 'DEU' },
      ],
      'duration.csv': [{ noticeIdentifier: 'n1', durationStartDate: '2026-10-01', durationPeriod: '24', durationPeriodUnit: 'MONTH' }],
      'contract.csv': [{ noticeIdentifier: 'n1', contractConclusionDate: '2026-10-01' }],
    });
    expect(docs[0]?.durationMonths).toBe(24);
    expect(docs[0]?.startDate).toBe('2026-10-01');
  });

  it('parses NL aanvangOpdrachtDatum and voltooiingOpdrachtDatum', () => {
    const doc = parseNlTenderNed({
      publicatieId: 454068,
      nationaalOfEuropeesCode: { code: 'NL' },
      opdrachtgeverNaam: 'Gemeente Utrecht',
      cpvCodes: [{ code: '72263000' }],
      aanvangOpdrachtDatum: '2027-01-04',
      voltooiingOpdrachtDatum: '2032-12-31',
    });
    expect(doc?.startDate).toBe('2027-01-04');
    expect(doc?.endDate).toBe('2032-12-31');
  });
});

describe('W0 Fix 5 — Radar min_confidence filter', () => {
  it('validates min_confidence and adds SQL filter for medium/high', () => {
    const qDefault = radarPreviewQuerySchema.parse({});
    expect(qDefault.min_confidence).toBe('medium');
    expect(buildRenewalCountQuery(qDefault).text).toContain('CASE fs.confidence');
    const qLow = radarPreviewQuerySchema.parse({ min_confidence: 'low' });
    expect(buildRenewalCountQuery(qLow).text).not.toContain('CASE fs.confidence');

    const qMed = radarPreviewQuerySchema.parse({ min_confidence: 'medium' });
    const sqlMed = buildRenewalProcedureQuery(qMed);
    expect(sqlMed.text).toContain('CASE fs.confidence');
    expect(sqlMed.values).toContain(2);

    const qHigh = radarPreviewQuerySchema.parse({ min_confidence: 'high' });
    const sqlHigh = buildRenewalCountQuery(qHigh);
    expect(sqlHigh.text).toContain('CASE fs.confidence');
    expect(sqlHigh.values).toContain(3);
  });
});
