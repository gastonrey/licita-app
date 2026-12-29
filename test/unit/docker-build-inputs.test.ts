// Production Docker copies src and scripts, not test. Scripts compiled by
// `npx tsc -p tsconfig.json` must not import from test/.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const scriptsDir = new URL('../../scripts', import.meta.url);

describe('production Docker TypeScript inputs', () => {
  it('does not let compiled scripts import from test/', () => {
    const files = readdirSync(scriptsDir).filter((name) => name.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const src = readFileSync(join(scriptsDir.pathname, name), 'utf8');
      expect(src, name).not.toMatch(/from ['"]\.\.\/test\//);
      expect(src, name).not.toMatch(/from ['"]\.\.\/\.\.\/test\//);
    }
  });
});
