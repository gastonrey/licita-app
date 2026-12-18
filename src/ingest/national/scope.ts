import { contractAmount } from '../../domain/amounts.js';

export function cpvDigits(code: unknown): string | null {
  if (code === null || code === undefined) return null;
  const digits = String(code).replace(/\D/g, '');
  return digits.length >= 2 ? digits : null;
}

export function cpvInProductScope(codes: unknown[]): boolean {
  return codes.some((code) => {
    const digits = cpvDigits(code);
    return digits !== null && (digits.startsWith('48') || digits.startsWith('72'));
  });
}

export function normalizeCpv(code: unknown): string | null {
  const digits = cpvDigits(code);
  if (!digits) return null;
  const base = digits.slice(0, 8);
  const check = String(code).match(/-(\d)\b/);
  return check ? `${base}-${check[1]}` : base;
}

export function uniqueCpvs(codes: unknown[]): string[] {
  const out: string[] = [];
  for (const code of codes) {
    const normalized = normalizeCpv(code);
    if (normalized && !out.includes(normalized)) out.push(normalized);
  }
  return out;
}

/** EU directive CELEX ids start with 320. Those notices overlap TED. */
export function isEuDirectiveBasis(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith('320');
}

export function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function isoDate(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const dmy = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

export function amount(value: unknown): number | null {
  if (typeof value === 'string') {
    const cleaned = value.replace(/\s/g, '').replace(',', '.');
    return contractAmount(cleaned);
  }
  return contractAmount(value);
}

export function countryIso2(value: unknown, fallback: string): string {
  const raw = text(value)?.toUpperCase() ?? '';
  if (raw.length === 2) return raw;
  const map: Record<string, string> = {
    DEU: 'DE',
    FRA: 'FR',
    NLD: 'NL',
    POL: 'PL',
    LVA: 'LV',
    GRC: 'GR',
    PRT: 'PT',
  };
  return map[raw] ?? fallback;
}
