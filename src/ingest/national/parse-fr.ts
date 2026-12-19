import type { NationalNotice } from './types.js';
import { amount, cpvInProductScope, isoDate, text, uniqueCpvs } from './scope.js';

function walkCpvs(value: unknown, out: unknown[]): void {
  if (value === null || value === undefined) return;
  if (typeof value === 'string' || typeof value === 'number') {
    const raw = String(value);
    if (/^(48|72)\d{6}/.test(raw.replace(/\D/g, '').slice(0, 8)) || /^(48|72)\d{6}/.test(raw)) {
      out.push(raw);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkCpvs(item, out);
    return;
  }
  if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (/cpv|classPrincipale|ItemClassificationCode/i.test(key)) walkCpvs(child, out);
      else if (typeof child === 'object') walkCpvs(child, out);
    }
  }
}

function donneesOf(record: Record<string, unknown>): unknown {
  const raw = record.donnees;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw ?? null;
}

/** BOAMP national familles only. JOUE rows are the TED publication. */
export function parseFrBoamp(record: Record<string, unknown>): NationalNotice | null {
  if (text(record.famille) === 'JOUE') return null;
  const idweb = text(record.idweb);
  const buyerName = text(record.nomacheteur);
  if (!idweb || !buyerName) return null;

  const found: unknown[] = [];
  walkCpvs(donneesOf(record), found);
  const cpvs = uniqueCpvs(found);
  if (!cpvInProductScope(cpvs)) return null;

  const winner = text(record.titulaire);
  return {
    source: 'fr',
    sourceRef: `fr:${idweb}`,
    noticeType: text(record.nature_libelle) ?? text(record.nature),
    publicationDate: isoDate(record.dateparution),
    deadline: isoDate(record.datelimitereponse),
    title: text(record.objet),
    description: text(record.objet),
    buyerName,
    buyerCountry: 'FR',
    buyerNif: null,
    cpvs,
    nuts: null,
    url: text(record.url_avis),
    estimatedValue: amount(record.montant),
    currency: text(record.montant) ? 'EUR' : null,
    procedureType: text(record.procedure_libelle) ?? text(record.type_procedure),
    durationMonths: null,
    startDate: null,
    endDate: null,
    awards: winner
      ? [
          {
            sourceRef: `fr:${idweb}#1`,
            winnerName: winner,
            winnerNif: null,
            winnerCountry: 'FR',
            value: null,
            currency: null,
            awardDate: isoDate(record.dateparution),
            lot: null,
          },
        ]
      : [],
    raw: record,
  };
}
