// Topic interpretation for POST /v1/research (and the MCP `research` tool).
//
// The research topic is a human sentence, not a query string: it may name a
// country ("Germany", "España"), mix languages ("Inteligencia Artificial") and
// use a domain word that the indexed notices write differently ("AI" in an
// English query, "KI-gestützt" in the German notice). Feeding the raw sentence
// to every leg — an AND full-text match, a LIKE on buyer names, a substring on
// contract titles — made plausible topics return zero findings.
//
// interpretResearchTopic() is a pure, deterministic pre-parse:
//   - geography becomes a NUTS country prefix (region filter),
//   - articles/prepositions are dropped,
//   - a recognised domain contributes its cross-language search phrases,
//   - the remaining words become the keywords used for name matching.
// Nothing here calls the database or guesses a country for unknown words.

export interface InterpretedTopic {
  /** The topic as the caller wrote it (trimmed). */
  original: string;
  /** NUTS country prefix detected in the topic, or null. */
  region: string | null;
  /**
   * Full-text candidates in priority order: the cleaned literal topic first,
   * then cross-language equivalents of a recognised domain. Empty when the
   * topic had no searchable words (e.g. a country name alone).
   */
  phrases: string[];
  /** Normalized (lower-case, unaccented) content words for name matching. */
  keywords: string[];
}

/** Lowercase + strip diacritics so "España" and "espana" compare equal. */
export function normalizeTopicToken(token: string): string {
  return token
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

// Country names (English, Spanish, German, native) → NUTS 2024 country prefix.
const COUNTRY_ALIASES: ReadonlyArray<readonly [readonly string[], string]> = [
  [['austria', 'osterreich', 'autriche'], 'AT'],
  [['belgium', 'belgica', 'belgien', 'belgique', 'belgie'], 'BE'],
  [['bulgaria', 'bulgarien', 'bulgarie'], 'BG'],
  [['croatia', 'croacia', 'kroatien', 'croatie', 'hrvatska'], 'HR'],
  [['cyprus', 'chipre', 'zypern', 'chypre'], 'CY'],
  [['czechia', 'czech republic', 'chequia', 'republica checa', 'tschechien'], 'CZ'],
  [['denmark', 'dinamarca', 'danemark', 'danemark', 'danmark'], 'DK'],
  [['estonia', 'estland', 'estonie'], 'EE'],
  [['finland', 'finlandia', 'finnland', 'finlande'], 'FI'],
  [['france', 'francia', 'frankreich'], 'FR'],
  [['germany', 'alemania', 'deutschland', 'allemagne'], 'DE'],
  [['greece', 'grecia', 'griechenland', 'grece', 'hellas'], 'EL'],
  [['hungary', 'hungria', 'ungarn', 'hongrie'], 'HU'],
  [['ireland', 'irlanda', 'irland', 'irlande'], 'IE'],
  [['italy', 'italia', 'italien', 'italie'], 'IT'],
  [['latvia', 'letonia', 'lettland', 'lettonie'], 'LV'],
  [['lithuania', 'lituania', 'litauen', 'lituanie'], 'LT'],
  [['luxembourg', 'luxemburgo', 'luxemburg'], 'LU'],
  [['malta', 'malte'], 'MT'],
  [['netherlands', 'paises bajos', 'the netherlands', 'niederlande', 'holanda', 'pays bas', 'nederland'], 'NL'],
  [['poland', 'polonia', 'polen', 'pologne'], 'PL'],
  [['portugal', 'portogallo'], 'PT'],
  [['romania', 'rumania', 'rumanien', 'roumanie'], 'RO'],
  [['slovakia', 'eslovaquia', 'slowakei', 'slovaquie'], 'SK'],
  [['slovenia', 'eslovenia', 'slowenien', 'slovenie'], 'SI'],
  [['spain', 'espana', 'spanien', 'espagne'], 'ES'],
  [['sweden', 'suecia', 'schweden', 'suede'], 'SE'],
  // UK is intentionally omitted: TED has not covered UK notices since Brexit.
];

// Article/preposition tokens dropped from the search phrase (multi-language,
// deliberately small: a content word must never be stripped).
const STOPWORDS: ReadonlySet<string> = new Set([
  // English
  'the', 'a', 'an', 'of', 'and', 'or', 'in', 'on', 'to', 'for', 'with', 'by', 'from', 'at', 'as',
  'is', 'are', 'about', 'into', 'near', 'across', 'within', 'over', 'under', 'between',
  // Spanish
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'y', 'o', 'en', 'para', 'por',
  'con', 'sin', 'sobre', 'entre', 'al', 'que', 'se', 'su', 'sus', 'lo', 'como', 'mas', 'e', 'u',
  'ni', 'hacia', 'desde', 'hasta',
  // German
  'der', 'die', 'das', 'den', 'dem', 'des', 'und', 'oder', 'im', 'in', 'fur', 'mit', 'von', 'zu',
  'bei', 'auf', 'aus', 'ein', 'eine', 'einen', 'einem', 'einer', 'nach', 'uber', 'am', 'an', 'als',
  'um', 'zur', 'zum',
  // French
  'le', 'les', 'du', 'et', 'ou', 'pour', 'par', 'avec', 'sans', 'sur', 'dans', 'au', 'aux', 'un',
  'une', 'des', 'de', 'a',
  // Portuguese / Italian / Dutch
  'os', 'as', 'um', 'uma', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'com', 'sem',
  'il', 'lo', 'gli', 'di', 'del', 'della', 'per', 'su', 'tra', 'fra', 'het', 'van', 'op', 'voor',
  'aan', 'bij', 'uit', 'te', 'tot', 'over', 'naar', 'om', 'als',
]);

interface DomainDefinition {
  /** Normalized tokens that signal this domain in the topic. */
  readonly markers: readonly string[][];
  /**
   * Cross-language search phrases for the domain, most universal first. The
   * first entry is the phrase tried right after the literal topic.
   */
  readonly phrases: readonly string[];
}

const DOMAINS: readonly DomainDefinition[] = [
  {
    markers: [
      ['ai'],
      ['ia'],
      ['ki'],
      ['artificial', 'intelligence'],
      ['inteligencia', 'artificial'],
      ['intelligenz', 'kunstliche'],
      ['machine', 'learning'],
      ['deep', 'learning'],
      ['llm'],
      ['llms'],
    ],
    phrases: [
      'artificial intelligence',
      'inteligencia artificial',
      'KI',
      'AI',
      'machine learning',
      'künstliche intelligenz',
    ],
  },
  {
    markers: [
      ['cybersecurity'],
      ['ciberseguridad'],
      ['cyber', 'security'],
      ['cybersicherheit'],
      ['cybersecurite'],
      ['seguridad', 'informatica'],
    ],
    phrases: ['cybersecurity', 'ciberseguridad', 'cybersicherheit', 'cybersécurité'],
  },
];

function containsSequence(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

export function interpretResearchTopic(query: string): InterpretedTopic {
  const original = query.trim();
  const rawTokens = original.length > 0 ? original.split(/\s+/) : [];
  const normalized = rawTokens.map((t) => normalizeTopicToken(t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')));
  const lcNormalized = normalized.map((t) => (t.length > 0 ? t : ''));

  // Mark tokens that belong to a country name (longest alias first).
  const covered = new Array<boolean>(rawTokens.length).fill(false);
  let region: string | null = null;
  type AliasEntry = { tokens: string[]; region: string };
  const aliases: AliasEntry[] = [];
  for (const [names, code] of COUNTRY_ALIASES) {
    for (const name of names) aliases.push({ tokens: name.split(/\s+/), region: code });
  }
  aliases.sort((a, b) => b.tokens.length - a.tokens.length);
  for (const alias of aliases) {
    if (alias.tokens.length > rawTokens.length) continue;
    for (let i = 0; i + alias.tokens.length <= rawTokens.length; i += 1) {
      let match = true;
      for (let j = 0; j < alias.tokens.length; j += 1) {
        if (covered[i + j] || lcNormalized[i + j] !== alias.tokens[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      for (let j = 0; j < alias.tokens.length; j += 1) covered[i + j] = true;
      if (region === null) region = alias.region;
      i += alias.tokens.length - 1;
    }
  }

  const contentOriginal: string[] = [];
  const keywords: string[] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    if (covered[i]) continue;
    const norm = lcNormalized[i];
    if (norm.length === 0 || STOPWORDS.has(norm)) continue;
    contentOriginal.push(rawTokens[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
    if (!keywords.includes(norm)) keywords.push(norm);
  }

  const literalPhrase = contentOriginal.join(' ').trim();
  const phrases: string[] = [];
  const seen = new Set<string>();
  const addPhrase = (phrase: string): void => {
    const key = phrase.toLowerCase();
    if (phrase.length === 0 || seen.has(key)) return;
    seen.add(key);
    phrases.push(phrase);
  };
  addPhrase(literalPhrase);
  for (const domain of DOMAINS) {
    if (!domain.markers.some((marker) => containsSequence(keywords, marker))) continue;
    for (const phrase of domain.phrases) addPhrase(phrase);
  }

  return { original, region, phrases, keywords };
}

// Words too generic to identify a company or a buyer by name: "development"
// matches every regional development agency. They still count for full text.
const GENERIC_NAME_WORDS: ReadonlySet<string> = new Set([
  'application', 'applications', 'development', 'service', 'services', 'system', 'systems',
  'solution', 'solutions', 'sector', 'project', 'projects', 'management', 'support', 'public',
  'contract', 'contracts', 'tender', 'tenders', 'it',
  'aplicacion', 'aplicaciones', 'desarrollo', 'servicio', 'servicios', 'sistema', 'sistemas',
  'solucion', 'soluciones', 'proyecto', 'proyectos', 'gestion', 'soporte', 'publico', 'publica',
  'contrato', 'contratos', 'licitacion', 'licitaciones',
  'anwendung', 'anwendungen', 'entwicklung', 'dienst', 'dienste', 'dienstleistungen', 'projekt',
]);

/** Topic keywords specific enough to look for in company and buyer names. */
export function nameKeywords(keywords: readonly string[]): string[] {
  return keywords.filter((k) => !GENERIC_NAME_WORDS.has(k));
}

/** Terms this short ("ai", "ki") only match as a whole word. */
const WHOLE_WORD_MAX = 3;

/** PostgreSQL regex: the keyword as a word, or as a word start when it is long. */
export function nameKeywordPattern(keyword: string): string {
  const escaped = keyword.replace(/[^\p{L}\p{N}]/gu, '\\$&');
  return keyword.length <= WHOLE_WORD_MAX ? `\\m${escaped}\\M` : `\\m${escaped}`;
}

// Letters without a combining accent, folded as PostgreSQL unaccent does.
const FOLDED_LETTERS: Readonly<Record<string, string>> = { ł: 'l', ø: 'o', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };

function words(text: string): string {
  return normalizeTopicToken(text)
    .replace(/[łøđßæœ]/g, (letter) => FOLDED_LETTERS[letter])
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0)
    .join(' ');
}

/** Whether the text contains the term as words, never as letters inside a word. */
export function mentionsTerm(text: string, term: string): boolean {
  const needle = words(term);
  if (needle === '') return false;
  const last = needle.slice(needle.lastIndexOf(' ') + 1);
  return ` ${words(text)} `.includes(` ${needle}${last.length <= WHOLE_WORD_MAX ? ' ' : ''}`);
}
