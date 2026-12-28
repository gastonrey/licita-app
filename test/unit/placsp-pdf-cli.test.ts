// Unit tests for placsp-pdf-cli flag parsing.
import { describe, expect, it } from 'vitest';
import { parsePlacspPdfArgs } from '../../src/ingest/placsp-pdf-cli.js';
import { DEFAULT_FETCH_TIMEOUT_MS, DEFAULT_RATE_LIMIT_MS } from '../../src/ingest/placsp-pdf.js';

describe('parsePlacspPdfArgs', () => {
  it('returns sensible defaults when called with no flags', () => {
    expect(parsePlacspPdfArgs([])).toEqual({
      limit: 50,
      dryRun: false,
      rateLimitMs: DEFAULT_RATE_LIMIT_MS,
      timeoutMs: DEFAULT_FETCH_TIMEOUT_MS,
    });
  });

  it('parses --dry-run and --limit=<N> / --limit <N>', () => {
    expect(parsePlacspPdfArgs(['--dry-run', '--limit=25'])).toMatchObject({
      dryRun: true,
      limit: 25,
    });
    expect(parsePlacspPdfArgs(['--limit', '100', '--rate-limit-ms=0', '--timeout-ms=5000'])).toEqual({
      dryRun: false,
      limit: 100,
      rateLimitMs: 0,
      timeoutMs: 5000,
    });
  });

  it('ignores standalone -- separator', () => {
    expect(parsePlacspPdfArgs(['--', '--dry-run', '--limit=10'])).toMatchObject({
      dryRun: true,
      limit: 10,
    });
  });

  it('rejects invalid numeric flags and unknown flags', () => {
    expect(() => parsePlacspPdfArgs(['--limit=0'])).toThrow(/Invalid --limit/);
    expect(() => parsePlacspPdfArgs(['--limit=-5'])).toThrow(/Invalid --limit/);
    expect(() => parsePlacspPdfArgs(['--limit=abc'])).toThrow(/Invalid --limit/);
    expect(() => parsePlacspPdfArgs(['--limit'])).toThrow(/Missing value for --limit/);
    expect(() => parsePlacspPdfArgs(['--timeout-ms=0'])).toThrow(/Invalid --timeout-ms/);
    expect(() => parsePlacspPdfArgs(['--unknown'])).toThrow(/Unknown flag/);
  });
});
