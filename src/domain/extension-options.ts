// Extension options ("prórrogas") as TED publishes them.
//
// renewal-maximum-lot is the maximum number of times a contract can be
// extended; renewal-description-lot is free text. TED has no field for the
// length of an extension, so it is read from the text only when the text is
// unambiguous and agrees with the published number. Anything else stays null:
// the reader still gets the original text.

export type ClauseDocumentType = 'pcap' | 'ppt' | 'formalizacion' | 'additional' | 'general';

/** Auditable provenance for a clause extracted from an official tender PDF. */
export interface ClauseProvenance {
  document_url: string;
  document_type: ClauseDocumentType;
  document_name?: string | null;
  page: number | null;
  /** Literal normalized excerpt from the official document (<= 240 chars). */
  clause_quote: string;
}

/** Contract timing extracted directly from an official PCAP / formalization PDF. */
export interface PdfTimingEvidence {
  start_date: string | null;
  end_date: string | null;
  duration_months: number | null;
  starts_from_formalization?: boolean;
  provenance: ClauseProvenance;
}

export interface ExtensionOptions {
  /** False when extensions are explicitly disallowed, true when allowed, null when only PDF timing was extracted. */
  allowed: boolean | null;
  /** Maximum number of extensions, when it is one plausible number. */
  max_extensions: number | null;
  /** Longest total extension in months, when the text states it clearly. */
  extension_months: number | null;
  /** The notice's own words. */
  text: string | null;
  /** Auditable provenance when extracted from an official PDF document. */
  provenance?: ClauseProvenance | null;
  /** Contract duration / start / end evidence extracted from an official PDF document. */
  pdf_timing?: PdfTimingEvidence | null;
}

/** Lower case, no accents, digits instead of words: "DOS (2) años" → "2 anos". */
function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .toLowerCase()
    .replace(NUMBER_WORD, (word) => String(NUMBER_WORDS[word]))
    .replace(/(\d+)\s*\(\s*\1\s*\)/g, '$1')
    .replace(/[^a-z0-9.,;]+/g, ' ')
    .trim();
}

const EXTENSION_TERM =
  /^(?:prorrog\w*|renew\w*|exten\w*|verlanger\w*|prolong\w*|proroga\w*|rinnov\w*|verleng\w*|przedluz\w*|reconduction\w*|opsjon\w*|optie\w*|ampliaci\w*)$/;
const NEGATOR =
  /^(?:no|ni|sin|not|without|none|never|nor|nicht|ohne|non|pas|nie|brak|geen|nao|sem|niet|zonder|nee|nein|cannot|cant|ausgeschlossen|excluded|excluido|excluida)$/;
const NEGATION_WINDOW = 6;

function isNegatorToken(token: string): boolean {
  return NEGATOR.test(token) || /^kein/.test(token) || /^nessun/.test(token) || /^ningun/.test(token) || /^aucun/.test(token);
}

function isFalsePositiveNegator(tokens: string[], index: number): boolean {
  const prev = tokens[index - 1] ?? '';
  const next = tokens[index + 1] ?? '';
  if (tokens[index] === 'sin' && next === 'perjuicio') return true;
  if (tokens[index] === 'no' && next === 'obstante') return true;
  if (tokens[index] === 'without' && next === 'prejudice') return true;
  if (tokens[index] === 'not' && next === 'only') return true;
  // "wenn/falls/sofern nicht ..." = unless: an auto-renewal grant conditioned
  // on the buyer NOT giving notice of non-renewal, not a denial of renewal.
  // e.g. "Der Vertrag verlängert sich um ein Jahr, wenn nicht der Auftraggeber
  // die Nichtverlängerung anzeigt."
  if (tokens[index] === 'nicht' && (prev === 'wenn' || prev === 'falls' || prev === 'sofern')) return true;
  // Hyphenated "Nicht-Verlängerung" tokenizes as nicht + verlangerung; it names
  // the buyer's non-renewal notice, not a negation of the extension clause.
  if (tokens[index] === 'nicht' && EXTENSION_TERM.test(next)) return true;
  if (prev === 'si' && tokens[index] === 'no') return false;
  return false;
}

/** True when the notice text denies extensions rather than granting them. */
export function isNegatedExtensionText(text: string | null | undefined): boolean {
  if (typeof text !== 'string' || !text.trim()) return false;
  const keyed = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (
    /(?:prorrog\w*|renew\w*|exten\w*|verlanger\w*|prolong\w*|proroga\w*|rinnov\w*|verleng\w*|przedluz\w*|reconduction\w*|ampliaci\w*|variants?)\s*[:\-]\s*(?:no|nein|non|nie|nao|nee|false)\b/.test(
      keyed,
    )
  ) {
    return true;
  }
  const body = plain(text);
  const tokens = body.split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i += 1) {
    if (!EXTENSION_TERM.test(tokens[i])) continue;
    const start = Math.max(0, i - NEGATION_WINDOW);
    const end = Math.min(tokens.length, i + NEGATION_WINDOW + 1);
    for (let j = start; j < end; j += 1) {
      if (j === i || !isNegatorToken(tokens[j]) || isFalsePositiveNegator(tokens, j)) continue;
      return true;
    }
  }
  return false;
}

/** True when the stored extension payload is positive evidence for high confidence. */
export function hasExplicitExtensionTerms(ext: ExtensionOptions | null | undefined): boolean {
  if (!ext || typeof ext !== 'object') return false;
  const text = typeof ext.text === 'string' ? ext.text.trim() : '';
  if (isNegatedExtensionText(text)) return false;
  if (ext.allowed !== true) return false;
  return (
    text.length > 0 ||
    (typeof ext.extension_months === 'number' && ext.extension_months > 0) ||
    (typeof ext.max_extensions === 'number' && ext.max_extensions > 0)
  );
}

/** Read-path confidence: expiry high needs positive extension terms; recurrence high is cadence. */
export function displayedSignalConfidence(
  signalType: unknown,
  stored: string | null,
  options: ExtensionOptions | null | undefined,
  basis: unknown,
): { confidence: string | null; basis: unknown } {
  if (String(signalType) === 'recurrence') return { confidence: stored, basis: basis ?? null };
  if (stored !== 'high' || hasExplicitExtensionTerms(options)) {
    return { confidence: stored, basis: basis ?? null };
  }
  const next =
    basis && typeof basis === 'object' && !Array.isArray(basis) ? { ...(basis as Record<string, unknown>) } : null;
  if (next && typeof next.confidence_rule === 'string') {
    next.confidence_rule = next.confidence_rule.replace(/^high:/, 'medium:').replace(/ and explicit extension terms/, '');
  }
  return { confidence: 'medium', basis: next ?? basis ?? null };
}

/** Above this the number is a length typed in the wrong field (12, 24, 36...). */
const MAX_PLAUSIBLE_EXTENSIONS = 10;
const MAX_EXTENSION_MONTHS = 120;
const TEXT_LIMIT = 500;

const NUMBER_WORDS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, dieciocho: 18, veinticuatro: 24, 'treinta y seis': 36, 'cuarenta y ocho': 48,
};
const NUMBER_WORD = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');

/** Words that make a length mean something other than "one extension". */
const AMBIGUOUS =
  /\b(total|totales|totalidad|conjunto|conjuntamente|inclui\w*|sum\w+|lotes?|vigencia|duracion (?:maxima|inicial|del contrato)|plazo (?:maximo|inicial|del contrato|de ejecucion)|sin que|excede\w*|superar?|respectivamente|primera|segunda|inicial\w*|hasta (?:el|la|alcanzar)|\d+ ?[,.]\d+|dias?|semanas?)\b/;

/** Longest total extension in months, or null when the text is not explicit. */
export function extensionMonths(text: string, maxExtensions: number): number | null {
  // Notice periods come after the extension itself and carry their own lengths.
  const body = plain(text).split(/\b(?:siempre que|preaviso|antelacion|previo aviso)\b/)[0];
  if (!/prorrog/.test(body) || AMBIGUOUS.test(body)) return null;

  const counts = [...body.matchAll(/(\d+) (?:posibles? |eventuales? |unicas? )?prorrogas?/g)].map((m) => Number(m[1]));
  if (counts.some((n) => n !== maxExtensions)) return null;

  const lengths = [...body.matchAll(/(\d+) (mes|ano|anualidad)(?:es|s)?\b/g)].map((m) => Number(m[1]) * (m[2] === 'mes' ? 1 : 12));
  const yearly = /\b(anual|anuales|anualmente|anualidad|anualidades)\b/.test(body.replace(/\d+ anualidad(?:es)?/g, ''));
  const distinct = [...new Set(lengths)];
  if (distinct.length > 1) return null;
  const [length] = distinct;

  let months: number | null = null;
  if (length === undefined) months = yearly ? 12 * maxExtensions : null;
  else if (maxExtensions === 1) months = yearly && length !== 12 ? null : length;
  // Yearly extensions with a stated length: it is either one year or the sum.
  else if (yearly) months = length === 12 || length === 12 * maxExtensions ? 12 * maxExtensions : null;
  // Several extensions of a stated length each.
  else if (/\bcada\b/.test(body) || /prorrogas de (?:hasta )?\d+ (?:mes|ano)/.test(body)) months = length * maxExtensions;

  return months !== null && months > 0 && months <= MAX_EXTENSION_MONTHS ? months : null;
}

/** One entry per lot in a single language: Spanish, then English, then any. */
function lotTexts(value: unknown): string[] {
  const list = (v: unknown): string[] =>
    (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean);
  if (value === null || value === undefined) return [];
  if (typeof value !== 'object' || Array.isArray(value)) return [...new Set(list(value))];
  const map = value as Record<string, unknown>;
  const key = ['spa', 'eng', ...Object.keys(map)].find((lang) => list(map[lang]).length > 0);
  return key ? [...new Set(list(map[key]))] : [];
}

const EXTENSION_KEYWORD =
  /\b(prorrog\w*|renew\w*|exten\w*|prolong\w*|verlanger\w*|forlang\w*|opsjon\w*|optie\w*|verleng\w*|przedluz\w*|proroga\w*|reconduction\w*)\b/;

function truncateText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return trimmed.length > TEXT_LIMIT ? `${trimmed.slice(0, TEXT_LIMIT - 1).trimEnd()}…` : trimmed;
}

export function hasExtensionKeyword(text: string): boolean {
  const body = plain(text);
  return EXTENSION_KEYWORD.test(body) && !isNegatedExtensionText(text);
}

function inferMaxExtensionsFromText(text: string): number | null {
  const body = plain(text).split(/\b(?:siempre que|preaviso|antelacion|previo aviso)\b/)[0];
  const matches = [
    ...body.matchAll(/(\d+) (?:posibles? |eventuales? |unicas? |sucesiv[ao]s? )?(?:prorrogas?|renovaciones?|renewals?|extensions?)/g),
    ...body.matchAll(/en (\d+) ocasiones/g),
  ].map((m) => Number(m[1]));
  const distinct = [...new Set(matches)].filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_PLAUSIBLE_EXTENSIONS);
  return distinct.length === 1 ? distinct[0] : null;
}

function inferMonthsFromFreeText(text: string, max: number | null): number | null {
  if (max !== null) {
    const es = extensionMonths(text, max);
    if (es !== null) return es;
  }
  const body = plain(text).split(/\b(?:siempre que|preaviso|antelacion|previo aviso)\b/)[0];
  if (AMBIGUOUS.test(body)) return null;
  const singleEs = [...body.matchAll(/prorrogar(?:se)? (?:por |hasta )?(?:un periodo maximo de )?(\d+) (mes|ano)(?:es|s)?\b/g)];
  if (singleEs.length === 1) {
    const m = Number(singleEs[0][1]) * (singleEs[0][2] === 'mes' ? 1 : 12);
    return m > 0 && m <= MAX_EXTENSION_MONTHS ? m : null;
  }
  const singleEn = [...body.matchAll(/(?:renewal|extension) (?:length |period )?(?:is |of |up to )?(\d+) (month|year)s?\b/g)];
  if (singleEn.length === 1) {
    const m = Number(singleEn[0][1]) * (singleEn[0][2] === 'month' ? 1 : 12);
    const total = max !== null && max > 1 ? m * max : m;
    return total > 0 && total <= MAX_EXTENSION_MONTHS ? total : null;
  }
  return null;
}

/**
 * Parse extension options from free-text sources such as TED option-description-lot
 * or PLACSP CODICE cac:ContractExtension.
 */
export function parseFreeTextExtensionOptions(
  rawTexts: string[],
  opts: { maxExtensions?: number | null; extensionMonths?: number | null; requireKeyword?: boolean } = {},
): ExtensionOptions | null {
  const uniqueTexts = [...new Set(rawTexts.map((t) => t.trim()).filter(Boolean))];
  const explicitMax =
    typeof opts.maxExtensions === 'number' && Number.isInteger(opts.maxExtensions) && opts.maxExtensions >= 0
      ? opts.maxExtensions
      : null;
  const explicitMonths =
    typeof opts.extensionMonths === 'number' &&
    Number.isFinite(opts.extensionMonths) &&
    opts.extensionMonths > 0 &&
    opts.extensionMonths <= MAX_EXTENSION_MONTHS
      ? opts.extensionMonths
      : null;

  if (uniqueTexts.length === 0 && explicitMax === null && explicitMonths === null) return null;

  const negated = uniqueTexts.length > 0 && uniqueTexts.every((t) => isNegatedExtensionText(t));
  if (negated || (explicitMax === 0 && uniqueTexts.every((t) => !hasExtensionKeyword(t)))) {
    return {
      allowed: false,
      max_extensions: 0,
      extension_months: null,
      text: truncateText(uniqueTexts.join(' / ')),
    };
  }

  const relevant = opts.requireKeyword ? uniqueTexts.filter(hasExtensionKeyword) : uniqueTexts;
  if (relevant.length === 0 && explicitMax === null && explicitMonths === null) return null;

  const plausibleMax =
    explicitMax !== null && explicitMax > 0 && explicitMax <= MAX_PLAUSIBLE_EXTENSIONS
      ? explicitMax
      : (() => {
          const inferred = relevant.map(inferMaxExtensionsFromText).filter((n): n is number => n !== null);
          return inferred.length > 0 && inferred.every((n) => n === inferred[0]) ? inferred[0] : null;
        })();

  const months =
    explicitMonths ??
    (() => {
      const inferred = relevant.map((t) => inferMonthsFromFreeText(t, plausibleMax)).filter((n): n is number => n !== null);
      return inferred.length > 0 && inferred.every((n) => n === inferred[0]) ? inferred[0] : null;
    })();

  return {
    allowed: true,
    max_extensions: plausibleMax,
    extension_months: months,
    text: truncateText(relevant.join(' / ')),
  };
}

/**
 * Null means the notice does not say, or says something this contract cannot be
 * tied to: lots that differ on whether they can be extended, or zero extensions
 * next to a text that describes one.
 *
 * When option-description-lot is provided and carries renewal/extension language,
 * it is used as a fallback if renewal-maximum-lot / renewal-description-lot are
 * absent or silent.
 */
export function parseExtensionOptions(
  maximum: unknown,
  description: unknown,
  optionDescription?: unknown,
): ExtensionOptions | null {
  const reported = (Array.isArray(maximum) ? maximum : [maximum])
    .filter((v) => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number')
    .map(Number);
  const optionTexts = lotTexts(optionDescription);

  if (reported.length === 0) {
    const descTexts = lotTexts(description);
    return parseFreeTextExtensionOptions([...descTexts, ...optionTexts], { requireKeyword: true });
  }
  if (reported.some((n) => !Number.isInteger(n) || n < 0)) return null;
  const texts = lotTexts(description);
  if (reported.every((n) => n === 0)) {
    if (texts.length > 0) return null;
    const fromOption = parseFreeTextExtensionOptions(optionTexts, { requireKeyword: true });
    if (fromOption) return fromOption;
    return { allowed: false, max_extensions: 0, extension_months: null, text: null };
  }
  if (reported.includes(0)) return null;

  const [first] = reported;
  const max = reported.every((n) => n === first) && first <= MAX_PLAUSIBLE_EXTENSIONS ? first : null;
  const effectiveTexts = texts.length > 0 ? texts : optionTexts.filter(hasExtensionKeyword);
  const lengths = max === null ? [] : effectiveTexts.map((text) => extensionMonths(text, max));
  const joined = effectiveTexts.join(' / ');
  return {
    allowed: true,
    max_extensions: max,
    extension_months: lengths.length > 0 && lengths.every((n) => n === lengths[0]) ? lengths[0] : null,
    text: truncateText(joined),
  };
}
