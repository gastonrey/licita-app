// A deploy restarts the app container, which kills a running ingest. The ingest
// holds a PostgreSQL advisory lock and scripts/wait-for-ingest.sh waits for it.

import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/db/client.js';
import { runIngestOnce } from '../../src/ingest/cli.js';
import { withIngestLock } from '../../src/ingest/lock.js';
import { startEmbeddedTestDb, type EmbeddedTestDb } from './embeddedtestdb.js';
import { makeTestConfig } from './testconfig.js';

const SCRIPT = join(process.cwd(), 'scripts/wait-for-ingest.sh');
const PORT = 55481;

describe('ingest lock (PostgreSQL)', () => {
  let pg: EmbeddedTestDb;
  // The exact query the deploy runs.
  const sql = /SQL="([^"]+)"/.exec(readFileSync(SCRIPT, 'utf8'))?.[1] ?? '';
  const running = async (db: Db): Promise<number> => Number(Object.values((await db.query(sql)).rows[0])[0]);

  beforeAll(async () => {
    pg = await startEmbeddedTestDb(PORT, 'licita-guard-');
  }, 120_000);
  afterAll(async () => {
    if (pg) await pg.stop();
  }, 30_000);

  it('is visible to the deploy query while held, by every concurrent run, and released on failure', async () => {
    expect(await running(pg.db)).toBe(0);
    await withIngestLock(pg.db, () =>
      withIngestLock(pg.db, async () => {
        expect(await running(pg.db)).toBe(2);
      }),
    );
    expect(await running(pg.db)).toBe(0);
    await expect(withIngestLock(pg.db, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(await running(pg.db)).toBe(0);
  });

  it('covers a real ingest run from harvest to the end', async () => {
    const seen: number[] = [];
    const config = makeTestConfig({ databaseUrl: `postgres://licita:licita@127.0.0.1:${PORT}/licita` });
    config.placsp.enabled = true;
    await runIngestOnce(config, pg.db, {
      source: 'placsp',
      maxNotices: 1,
      fetchFn: async () => {
        seen.push(await running(pg.db));
        return new Response('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>', { status: 200 });
      },
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([1]));
    expect(await running(pg.db)).toBe(0);
  }, 30_000);

  it('does not hold up a shutdown: the pool closes while an ingest is still running', async () => {
    const pool = createDb(makeTestConfig({ databaseUrl: `postgres://licita:licita@127.0.0.1:${PORT}/licita` }));
    await withIngestLock(pool, async () => {
      await pool.end();
      expect(await running(pg.db)).toBe(1);
    });
    expect(await running(pg.db)).toBe(0);
  }, 5_000);

  it('never blocks an ingest when the lock cannot be taken', async () => {
    const broken = { options: { host: '127.0.0.1', port: 1 } } as unknown as Db;
    expect(await withIngestLock(broken, async () => 'ran')).toBe('ran');
  });
});

describe('wait-for-ingest.sh', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'licita-wait-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** Fake ssh answers one line of `answers` per call ("fail" exits 255; the last repeats). */
  function run(answers: string[], env: Record<string, string> = {}): { code: number | null; out: string; calls: number } {
    writeFileSync(join(dir, 'answers'), `${answers.join('\n')}\n`);
    writeFileSync(
      join(dir, 'ssh'),
      `#!/bin/sh
cat >/dev/null
echo x >> "${dir}/calls"
n=$(wc -l < "${dir}/calls"); t=$(wc -l < "${dir}/answers")
[ "$n" -gt "$t" ] && n=$t
a=$(sed -n "$((n))p" "${dir}/answers")
[ "$a" = fail ] && exit 255
echo "$a"
`,
    );
    chmodSync(join(dir, 'ssh'), 0o755);
    const res = spawnSync('bash', [SCRIPT], {
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        VM_USER: 'u', VM_HOST: 'h', VM_BASE_DIR: '/x',
        POLL_SECONDS: '0', NOW_UTC: '12:00', ...env,
      },
    });
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').length;
    return { code: res.status, out: res.stdout + res.stderr, calls };
  }

  it('continues at once when no ingest runs', () => {
    expect(run(['0'])).toMatchObject({ code: 0, calls: 1 });
  });

  it('waits until the ingest ends', () => {
    const r = run(['1', '1', '0']);
    expect(r).toMatchObject({ code: 0, calls: 3 });
    expect(r.out).toContain('An ingest is running');
  });

  it('stops the deploy, and says how to force it, when the ingest outlasts the limit', () => {
    const r = run(['1'], { MAX_WAIT_SECONDS: '0' });
    expect(r.code).toBe(1);
    expect(r.out).toContain('force');
  });

  it('retries a failed check, but never reads repeated failures as "no ingest"', () => {
    expect(run(['fail', '0'])).toMatchObject({ code: 0, calls: 2 });
    expect(run(['fail'])).toMatchObject({ code: 1 });
    rmSync(join(dir, 'calls'));
    expect(run(['garbage'])).toMatchObject({ code: 1 });
  });

  it('holds just before the daily start, so the restart does not skip that day', () => {
    for (const NOW_UTC of ['03:45', '04:01']) {
      const r = run(['0'], { NOW_UTC, MAX_WAIT_SECONDS: '0' });
      expect(r.code, NOW_UTC).toBe(1);
      expect(r.out).toContain('about to start');
    }
    for (const NOW_UTC of ['03:44', '04:02', '08:09']) {
      expect(run(['0'], { NOW_UTC }).code, NOW_UTC).toBe(0);
    }
  });
});

describe('deploy workflow', () => {
  const yml = readFileSync('.github/workflows/deploy.yml', 'utf8');
  it('waits before touching the VM and can be forced by hand', () => {
    const guard = yml.indexOf('scripts/wait-for-ingest.sh');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(yml.indexOf('rsync -az'));
    expect(yml).toContain('if: ${{ !inputs.force }}');
  });
});
