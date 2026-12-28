import type { NationalAward, NationalNotice } from './types.js';
import { monthsFromDuration } from '../normalize.js';
import { amount, countryIso2, cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

function parties(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object') : [];
}

export function parsePtBase(record: Record<string, unknown>): NationalNotice | null {
  const id = text(record.idcontrato) ?? (record.idcontrato !== undefined ? String(record.idcontrato) : null);
  const buyers = parties(record.adjudicante);
  const buyerName = text(buyers[0]?.descEntContrato);
  if (!id || !buyerName) return null;

  const cpvRows = Array.isArray(record.CPV) ? record.CPV : [];
  const cpvs = uniqueCpvs(
    cpvRows.map((row) => (row && typeof row === 'object' ? (row as { cpvID?: unknown }).cpvID : row)),
  );
  if (!cpvInProductScope(cpvs)) return null;

  const value = amount(record.precoContratual);
  const awardDate = isoDate(record.dataCelebracaoContrato) ?? isoDate(record.dataDecisaoAdjudicacao);
  const winners = parties(record.adjudicatarios);
  const awards: NationalAward[] = winners.flatMap((winner, index) => {
    const winnerName = text(winner.descEntContrato);
    if (!winnerName) return [];
    return [
      {
        sourceRef: `pt:${id}#${index + 1}`,
        winnerName,
        winnerNif: text(winner.nifEntContrato),
        winnerCountry: countryIso2(winner.codPaisEntContrato, 'PT'),
        value: winners.length <= 1 ? value : null,
        currency: winners.length <= 1 && value !== null ? 'EUR' : null,
        awardDate,
        lot: null,
      },
    ];
  });

  const nutsRaw = Array.isArray(record.NUTs) ? text(record.NUTs[0]) : text(record.NUTs);
  const nuts = nutsRaw?.split(' - ')[0] ?? text(buyers[0]?.NUTsCod);

  return {
    source: 'pt',
    sourceRef: `pt:${id}`,
    noticeType: text(record.tipoprocedimento),
    publicationDate: isoDate(record.dataPublicacao) ?? awardDate,
    deadline: null,
    title: text(record.objectoContrato),
    description: text(record.descContrato) ?? text(record.objectoContrato),
    buyerName,
    buyerCountry: countryIso2(buyers[0]?.codPaisEntContrato, 'PT'),
    buyerNif: text(buyers[0]?.nifEntContrato),
    cpvs,
    nuts,
    url: text(record.linkPecasProc),
    estimatedValue: amount(record.precoBaseProcedimento) ?? amount(record.precoEstimadoProc),
    currency: 'EUR',
    procedureType: text(record.tipoprocedimento),
    durationMonths: monthsFromDuration(record.prazoExecucao, 'DAY'),
    startDate: awardDate,
    endDate: isoDate(record.dataFechoContrato),
    awards,
    raw: record,
  };
}
