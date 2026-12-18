// Contract and tender amounts: zero, negative and non-numeric values are
// missing data, not a price. Provenance stays on the row; the amount is null.

export function contractAmount(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function amountKind(framework: boolean | null | undefined): 'ceiling' | 'amount' | null {
  if (framework === true) return 'ceiling';
  if (framework === false) return 'amount';
  return null;
}
