// Production images ship compiled JS and omit tsx/src. The npm script must
// still recompute signals there.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  scripts: Record<string, string>;
};

describe('recompute:signals npm script', () => {
  it('can run the compiled CLI when tsx and src are absent', () => {
    const script = pkg.scripts['recompute:signals'];
    expect(script).toBe('node scripts/recompute-signals.mjs');
    const runner = readFileSync(new URL('../../scripts/recompute-signals.mjs', import.meta.url), 'utf8');
    expect(runner).toMatch(/dist\/src\/forecast\/recompute-cli\.js/);
    const dockerfile = readFileSync(new URL('../../Dockerfile', import.meta.url), 'utf8');
    expect(dockerfile).toMatch(/scripts\/recompute-signals\.mjs/);
  });
});
