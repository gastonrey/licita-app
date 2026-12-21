// GET /health database probe.
//
// Production /health previously raced SELECT 1 against a 1s timeout on the
// shared app pool (max 10). Concurrent /v1/radar/preview work fills that pool
// for several seconds, so health timed out with 503 {"status":"degraded","db":"down"}
// while radar still returned data. Probe a dedicated connection with a longer
// budget so a busy request pool is not reported as a down database.

import type { Db } from '../db/client.js';

export const HEALTH_QUERY_TIMEOUT_MS = 5000;

export async function pingDatabase(db: Db, timeoutMs = HEALTH_QUERY_TIMEOUT_MS): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      db.query('SELECT 1'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('db health check timed out')), timeoutMs);
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
