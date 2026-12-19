import type { NationalAward, NationalNotice } from './types.js';
import { amount, countryIso2, cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

const BELOW_THRESHOLD = new Set(['pil-under', 'law-9', 'spsil-under']);

export function parseLvIub(record: Record<string, unknown>): NationalNotice | null {
  const basis = text(record.procedureLegalBasis);
  if (!basis || !BELOW_THRESHOLD.has(basis)) return null;
  const identifier = text(record.identifier);
  const org = (record.organizationData ?? {}) as Record<string, unknown>;
  const buyerName = text(org.name);
  if (!identifier || !buyerName) return null;

  const extra = Array.isArray(record.additionalCpvType) ? record.additionalCpvType : [];
  const cpvs = uniqueCpvs([record.cpvType, ...extra]);
  if (!cpvInProductScope(cpvs)) return null;

  const draft = (record.draftContract ?? {}) as Record<string, unknown>;
  const winners = Array.isArray(draft.winners) ? draft.winners : [];
  const awards: NationalAward[] = winners.flatMap((row, index) => {
    if (!row || typeof row !== 'object') return [];
    const winner = row as Record<string, unknown>;
    const parties = Array.isArray(winner.businessParty) ? winner.businessParty : [];
    const party = (parties[0] ?? {}) as Record<string, unknown>;
    const winnerName = text(party.name);
    if (!winnerName) return [];
    return [
      {
        sourceRef: `lv:${identifier}#${index + 1}`,
        winnerName,
        winnerNif: text(party.companyId),
        winnerCountry: countryIso2(party.countryCode, 'LV'),
        value: amount(winner.tenderValue),
        currency: amount(winner.tenderValue) !== null ? 'EUR' : null,
        awardDate: isoDate(draft.contractConclusionDate),
        lot: winner.lotId !== undefined && winner.lotId !== null ? String(winner.lotId) : null,
      },
    ];
  });

  return {
    source: 'lv',
    sourceRef: `lv:${identifier}`,
    noticeType: text(record.noticeType),
    publicationDate: null,
    deadline: null,
    title: text(record.name) ?? text(draft.contractTitle),
    description: text(record.name),
    buyerName,
    buyerCountry: countryIso2(org.countryCode, 'LV'),
    buyerNif: text(org.identifier),
    cpvs,
    nuts: text(org.nutsCode),
    url: null,
    estimatedValue: null,
    currency: awards[0]?.currency ?? null,
    procedureType: basis,
    durationMonths: null,
    startDate: isoDate(draft.durationStartDate),
    endDate: isoDate(draft.durationEndDate),
    awards,
    raw: record,
  };
}
