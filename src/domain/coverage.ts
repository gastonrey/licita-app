// Live coverage facts for public copy and source metadata. Counts come from
// the index; a country is named in the offer only when ingest is on and the
// source currently has records.

import type { AppConfig } from '../config.js';
import type { Db } from '../db/client.js';
import {
  NATIONAL_SOURCE_CODES,
  NATIONAL_SOURCES,
  isNationalSource,
  type NationalSourceCode,
} from '../ingest/national/sources.js';

export const DEMO_SOURCE_SQL = `
SELECT s.code AS source, COUNT(t.id)::int AS records,
       MIN(t.publication_date) AS first_published, MAX(t.publication_date) AS last_published
FROM sources s LEFT JOIN tenders t ON t.source_id = s.id
GROUP BY s.code ORDER BY s.code
`;

export interface SourceMetadataRow {
  source: string;
  enabled: boolean;
  records: number | null;
  indexed_from: string | null;
  indexed_to: string | null;
  last_ingestion: string | null;
}

export interface CoverageFlags {
  placspEnabled: boolean;
  nationalEnabled: boolean;
}

function dateStr(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

const COUNTRY_EN: Record<NationalSourceCode, string> = {
  de: 'Germany',
  fr: 'France',
  nl: 'Netherlands',
  pl: 'Poland',
  lv: 'Latvia',
  gr: 'Greece',
  pt: 'Portugal',
};

const COUNTRY_ES: Record<NationalSourceCode, string> = {
  de: 'Alemania',
  fr: 'Francia',
  nl: 'Países Bajos',
  pl: 'Polonia',
  lv: 'Letonia',
  gr: 'Grecia',
  pt: 'Portugal',
};

export function coverageFlags(config: AppConfig): CoverageFlags {
  return { placspEnabled: config.placsp.enabled, nationalEnabled: config.national.enabled };
}

function sourceEnabled(code: string, flags: CoverageFlags): boolean {
  if (code === 'placsp') return flags.placspEnabled;
  if (isNationalSource(code)) return flags.nationalEnabled;
  return true;
}

function hideCounts(code: string, flags: CoverageFlags): boolean {
  return (code === 'placsp' && !flags.placspEnabled) || (isNationalSource(code) && !flags.nationalEnabled);
}

export async function loadSourceMetadata(db: Db, flags: CoverageFlags): Promise<SourceMetadataRow[]> {
  const [sources, ingest] = await Promise.all([
    db.query(DEMO_SOURCE_SQL),
    db
      .query(`SELECT source, MAX(finished_at) AS last_ingestion FROM ingest_runs WHERE ok = true GROUP BY source`)
      .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
  ]);
  const lastIngest = new Map(
    (ingest.rows as Array<{ source: string; last_ingestion: unknown }>).map((row) => [
      String(row.source),
      row.last_ingestion ? new Date(String(row.last_ingestion)).toISOString() : null,
    ]),
  );
  const byCode = new Map<string, SourceMetadataRow>();
  for (const row of sources.rows as Array<Record<string, unknown>>) {
    const code = String(row.source ?? '');
    if (!code) continue;
    if (isNationalSource(code) && !flags.nationalEnabled) continue;
    const hidden = hideCounts(code, flags);
    byCode.set(code, {
      source: code,
      enabled: sourceEnabled(code, flags),
      records: hidden ? null : Number(row.records ?? 0),
      indexed_from: hidden ? null : dateStr(row.first_published),
      indexed_to: hidden ? null : dateStr(row.last_published),
      last_ingestion: lastIngest.get(code) ?? null,
    });
  }
  if (!byCode.has('ted')) {
    byCode.set('ted', {
      source: 'ted',
      enabled: true,
      records: 0,
      indexed_from: null,
      indexed_to: null,
      last_ingestion: lastIngest.get('ted') ?? null,
    });
  }
  if (flags.placspEnabled && !byCode.has('placsp')) {
    byCode.set('placsp', {
      source: 'placsp',
      enabled: true,
      records: 0,
      indexed_from: null,
      indexed_to: null,
      last_ingestion: lastIngest.get('placsp') ?? null,
    });
  }
  if (flags.nationalEnabled) {
    for (const code of NATIONAL_SOURCE_CODES) {
      if (byCode.has(code)) continue;
      byCode.set(code, {
        source: code,
        enabled: true,
        records: 0,
        indexed_from: null,
        indexed_to: null,
        last_ingestion: lastIngest.get(code) ?? null,
      });
    }
  }
  return [...byCode.values()].sort((a, b) => a.source.localeCompare(b.source));
}

export function claimedNationalCountries(
  rows: SourceMetadataRow[],
  locale: 'en' | 'es',
): string[] {
  const names = locale === 'es' ? COUNTRY_ES : COUNTRY_EN;
  return NATIONAL_SOURCE_CODES.filter((code) => {
    const row = rows.find((item) => item.source === code);
    return Boolean(row?.enabled && (row.records ?? 0) > 0);
  }).map((code) => names[code]);
}

export function spainClaimed(rows: SourceMetadataRow[]): boolean {
  const placsp = rows.find((row) => row.source === 'placsp');
  return Boolean(placsp?.enabled && (placsp.records ?? 0) > 0);
}

function joinNames(names: string[], locale: 'en' | 'es'): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0]!;
  const last = names[names.length - 1]!;
  const head = names.slice(0, -1).join(', ');
  return locale === 'es' ? `${head} y ${last}` : `${head} and ${last}`;
}

/** Offer sentence used on home, pricing, FAQ, about and discovery files. */
export function coverageOfferSentence(rows: SourceMetadataRow[] | null, locale: 'en' | 'es'): string {
  const spain = rows ? spainClaimed(rows) : false;
  const national = rows ? claimedNationalCountries(rows, locale) : [];
  if (locale === 'es') {
    const below: string[] = [];
    if (spain) below.push('España (PLACSP)');
    below.push(...national);
    const belowText =
      below.length > 0
        ? ` Fuentes nacionales bajo umbral: ${joinNames(below, 'es')}.`
        : ' Las fuentes nacionales bajo umbral aparecen en estado cuando el índice en vivo tiene registros.';
    return `Radar de renovaciones de software e IT (CPV 48 y 72). TED cubre avisos de Estados miembros de la UE por encima del umbral.${belowText} El resto de portales nacionales de la UE no están indexados. El Reino Unido no está cubierto.`;
  }
  const below: string[] = [];
  if (spain) below.push('Spain (PLACSP)');
  below.push(...national);
  const belowText =
    below.length > 0
      ? ` Below-threshold national sources: ${joinNames(below, 'en')}.`
      : ' Below-threshold national sources appear on status when the live index has records.';
  return `Renewal radar for software and IT (CPV 48 and 72). TED covers EU member-state notices above threshold.${belowText} Other EU national portals are not indexed. The United Kingdom is not covered.`;
}

export function nationalSourceLabel(code: string): string {
  if (isNationalSource(code)) return NATIONAL_SOURCES[code].name;
  if (code === 'ted') return 'TED';
  if (code === 'placsp') return 'PLACSP';
  return code.toUpperCase();
}

export function recordsCell(records: number | null, locale: 'en' | 'es'): string {
  if (records === null) return locale === 'es' ? 'No consta' : 'Not reported';
  if (records === 0) return locale === 'es' ? 'Sin registros' : 'No records';
  return String(records);
}
