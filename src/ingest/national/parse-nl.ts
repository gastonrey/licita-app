import type { NationalNotice } from './types.js';
import { cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

function codeOf(value: unknown): string | null {
  if (typeof value === 'string') return text(value);
  if (value && typeof value === 'object' && 'code' in value) {
    return text((value as { code?: unknown }).code);
  }
  return null;
}

export function parseNlTenderNed(record: Record<string, unknown>): NationalNotice | null {
  const scope = codeOf(record.nationaalOfEuropeesCode);
  if (scope && scope !== 'NL') return null;
  const id = record.publicatieId;
  const buyerName = text(record.opdrachtgeverNaam);
  if (id === null || id === undefined || !buyerName) return null;

  const cpvRows = Array.isArray(record.cpvCodes) ? record.cpvCodes : [];
  const cpvs = uniqueCpvs(
    cpvRows.map((row) => (row && typeof row === 'object' ? (row as { code?: unknown }).code : row)),
  );
  if (!cpvInProductScope(cpvs)) return null;

  const nutsRows = Array.isArray(record.nutsCodes) ? record.nutsCodes : [];
  const nuts = nutsRows
    .map((row) => (row && typeof row === 'object' ? text((row as { code?: unknown }).code) : text(row)))
    .find((code) => code && code.length > 2) ?? null;

  return {
    source: 'nl',
    sourceRef: `nl:${id}`,
    noticeType: text(record.typePublicatie),
    publicationDate: isoDate(record.publicatieDatum),
    deadline: isoDate(record.sluitingsDatum),
    title: text(record.aanbestedingNaam),
    description: text(record.opdrachtBeschrijving),
    buyerName,
    buyerCountry: 'NL',
    buyerNif: null,
    cpvs,
    nuts,
    url: text(record.urlDigitaalSysteem),
    estimatedValue: null,
    currency: null,
    procedureType: codeOf(record.procedureCode),
    durationMonths: null,
    startDate: isoDate(record.aanvangOpdrachtDatum),
    endDate: isoDate(record.voltooiingOpdrachtDatum),
    awards: [],
    raw: record,
  };
}
