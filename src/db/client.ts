import pg from 'pg';
import type { AppConfig } from '../config.js';

const { Pool } = pg;

export type Db = pg.Pool;

export interface CreateDbOptions {
  /**
   * Use the admin connection (DATABASE_URL / PG* parts) even when
   * APP_DATABASE_URL is set. Migrations and DDL must run as the admin role;
   * the low-privilege licita_app role has no DDL rights.
   */
  admin?: boolean;
  /** Pool size. Health checks use a dedicated one-connection pool. */
  max?: number;
}

/**
 * App pool. Uses APP_DATABASE_URL (low-privilege role) when set, falling back
 * to DATABASE_URL / PG* parts. Pass { admin: true } for migrations.
 */
export function createDb(config: AppConfig, opts: CreateDbOptions = {}): Db {
  const connectionString = opts.admin
    ? config.databaseUrl
    : (config.appDatabaseUrl ?? config.databaseUrl);
  const max = opts.max ?? 10;
  const pool = new Pool(connectionString ? { connectionString, max } : { ...config.pg, max });
  pool.on('error', (err) => {
    console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', error: String(err) }));
  });
  // The pool listens for errors only on idle clients. Without this listener, a
  // connection lost while a client is checked out (a database restart during a
  // transaction) would crash the process. The running query still rejects.
  pool.on('connect', (client) => {
    client.on('error', () => {});
  });
  return pool;
}

/**
 * Run fn in one transaction: everything it writes through tx is committed
 * together, or nothing is when it throws.
 */
export async function withTransaction<T>(db: Db, fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  let broken = false;
  try {
    await tx.query('BEGIN');
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await tx.query('ROLLBACK');
    } catch {
      // The connection is unusable: drop it instead of returning it to the pool.
      broken = true;
    }
    throw err;
  } finally {
    tx.release(broken);
  }
}
