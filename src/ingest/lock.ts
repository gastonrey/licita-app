// Marks a running ingest with a PostgreSQL advisory lock, so a deploy can see
// it and wait (scripts/wait-for-ingest.sh). The lock belongs to the connection:
// if the process dies, PostgreSQL releases it and no stale mark is left.

import pg from 'pg';
import type { Db } from '../db/client.js';

/** Same pair as the query in scripts/wait-for-ingest.sh. */
const LOCK_KEYS = [4277, 1];

/**
 * Run fn while holding the lock. It is shared, so ingests never block each
 * other, and a failure to take it is logged but never stops the ingest.
 *
 * It uses its own connection, not one from the pool: a checked-out client would
 * make db.end() wait for the whole ingest on shutdown.
 */
export async function withIngestLock<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  const client = new pg.Client({ ...db.options, password: db.options.password, keepAlive: true });
  const warn = (err: unknown): void =>
    console.log(
      JSON.stringify({ ts: new Date().toISOString(), level: 'warn', msg: 'ingest lock unavailable', error: String(err) }),
    );
  // Without a listener, losing this connection would crash the process.
  client.on('error', warn);
  let held = false;
  try {
    await client.connect();
    await client.query('SELECT pg_advisory_lock_shared($1::int, $2::int)', LOCK_KEYS);
    held = true;
  } catch (err) {
    warn(err);
  }
  try {
    return await fn();
  } finally {
    if (held) await client.query('SELECT pg_advisory_unlock_shared($1::int, $2::int)', LOCK_KEYS).catch(() => {});
    await client.end().catch(() => {});
  }
}
