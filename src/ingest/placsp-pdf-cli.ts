// CLI to enrich low-confidence PLACSP signals by downloading official PCAP/PPT
// PDFs and extracting auditable timing & extension clauses via pdftotext.
//
//   npm run enrich:placsp-pdf -- --dry-run --limit=25
//   npm run enrich:placsp-pdf -- --limit=100
//   node dist/src/ingest/placsp-pdf-cli.js --limit=100

import { loadConfig } from '../config.js';
import { createDb } from '../db/client.js';
import {
  DEFAULT_FETCH_TIMEOUT_MS,
  DEFAULT_RATE_LIMIT_MS,
  enrichPlacspPdfs,
  type EnrichBatchOptions,
} from './placsp-pdf.js';

export interface PlacspPdfCliOptions extends EnrichBatchOptions {
  limit: number;
  dryRun: boolean;
  rateLimitMs: number;
  timeoutMs: number;
}

function parsePositiveInt(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${flag} value: "${raw}" (expected positive integer)`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error(`Invalid ${flag} value: "${raw}" (expected positive integer)`);
  }
  return n;
}

function parseNonNegativeInt(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${flag} value: "${raw}" (expected non-negative integer)`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error(`Invalid ${flag} value: "${raw}" (expected non-negative integer)`);
  }
  return n;
}

export function parsePlacspPdfArgs(argv: readonly string[]): PlacspPdfCliOptions {
  let limit = 50;
  let dryRun = false;
  let rateLimitMs = DEFAULT_RATE_LIMIT_MS;
  let timeoutMs = DEFAULT_FETCH_TIMEOUT_MS;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--limit=')) {
      limit = parsePositiveInt(arg.slice('--limit='.length), '--limit');
    } else if (arg === '--limit') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('Missing value for --limit');
      limit = parsePositiveInt(next, '--limit');
      i += 1;
    } else if (arg.startsWith('--rate-limit-ms=')) {
      rateLimitMs = parseNonNegativeInt(arg.slice('--rate-limit-ms='.length), '--rate-limit-ms');
    } else if (arg === '--rate-limit-ms') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('Missing value for --rate-limit-ms');
      rateLimitMs = parseNonNegativeInt(next, '--rate-limit-ms');
      i += 1;
    } else if (arg.startsWith('--timeout-ms=')) {
      timeoutMs = parsePositiveInt(arg.slice('--timeout-ms='.length), '--timeout-ms');
    } else if (arg === '--timeout-ms') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('Missing value for --timeout-ms');
      timeoutMs = parsePositiveInt(next, '--timeout-ms');
      i += 1;
    } else if (arg === '--') {
      continue;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  return { limit, dryRun, rateLimitMs, timeoutMs };
}

async function main(): Promise<void> {
  const opts = parsePlacspPdfArgs(process.argv.slice(2));
  const config = loadConfig();
  const db = createDb(config);
  try {
    const result = await enrichPlacspPdfs(db, opts);
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'placsp pdf enrichment complete',
        dryRun: opts.dryRun,
        limit: opts.limit,
        ...result,
      }),
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1] && /placsp-pdf-cli\.(ts|js)$/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'placsp pdf enrichment failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    process.exit(1);
  });
}
