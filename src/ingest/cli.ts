// Ingest CLI (SPEC §8): `npm run ingest -- --once [--source ted|ted-contracts|placsp|de|fr|nl|pl|lv|gr|pt|all]`
// Runs one full harvest per selected source (window = INGEST_MONTHS) +
// refresh_contract_dups(), recomputeSignals, and prints a JSON summary:
// {notices_seen, upserted, companies, buyers, errors}.
// Default sources are TED award notices + open TED contract notices;
// PLACSP additionally requires PLACSP_ENABLED=true. National below-threshold
// sources require NATIONAL_ENABLED=true. The daily scheduler adds PLACSP
// only when PLACSP_SCHEDULE=true (and PLACSP_ENABLED=true), and national
// sources only when NATIONAL_SCHEDULE=true (and NATIONAL_ENABLED=true).

import { loadConfig, type AppConfig } from '../config.js';
import { createDb, type Db } from '../db/client.js';
import { runMigrations } from '../db/migrate.js';
import { recomputeSignals } from '../forecast/signals.js';
import type { TedNotice } from '../domain/types.js';
import { withIngestLock } from './lock.js';
import { ensureSource, persistNotice } from './normalize.js';
import { ensurePlacspSource, persistPlacspDoc } from './normalize-placsp.js';
import { harvestPlacsp } from './placsp.js';
import { harvestTedAwards, harvestTedContractNotices } from './ted.js';
import { harvestNational } from './national/harvest.js';
import { ensureNationalSource, persistNationalNotice } from './national/persist.js';
import {
  isNationalSource,
  NATIONAL_SOURCE_CODES,
  type NationalSourceCode,
} from './national/sources.js';

export interface IngestSummary {
  notices_seen: number;
  upserted: number; // award rows written (insert or update)
  companies: number;
  buyers: number;
  tenders: number;
  contracts: number;
  signals: number;
  skipped: number; // notices without publication-number or buyer name
  errors: number;
  feed_errors: number; // PLACSP feeds that failed entirely (non-ATOM/HTTP)
  waf_blocks: number; // PLACSP feeds aborted by a persistent portal WAF block
}

function log(entry: Record<string, unknown>): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
}

export type IngestSource =
  | 'ted'
  | 'ted-contracts'
  | 'placsp'
  | NationalSourceCode
  | 'all';
type HarvestSource = 'ted' | 'ted-contracts' | 'placsp' | NationalSourceCode;

const EXPLICIT_SOURCES = new Set<string>([
  'ted',
  'ted-contracts',
  'placsp',
  'all',
  ...NATIONAL_SOURCE_CODES,
]);

export interface RunIngestOptions {
  maxNotices?: number; // smoke/test cap (applies per source)
  source?: IngestSource; // default: ted + ted-contracts (+ placsp/national on scheduler when scheduled)
  /** Test seam: injected into the PLACSP and national harvesters. */
  fetchFn?: typeof fetch;
}

/**
 * Which sources a run covers. Explicit `source` wins; otherwise TED awards +
 * open TED contract notices, plus PLACSP on the scheduler path when
 * PLACSP_SCHEDULE && PLACSP_ENABLED, plus national sources when
 * NATIONAL_SCHEDULE && NATIONAL_ENABLED.
 */
export function resolveSources(
  config: AppConfig,
  source: IngestSource | undefined,
): HarvestSource[] {
  const out: HarvestSource[] =
    source === 'all'
      ? ['ted', 'ted-contracts', 'placsp', ...NATIONAL_SOURCE_CODES]
      : source === 'placsp'
        ? ['placsp']
        : source === 'ted-contracts'
          ? ['ted-contracts']
          : source === 'ted'
            ? ['ted']
            : source && isNationalSource(source)
              ? [source]
              : ['ted', 'ted-contracts'];
  if (source === undefined && config.placsp.schedule && config.placsp.enabled) out.push('placsp');
  if (source === undefined && config.national.schedule && config.national.enabled) {
    out.push(...NATIONAL_SOURCE_CODES);
  }
  return out;
}

/** One full ingest, visible to the deploy guard while it runs (see lock.ts). */
export function runIngestOnce(
  config: AppConfig,
  db: Db,
  opts: RunIngestOptions = {},
): Promise<IngestSummary> {
  return withIngestLock(db, () => ingestAll(config, db, opts));
}

async function ingestAll(config: AppConfig, db: Db, opts: RunIngestOptions): Promise<IngestSummary> {
  const summary: IngestSummary = {
    notices_seen: 0,
    upserted: 0,
    companies: 0,
    buyers: 0,
    tenders: 0,
    contracts: 0,
    signals: 0,
    skipped: 0,
    errors: 0,
    feed_errors: 0,
    waf_blocks: 0,
  };

  // DDL (schema_migrations bootstrap) runs on the admin connection; the app
  // pool may use APP_DATABASE_URL (low-privilege licita_app) in production.
  const adminDb = createDb(config, { admin: true });
  await runMigrations(adminDb);
  await adminDb.end();

  for (const source of resolveSources(config, opts.source)) {
    if (source === 'placsp' && !config.placsp.enabled) {
      log({
        level: 'warn',
        msg: 'placsp source skipped: PLACSP_ENABLED is not true',
      });
      continue;
    }
    if (isNationalSource(source) && !config.national.enabled) {
      log({
        level: 'warn',
        msg: `${source} source skipped: NATIONAL_ENABLED is not true`,
      });
      continue;
    }
    const before = summary.tenders;
    const errorsBefore = summary.errors;
    if (source === 'ted') await runTedIngest(config, db, summary, opts);
    else if (source === 'ted-contracts') await runTedContractIngest(config, db, summary, opts);
    else if (source === 'placsp') await runPlacspIngest(config, db, summary, opts);
    else await runNationalIngest(config, db, summary, opts, source);
    try {
      await db.query(
        `INSERT INTO ingest_runs (source, finished_at, records, ok) VALUES ($1, now(), $2, $3)`,
        [source === 'ted-contracts' ? 'ted' : source, summary.tenders - before, summary.errors === errorsBefore],
      );
    } catch (err) {
      log({
        level: 'warn',
        msg: 'ingest_runs insert failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Mark republications and TED/national crosses before signals are rebuilt.
  // recomputeSignals deletes every signal, so duplicates must be flagged first.
  const dedupe = await db.query('SELECT * FROM refresh_contract_dups()');
  const dedupeRow = (dedupe.rows[0] ?? {}) as { groups?: number | string; marked?: number | string };
  const groups = Number(dedupeRow.groups ?? 0);
  const marked = Number(dedupeRow.marked ?? 0);
  log({ level: 'info', msg: 'contract dedupe', groups, marked });

  const signals = await recomputeSignals(db);
  summary.signals = signals.total;
  log({ level: 'info', msg: 'signal recompute', ...signals.byType });
  return summary;
}

async function drainTedHarvest(
  db: Db,
  sourceId: number,
  summary: IngestSummary,
  harvest: AsyncGenerator<TedNotice, unknown, unknown>,
): Promise<void> {
  // A failing notice must not abort the harvest (resumable: re-run is idempotent).
  let iterResult = await harvest.next();
  while (!iterResult.done) {
    const notice = iterResult.value;
    summary.notices_seen += 1;
    try {
      const counts = await persistNotice(db, sourceId, notice);
      summary.buyers += counts.buyers;
      summary.companies += counts.companies;
      summary.tenders += counts.tenders;
      summary.upserted += counts.awards;
      summary.contracts += counts.contracts;
      if (counts.tenders === 0) summary.skipped += 1;
    } catch (err) {
      summary.errors += 1;
      log({
        level: 'error',
        msg: 'notice persist failed',
        source_ref: (notice as Record<string, unknown>)['publication-number'] ?? null,
        error: String(err),
      });
    }
    iterResult = await harvest.next();
  }
}

async function runTedIngest(
  config: AppConfig,
  db: Db,
  summary: IngestSummary,
  opts: RunIngestOptions,
): Promise<void> {
  const sourceId = await ensureSource(db, 'ted');
  await drainTedHarvest(
    db,
    sourceId,
    summary,
    harvestTedAwards({
      months: config.ingestMonths,
      maxNotices: opts.maxNotices,
    }),
  );
}

/** Open TED contract notices (deadline >= today) for tender prospecting. */
async function runTedContractIngest(
  config: AppConfig,
  db: Db,
  summary: IngestSummary,
  opts: RunIngestOptions,
): Promise<void> {
  const sourceId = await ensureSource(db, 'ted');
  await drainTedHarvest(
    db,
    sourceId,
    summary,
    harvestTedContractNotices({
      months: config.ingestMonths,
      maxNotices: opts.maxNotices,
    }),
  );
}

async function runPlacspIngest(
  config: AppConfig,
  db: Db,
  summary: IngestSummary,
  opts: RunIngestOptions,
): Promise<void> {
  const sourceId = await ensurePlacspSource(db);
  const harvest = harvestPlacsp({
    months: config.ingestMonths,
    maxPages: config.placsp.maxPages,
    maxDocs: opts.maxNotices,
    requestDelayMs: config.placsp.delayMs,
    fetchFn: opts.fetchFn,
  });
  let iterResult = await harvest.next();
  while (!iterResult.done) {
    const entry = iterResult.value;
    summary.notices_seen += 1;
    try {
      const counts = await persistPlacspDoc(db, sourceId, entry);
      summary.buyers += counts.buyers;
      summary.companies += counts.companies;
      summary.tenders += counts.tenders;
      summary.upserted += counts.awards;
      summary.contracts += counts.contracts;
      if (counts.tenders === 0) summary.skipped += 1;
    } catch (err) {
      summary.errors += 1;
      log({
        level: 'error',
        msg: 'placsp doc persist failed',
        source_ref: entry.entryId,
        error: String(err),
      });
    }
    iterResult = await harvest.next();
  }
  // Surface harvester-level failure visibility (WAF blocks, dead feeds) so a
  // zero-data run is diagnosable from the summary, not silent.
  const harvestStats = iterResult.value;
  if (harvestStats) {
    summary.feed_errors += harvestStats.feedErrors;
    summary.waf_blocks += harvestStats.wafBlocks;
  }
}

async function runNationalIngest(
  config: AppConfig,
  db: Db,
  summary: IngestSummary,
  opts: RunIngestOptions,
  code: NationalSourceCode,
): Promise<void> {
  const sourceId = await ensureNationalSource(db, code);
  const harvest = harvestNational(code, {
    lookbackDays: config.national.lookbackDays,
    delayMs: config.national.delayMs,
    maxNotices: opts.maxNotices,
    fetchFn: opts.fetchFn,
  });
  for await (const doc of harvest) {
    summary.notices_seen += 1;
    try {
      const counts = await persistNationalNotice(db, sourceId, doc);
      summary.buyers += counts.buyers;
      summary.companies += counts.companies;
      summary.tenders += counts.tenders;
      summary.upserted += counts.awards;
      summary.contracts += counts.contracts;
      if (counts.tenders === 0) summary.skipped += 1;
    } catch (err) {
      summary.errors += 1;
      log({
        level: 'error',
        msg: 'national notice persist failed',
        source: code,
        source_ref: doc.sourceRef,
        error: String(err),
      });
    }
  }
}

/** CLI entry. Returns process exit code. */
export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const once = argv.includes('--once');
  const maxIdx = argv.indexOf('--max-notices');
  const maxNotices = maxIdx >= 0 ? Number(argv[maxIdx + 1]) : undefined;
  const srcIdx = argv.indexOf('--source');
  const sourceRaw = srcIdx >= 0 ? argv[srcIdx + 1] : undefined;
  if (sourceRaw !== undefined && !EXPLICIT_SOURCES.has(sourceRaw)) {
    console.error(
      JSON.stringify({
        level: 'fatal',
        msg: `invalid --source '${sourceRaw}' (ted|ted-contracts|placsp|de|fr|nl|pl|lv|gr|pt|all)`,
      }),
    );
    return 1;
  }
  if (!once) {
    log({
      level: 'info',
      msg: 'running single ingest (continuous scheduling lives in startScheduler; use --once to be explicit)',
    });
  }
  const config = loadConfig();
  const db = createDb(config);
  try {
    const summary = await runIngestOnce(config, db, {
      maxNotices: maxNotices !== undefined && Number.isFinite(maxNotices) ? maxNotices : undefined,
      source: sourceRaw as RunIngestOptions['source'],
    });
    console.log(JSON.stringify({ level: 'info', msg: 'ingest summary', ...summary }));
    return summary.errors > 0 ? 1 : 0;
  } catch (err) {
    console.error(JSON.stringify({ level: 'fatal', msg: 'ingest failed', error: String(err) }));
    return 1;
  } finally {
    await db.end();
  }
}

// Direct execution: tsx src/ingest/cli.ts [--once] [--source ted|placsp|all] [--max-notices N]
const invokedAsScript =
  typeof process.argv[1] === 'string' && /ingest[\\/]cli\.(ts|js)$/.test(process.argv[1]);
if (invokedAsScript) {
  main().then((code) => process.exit(code));
}
