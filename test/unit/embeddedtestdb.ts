// Embedded PostgreSQL helper for unit tests that exercise real SQL (window
// functions, left(), generated columns) which pg-mem cannot run.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { createDb, type Db } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';
import { makeTestConfig } from './testconfig.js';

export interface EmbeddedTestDb {
  db: Db;
  stop: () => Promise<void>;
}

/** Boot a throwaway PostgreSQL with every migration applied. Use a port no
 *  other test file uses: unit files may run in parallel. */
export async function startEmbeddedTestDb(port: number, prefix = 'licita-emb-'): Promise<EmbeddedTestDb> {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const pg = new EmbeddedPostgres({
    databaseDir: join(dir, 'pg'),
    user: 'licita',
    password: 'licita',
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('licita');
  const db = createDb(makeTestConfig({ databaseUrl: `postgres://licita:licita@127.0.0.1:${port}/licita` }));
  await runMigrations(db);
  const stop = async (): Promise<void> => {
    try {
      await db.end();
    } catch {
      /* pool already closed */
    }
    try {
      await pg.stop();
    } catch {
      /* already stopped */
    }
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  };
  return { db, stop };
}
