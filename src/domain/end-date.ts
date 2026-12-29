// Best-evidence contract end date for buyer-facing surfaces.
// PDF-verified and notice-reported dates live on forecast_signals.basis.end_date;
// contracts.end_date can still hold a duration-derived estimate.

export type EndDateKind = 'verified' | 'reported' | 'estimated';

export const HEADLINE_END_SQL = `COALESCE(CAST(fs.basis->>'end_date' AS date), ct.end_date)`;

export function endDateKindFromRule(rule: unknown): EndDateKind {
  const value = typeof rule === 'string' ? rule : '';
  if (value.startsWith('pdf_')) return 'verified';
  if (value === 'explicit_end_date') return 'reported';
  return 'estimated';
}

function isoDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

export function headlineEndDate(
  storedEnd: string | null,
  basis: unknown,
): { end_date: string | null; end_date_kind: EndDateKind } {
  const record = basis && typeof basis === 'object' && !Array.isArray(basis) ? (basis as Record<string, unknown>) : null;
  const kind = endDateKindFromRule(record?.rule);
  const basisEnd = isoDay(record?.end_date);
  if ((kind === 'verified' || kind === 'reported') && basisEnd) {
    return { end_date: basisEnd, end_date_kind: kind };
  }
  return { end_date: storedEnd, end_date_kind: kind };
}
