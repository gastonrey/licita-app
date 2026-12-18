import type { NationalAward, NationalNotice } from './types.js';
import { cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

export function parsePlBzp(record: Record<string, unknown>): NationalNotice | null {
  if (record.isTenderAmountBelowEU !== true) return null;
  const noticeNumber = text(record.noticeNumber) ?? text(record.bzpNumber);
  const buyerName = text(record.organizationName);
  if (!noticeNumber || !buyerName) return null;

  const cpvs = uniqueCpvs(String(record.cpvCode ?? '').split(/[;,]/));
  if (!cpvInProductScope(cpvs)) return null;

  const contractors = Array.isArray(record.contractors) ? record.contractors : [];
  const awards: NationalAward[] = contractors.flatMap((row, index) => {
    if (!row || typeof row !== 'object') return [];
    const item = row as Record<string, unknown>;
    const winnerName = text(item.contractorName) ?? text(item.name);
    if (!winnerName) return [];
    return [
      {
        sourceRef: `pl:${noticeNumber}#${index + 1}`,
        winnerName,
        winnerNif: text(item.contractorNationalId) ?? text(item.nationalId),
        winnerCountry: text(item.contractorCountry) ?? 'PL',
        value: null,
        currency: null,
        awardDate: isoDate(record.publicationDate),
        lot: null,
      },
    ];
  });

  return {
    source: 'pl',
    sourceRef: `pl:${noticeNumber}`,
    noticeType: text(record.noticeType),
    publicationDate: isoDate(record.publicationDate),
    deadline: isoDate(record.submittingOffersDate),
    title: text(record.orderObject),
    description: text(record.orderObject),
    buyerName,
    buyerCountry: text(record.organizationCountry) ?? 'PL',
    buyerNif: text(record.organizationNationalId),
    cpvs,
    nuts: text(record.organizationProvince),
    url: null,
    estimatedValue: null,
    currency: null,
    procedureType: text(record.tenderType),
    durationMonths: null,
    startDate: null,
    endDate: null,
    awards,
    raw: { ...record, htmlBody: undefined },
  };
}
