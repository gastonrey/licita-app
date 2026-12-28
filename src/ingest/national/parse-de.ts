import { monthsFromDuration } from '../normalize.js';
import type { NationalAward, NationalNotice } from './types.js';
import {
  amount,
  countryIso2,
  cpvInProductScope,
  isEuDirectiveBasis,
  isoDate,
  text,
  uniqueCpvs,
} from './scope.js';

type Row = Record<string, string>;
type ExportTables = Record<string, Row[]>;

function rows(tables: ExportTables, name: string): Row[] {
  const direct = tables[name];
  if (Array.isArray(direct)) return direct;
  return [];
}

function cpvsOf(tables: ExportTables, noticeId: string): string[] {
  const codes: unknown[] = [];
  for (const row of rows(tables, 'classification.csv')) {
    if (row.noticeIdentifier !== noticeId) continue;
    if (row.mainClassificationCode) codes.push(row.mainClassificationCode);
    if (row.additionalClassificationCodes) {
      codes.push(...row.additionalClassificationCodes.split(/[,\s]+/).filter(Boolean));
    }
  }
  return uniqueCpvs(codes);
}

/**
 * Parse one oeffentlichevergabe.de CSV export (tables keyed by file name).
 * National notices are those whose procedureLegalBasis is not an EU directive.
 * Empty legal basis is kept: the 90-day sample showed those rows are legacy
 * national notices, not TED publications.
 */
export function parseDeExport(tables: ExportTables): NationalNotice[] {
  const out: NationalNotice[] = [];
  for (const notice of rows(tables, 'notice.csv')) {
    const noticeId = text(notice.noticeIdentifier);
    if (!noticeId) continue;
    if (isEuDirectiveBasis(notice.procedureLegalBasis)) continue;
    const cpvs = cpvsOf(tables, noticeId);
    if (!cpvInProductScope(cpvs)) continue;

    const orgs = rows(tables, 'organisation.csv').filter((r) => r.noticeIdentifier === noticeId);
    const buyer = orgs.find((r) => r.organisationRole === 'buyer');
    const buyerName = text(buyer?.organisationName);
    if (!buyerName) continue;

    const purpose =
      rows(tables, 'purpose.csv').find((r) => r.noticeIdentifier === noticeId && !r.lotIdentifier) ??
      rows(tables, 'purpose.csv').find((r) => r.noticeIdentifier === noticeId);
    const place = rows(tables, 'placeOfPerformance.csv').find((r) => r.noticeIdentifier === noticeId);
    const result = rows(tables, 'noticeResult.csv').find((r) => r.noticeIdentifier === noticeId);
    const contract = rows(tables, 'contract.csv').find((r) => r.noticeIdentifier === noticeId);
    const duration = rows(tables, 'duration.csv').find((r) => r.noticeIdentifier === noticeId);
    const procedure = rows(tables, 'procedure.csv').find((r) => r.noticeIdentifier === noticeId);
    const tender = rows(tables, 'tender.csv').find((r) => r.noticeIdentifier === noticeId);

    const winners = orgs.filter((r) => r.organisationRole === 'tenderer' || r.organisationRole === 'winner');
    const value = amount(tender?.tenderValue ?? result?.noticeValue);
    const currency = text(tender?.tenderValueCurrency ?? result?.noticeValueCurrency);
    const awardDate = isoDate(contract?.contractConclusionDate) ?? isoDate(contract?.winnerDecisionDate);
    const awards: NationalAward[] =
      notice.formType === 'result' || winners.length > 0
        ? (winners.length > 0 ? winners : [{ organisationName: '', organisationIdentifier: '', organisationCountryCode: '' }]).map(
            (winner, index) => ({
              sourceRef: `de:${noticeId}#${index + 1}`,
              winnerName: text(winner.organisationName),
              winnerNif: text(winner.organisationIdentifier),
              winnerCountry: winner.organisationCountryCode
                ? countryIso2(winner.organisationCountryCode, 'DE')
                : null,
              value: winners.length <= 1 ? value : null,
              currency: winners.length <= 1 ? currency : null,
              awardDate,
              lot: null,
            }),
          )
        : [];

    // A result notice with no named winner still stays a tender row; do not invent a winner.
    const keptAwards = awards.filter((a) => a.winnerName);

    out.push({
      source: 'de',
      sourceRef: `de:${noticeId}`,
      noticeType: text(notice.noticeType),
      publicationDate: isoDate(notice.publicationDate),
      deadline: null,
      title: text(purpose?.title),
      description: text(purpose?.description),
      buyerName,
      buyerCountry: countryIso2(buyer?.organisationCountryCode, 'DE'),
      buyerNif: text(buyer?.organisationIdentifier),
      cpvs,
      nuts: text(place?.placePerformanceCountrySubdivision),
      url: null,
      estimatedValue: amount(purpose?.estimatedValue),
      currency: text(purpose?.estimatedValueCurrency) ?? currency,
      procedureType: text(procedure?.procedureType),
      durationMonths: monthsFromDuration(duration?.durationPeriod, duration?.durationPeriodUnit),
      startDate: isoDate(duration?.durationStartDate),
      endDate: isoDate(duration?.durationEndDate),
      awards: keptAwards,
      raw: { notice, buyer, purpose, result, contract },
    });
  }
  return out;
}
