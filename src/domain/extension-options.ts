// Extension options ("prórrogas") as TED publishes them.
//
// renewal-maximum-lot is the maximum number of times a contract can be
// extended; renewal-description-lot is free text. TED has no field for the
// length of an extension, so it is read from the text only when the text is
// unambiguous and agrees with the published number. Anything else stays null:
// the reader still gets the original text.

export interface ExtensionOptions {
  /** False only when the notice reports zero extensions and no text about them. */
  allowed: boolean;
  /** Maximum number of extensions, when it is one plausible number. */
  max_extensions: number | null;
  /** Longest total extension in months, when the text states it clearly. */
  extension_months: number | null;
  /** The notice's own words. */
  text: string | null;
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

/** Lower case, no accents, digits instead of words: "DOS (2) años" → "2 anos". */
function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(NUMBER_WORD, (word) => String(NUMBER_WORDS[word]))
    .replace(/(\d+)\s*\(\s*\1\s*\)/g, '$1')
    .replace(/[^a-z0-9.,;]+/g, ' ')
    .trim();
}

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

/**
 * Null means the notice does not say, or says something this contract cannot be
 * tied to: lots that differ on whether they can be extended, or zero extensions
 * next to a text that describes one.
 */
export function parseExtensionOptions(maximum: unknown, description: unknown): ExtensionOptions | null {
  const reported = (Array.isArray(maximum) ? maximum : [maximum])
    .filter((v) => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number')
    .map(Number);
  if (reported.length === 0 || reported.some((n) => !Number.isInteger(n) || n < 0)) return null;
  const texts = lotTexts(description);
  if (reported.every((n) => n === 0)) {
    return texts.length > 0 ? null : { allowed: false, max_extensions: 0, extension_months: null, text: null };
  }
  if (reported.includes(0)) return null;

  const [first] = reported;
  const max = reported.every((n) => n === first) && first <= MAX_PLAUSIBLE_EXTENSIONS ? first : null;
  const lengths = max === null ? [] : texts.map((text) => extensionMonths(text, max));
  const joined = texts.join(' / ');
  return {
    allowed: true,
    max_extensions: max,
    extension_months: lengths.length > 0 && lengths.every((n) => n === lengths[0]) ? lengths[0] : null,
    text: joined === '' ? null : joined.length > TEXT_LIMIT ? `${joined.slice(0, TEXT_LIMIT - 1).trimEnd()}…` : joined,
  };
}
