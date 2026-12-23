// Agents read /docs and /llms.txt before calling the radar, so both must state
// what the list covers, what it leaves out, and how to read extensions.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

describe('radar rules in the agent-facing docs', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    await registerWeb(app, makeTestConfig());
  });
  afterAll(() => app.close());

  it.each(['/docs', '/llms.txt'])('%s states the window, the exclusions and the extension fields', async (url) => {
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(200);
    const text = res.body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

    expect(text).toContain('GET /v1/radar/preview');
    expect(text).toContain('GET /v1/radar/list');
    expect(text).toContain('6 to 12 months');
    expect(text).toContain('window_months=6');
    expect(text).toContain('one row per procedure');
    expect(text).toContain('EUR 15,000');
    expect(text).toContain('shorter than 6 months');
    expect(text).toMatch(/unknown amounts, other currencies and unknown lengths stay/i);
    expect(text).toContain('contract.end_date_kind');
    expect(text).toContain('contract.extension');
    expect(text).toContain('latest_end_date');
    expect(text).toMatch(/null means the source did not report it/i);
    expect(text).toContain('Extensions do not change which contracts are listed');
  });
});
