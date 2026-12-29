// Standalone CLI to recompute forecast_signals without re-ingesting sources.
//
//   npm run recompute:signals
//   node dist/src/forecast/recompute-cli.js
// The npm script uses tsx in development and the compiled CLI in the prod image.

import { loadConfig } from '../config.js';
import { createDb } from '../db/client.js';
import { recomputeSignals } from './signals.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = createDb(config);
  try {
    const result = await recomputeSignals(db);
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'forecast signals recomputed',
        ...result,
      }),
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1] && /recompute-cli\.(ts|js)$/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'forecast signals recompute failed',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    process.exit(1);
  });
}
