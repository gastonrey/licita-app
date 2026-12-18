import type { NationalNotice } from './types.js';
import { amount, cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

const BELOW = new Set(['5', '7']);

function keyOf(value: unknown): string | null {
  if (value && typeof value === 'object' && 'key' in value) {
    return text(String((value as { key?: unknown }).key ?? ''));
  }
  return text(value);
}

function labelOf(value: unknown): string | null {
  if (value && typeof value === 'object' && 'value' in value) {
    return text((value as { value?: unknown }).value);
  }
  return text(value);
}

export function parseGrKhmdhs(record: Record<string, unknown>): NationalNotice | null {
  const legal = keyOf(record.legalContext);
  if (!legal || !BELOW.has(legal)) return null;
  const ref = text(record.referenceNumber);
  const buyerName = labelOf(record.organization);
  if (!ref || !buyerName) return null;

  const details = Array.isArray(record.objectDetails) ? record.objectDetails : [];
  const cpvRaw: unknown[] = [];
  for (const row of details) {
    if (!row || typeof row !== 'object') continue;
    const cpvs = (row as { cpvs?: unknown }).cpvs;
    if (!Array.isArray(cpvs)) continue;
    for (const cpv of cpvs) {
      if (cpv && typeof cpv === 'object' && 'key' in cpv) cpvRaw.push((cpv as { key?: unknown }).key);
      else cpvRaw.push(cpv);
    }
  }
  const cpvs = uniqueCpvs(cpvRaw);
  if (!cpvInProductScope(cpvs)) return null;

  const currency =
    details
      .map((row) =>
        row && typeof row === 'object' ? keyOf((row as { currency?: unknown }).currency) : null,
      )
      .find((code) => code) ?? null;

  return {
    source: 'gr',
    sourceRef: `gr:${ref}`,
    noticeType: labelOf(record.noticeType),
    publicationDate: isoDate(record.submissionDate) ?? isoDate(record.signedDate) ?? isoDate(record.publishedDate),
    deadline: isoDate(record.finalSubmissionDate),
    title: text(record.title),
    description: text(record.title),
    buyerName,
    buyerCountry: 'GR',
    buyerNif: text(record.organizationVatNumber),
    cpvs,
    nuts: keyOf(record.nutsCode),
    url: text(record.documentLink),
    estimatedValue: amount(record.totalCostWithoutVAT),
    currency: amount(record.totalCostWithoutVAT) !== null ? currency ?? 'EUR' : currency,
    procedureType: labelOf(record.typeOfProcedure),
    durationMonths:
      typeof record.contractDuration === 'number' && Number.isFinite(record.contractDuration)
        ? record.contractDuration
        : null,
    startDate: null,
    endDate: null,
    awards: [],
    raw: record,
  };
}
