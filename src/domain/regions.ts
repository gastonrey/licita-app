// Public signup geography options. Live coverage is a renewal radar for
// software/IT (CPV 48 and 72): EU-wide TED notices above threshold, plus
// below-threshold Spain (PLACSP) and national sources that currently have
// records. Spanish communities and other EU member-state country codes are
// all valid radar choices.

export type SignupRegionGroup = 'spain' | 'eu';

export interface SignupRegionOption {
  code: string;
  es: string;
  en: string;
  group: SignupRegionGroup;
}

export const SIGNUP_REGION_OPTIONS: readonly SignupRegionOption[] = [
  { code: 'ES11', es: 'Galicia', en: 'Galicia', group: 'spain' },
  { code: 'ES12', es: 'Asturias', en: 'Asturias', group: 'spain' },
  { code: 'ES13', es: 'Cantabria', en: 'Cantabria', group: 'spain' },
  { code: 'ES21', es: 'País Vasco', en: 'Basque Country', group: 'spain' },
  { code: 'ES22', es: 'Navarra', en: 'Navarre', group: 'spain' },
  { code: 'ES23', es: 'La Rioja', en: 'La Rioja', group: 'spain' },
  { code: 'ES24', es: 'Aragón', en: 'Aragon', group: 'spain' },
  { code: 'ES30', es: 'Madrid', en: 'Madrid', group: 'spain' },
  { code: 'ES41', es: 'Castilla y León', en: 'Castile and León', group: 'spain' },
  { code: 'ES42', es: 'Castilla-La Mancha', en: 'Castile-La Mancha', group: 'spain' },
  { code: 'ES43', es: 'Extremadura', en: 'Extremadura', group: 'spain' },
  { code: 'ES51', es: 'Cataluña', en: 'Catalonia', group: 'spain' },
  { code: 'ES52', es: 'Comunitat Valenciana', en: 'Valencian Community', group: 'spain' },
  { code: 'ES53', es: 'Illes Balears', en: 'Balearic Islands', group: 'spain' },
  { code: 'ES61', es: 'Andalucía', en: 'Andalusia', group: 'spain' },
  { code: 'ES62', es: 'Murcia', en: 'Murcia', group: 'spain' },
  { code: 'ES63', es: 'Ceuta', en: 'Ceuta', group: 'spain' },
  { code: 'ES64', es: 'Melilla', en: 'Melilla', group: 'spain' },
  { code: 'ES70', es: 'Canarias', en: 'Canary Islands', group: 'spain' },
  // NUTS 0 country codes for the rest of the EU (Spain is listed above by region).
  { code: 'AT', es: 'Austria', en: 'Austria', group: 'eu' },
  { code: 'BE', es: 'Bélgica', en: 'Belgium', group: 'eu' },
  { code: 'BG', es: 'Bulgaria', en: 'Bulgaria', group: 'eu' },
  { code: 'HR', es: 'Croacia', en: 'Croatia', group: 'eu' },
  { code: 'CY', es: 'Chipre', en: 'Cyprus', group: 'eu' },
  { code: 'CZ', es: 'Chequia', en: 'Czechia', group: 'eu' },
  { code: 'DK', es: 'Dinamarca', en: 'Denmark', group: 'eu' },
  { code: 'EE', es: 'Estonia', en: 'Estonia', group: 'eu' },
  { code: 'FI', es: 'Finlandia', en: 'Finland', group: 'eu' },
  { code: 'FR', es: 'Francia', en: 'France', group: 'eu' },
  { code: 'DE', es: 'Alemania', en: 'Germany', group: 'eu' },
  { code: 'EL', es: 'Grecia', en: 'Greece', group: 'eu' },
  { code: 'HU', es: 'Hungría', en: 'Hungary', group: 'eu' },
  { code: 'IE', es: 'Irlanda', en: 'Ireland', group: 'eu' },
  { code: 'IT', es: 'Italia', en: 'Italy', group: 'eu' },
  { code: 'LV', es: 'Letonia', en: 'Latvia', group: 'eu' },
  { code: 'LT', es: 'Lituania', en: 'Lithuania', group: 'eu' },
  { code: 'LU', es: 'Luxemburgo', en: 'Luxembourg', group: 'eu' },
  { code: 'MT', es: 'Malta', en: 'Malta', group: 'eu' },
  { code: 'NL', es: 'Países Bajos', en: 'Netherlands', group: 'eu' },
  { code: 'PL', es: 'Polonia', en: 'Poland', group: 'eu' },
  { code: 'PT', es: 'Portugal', en: 'Portugal', group: 'eu' },
  { code: 'RO', es: 'Rumanía', en: 'Romania', group: 'eu' },
  { code: 'SK', es: 'Eslovaquia', en: 'Slovakia', group: 'eu' },
  { code: 'SI', es: 'Eslovenia', en: 'Slovenia', group: 'eu' },
  { code: 'SE', es: 'Suecia', en: 'Sweden', group: 'eu' },
];

export const DEMO_REGION_CODE_SET: ReadonlySet<string> = new Set([
  'ES',
  ...SIGNUP_REGION_OPTIONS.map((option) => option.code),
]);

/** NUTS 2024 country prefix → ISO 3166-1 alpha-3 (the code buyers.country stores). */
const NUTS_COUNTRY_ALPHA3: Readonly<Record<string, string>> = {
  AT: 'AUT',
  BE: 'BEL',
  BG: 'BGR',
  HR: 'HRV',
  CY: 'CYP',
  CZ: 'CZE',
  DK: 'DNK',
  EE: 'EST',
  FI: 'FIN',
  FR: 'FRA',
  DE: 'DEU',
  EL: 'GRC',
  HU: 'HUN',
  IE: 'IRL',
  IT: 'ITA',
  LV: 'LVA',
  LT: 'LTU',
  LU: 'LUX',
  MT: 'MLT',
  NL: 'NLD',
  PL: 'POL',
  PT: 'PRT',
  RO: 'ROU',
  SK: 'SVK',
  SI: 'SVN',
  ES: 'ESP',
  SE: 'SWE',
  UK: 'GBR',
};

/** NUTS prefixes the index can still store. UK is mapped for residual codes only; it is not a covered market. */
export const NUTS_COUNTRY_PREFIXES: ReadonlySet<string> = new Set(Object.keys(NUTS_COUNTRY_ALPHA3));

/**
 * ISO alpha-3 country code for a NUTS code or prefix ("DE", "DEA22", "ES61").
 * Returns null for an unknown prefix rather than guessing a country.
 */
export function nutsCountryCode(nuts: string | null | undefined): string | null {
  if (typeof nuts !== 'string') return null;
  const prefix = nuts.trim().toUpperCase().slice(0, 2);
  return NUTS_COUNTRY_ALPHA3[prefix] ?? null;
}

/** ISO alpha-2 codes that differ from the NUTS country prefix. */
const NUTS_ISO2_EXCEPTIONS: Readonly<Record<string, string>> = { EL: 'GR', UK: 'GB' };

/**
 * Every form in which a source may store the country of a NUTS code: the NUTS
 * prefix, ISO alpha-3 (TED) and ISO alpha-2 (national portals). Empty when the
 * prefix is unknown.
 */
export function regionCountryCodes(region: string): string[] {
  const alpha3 = nutsCountryCode(region);
  if (!alpha3) return [];
  const prefix = region.trim().toUpperCase().slice(0, 2);
  const iso2 = NUTS_ISO2_EXCEPTIONS[prefix];
  return iso2 ? [prefix, alpha3, iso2] : [prefix, alpha3];
}

/**
 * How a region matches a stored place of performance. TED stores a NUTS code or,
 * for a whole country, the ISO alpha-3 code. A country region therefore also
 * accepts its own alpha-3 code (SE: SWE) and rejects another country's code that
 * happens to share the prefix (ES: EST is Estonia).
 */
function regionPlaceRule(region: string): { prefix: string; own: string | null; foreign: string[] } {
  const prefix = region.trim().toUpperCase();
  const own = prefix.length === 2 ? nutsCountryCode(prefix) : null;
  if (!own) return { prefix, own: null, foreign: [] };
  const foreign = Object.values(NUTS_COUNTRY_ALPHA3).filter((code) => code !== own && code.startsWith(prefix));
  return { prefix, own: own.startsWith(prefix) ? null : own, foreign };
}

export function nutsInRegion(nuts: string | null | undefined, region: string): boolean {
  if (typeof nuts !== 'string' || nuts === '') return false;
  const place = nuts.toUpperCase();
  const rule = regionPlaceRule(region);
  return (place.startsWith(rule.prefix) && !rule.foreign.includes(place)) || place === rule.own;
}

/** SQL twin of nutsInRegion. `push` binds a value and returns its placeholder. */
export function regionPlaceSql(column: string, region: string, push: (value: unknown) => string): string {
  const rule = regionPlaceRule(region);
  const prefixMatch = [
    `${column} LIKE ${push(`${rule.prefix}%`)}`,
    ...rule.foreign.map((code) => `${column} <> ${push(code)}`),
  ].join(' AND ');
  return rule.own ? `((${prefixMatch}) OR ${column} = ${push(rule.own)})` : `(${prefixMatch})`;
}
