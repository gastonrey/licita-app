// npm run recompute:signals
// Dev: tsx + src. Prod image: compiled CLI only (no tsx, no src).

import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const src = 'src/forecast/recompute-cli.ts';
const compiled = 'dist/src/forecast/recompute-cli.js';
const tsxCli = 'node_modules/tsx/dist/cli.mjs';

const result =
  existsSync(src) && existsSync(tsxCli)
    ? spawnSync(process.execPath, [tsxCli, src], { stdio: 'inherit' })
    : spawnSync(process.execPath, [compiled], { stdio: 'inherit' });

process.exit(result.status ?? 1);
