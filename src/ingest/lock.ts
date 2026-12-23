// Marks a running ingest with a PostgreSQL advisory lock, so a deploy can see
// it and wait (scripts/wait-for-ingest.sh). The lock belongs to the connection:
// if the process dies, PostgreSQL releases it and no stale mark is left.

import type { PoolClient } from 'pg';
import type { Db } from '../db/client.js';

/** Same pair as the query in scripts/wait-for-ingest.sh. */
const LOCK_KEYS = [4277, 1];

/**
 * Run fn while holding the lock. It is shared, so ingests never block each
 * other, and a failure to take it is logged but never stops the ingest.
 */
export async function withIngestLock<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query('SELECT pg_advisory_lock_shared($1::int, $2::int)', LOCK_KEYS);
  } catch (err) {
    console.log(
      JSON.stringify({ ts: new Date().toISOString(), level: 'warn', msg: 'ingest lock unavailable', error: String(err) }),
    );
  }
  try {
    return await fn();
  } finally {
    if (client) {
      await client.query('SELECT pg_advisory_unlock_shared($1::int, $2::int)', LOCK_KEYS).catch(() => {});
      // Close the connection too: that releases the lock if the unlock failed.
      client.release(true);
    }
  }
}
