import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { resolveSources } from '../../src/ingest/cli.js';
import { NATIONAL_SOURCE_CODES } from '../../src/ingest/national/sources.js';
import { makeTestConfig } from './testconfig.js';

const ENVS = ['NATIONAL_ENABLED', 'NATIONAL_SCHEDULE', 'NATIONAL_LOOKBACK_DAYS', 'NATIONAL_DELAY_MS'];
const saved = Object.fromEntries(ENVS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of ENVS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('loadConfig national envs', () => {
  it('defaults national ingest off', () => {
    for (const k of ENVS) delete process.env[k];
    expect(loadConfig().national).toEqual({
      enabled: false,
      schedule: false,
      lookbackDays: 14,
      delayMs: 500,
    });
  });

  it('parses NATIONAL_* envs', () => {
    process.env.NATIONAL_ENABLED = 'true';
    process.env.NATIONAL_SCHEDULE = 'true';
    process.env.NATIONAL_LOOKBACK_DAYS = '30';
    process.env.NATIONAL_DELAY_MS = '800';
    expect(loadConfig().national).toEqual({
      enabled: true,
      schedule: true,
      lookbackDays: 30,
      delayMs: 800,
    });
  });
});

describe('resolveSources national', () => {
  it('includes every indexed national source in --source all', () => {
    expect(resolveSources(makeTestConfig(), 'all')).toEqual([
      'ted',
      'ted-contracts',
      'placsp',
      ...NATIONAL_SOURCE_CODES,
    ]);
  });

  it('accepts a single national source code', () => {
    expect(resolveSources(makeTestConfig(), 'de')).toEqual(['de']);
  });

  it('scheduler adds national sources only when enabled and scheduled', () => {
    const off = makeTestConfig({
      national: { enabled: true, schedule: false, lookbackDays: 14, delayMs: 500 },
    });
    expect(resolveSources(off, undefined)).toEqual(['ted', 'ted-contracts']);
    const on = makeTestConfig({
      national: { enabled: true, schedule: true, lookbackDays: 14, delayMs: 500 },
    });
    expect(resolveSources(on, undefined)).toEqual(['ted', 'ted-contracts', ...NATIONAL_SOURCE_CODES]);
  });
});
