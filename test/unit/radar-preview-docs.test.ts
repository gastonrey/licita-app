// Production-readiness QA 2026-12-29: the radar preview/list `min_confidence`
// filter (default medium) is accepted by the routes and must be documented in
// the machine-readable and human discovery surfaces (OpenAPI, llms.txt, /docs).

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { buildServer } from '../../src/api/server.js';
import { registerWeb } from '../../src/web/pages.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

describe('radar min_confidence documentation', () => {
  it('lists min_confidence (default medium) for preview and list in OpenAPI, llms.txt and /docs', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig(), db);
    const web = Fastify({ logger: false });
    registerWeb(web, makeTestConfig(), db);
    try {
      const spec = (await app.inject({ method: 'GET', url: '/openapi.json' })).json() as {
        paths: Record<
          string,
          { get: { parameters: Array<{ name: string; schema?: { enum?: string[]; default?: unknown } }> } }
        >;
      };
      for (const path of ['/v1/radar/preview', '/v1/radar/list']) {
        const params = spec.paths[path].get.parameters;
        const param = params.find((p) => p.name === 'min_confidence');
        expect(param, path).toBeDefined();
        expect(param!.schema, path).toMatchObject({ enum: ['low', 'medium', 'high'], default: 'medium' });
      }

      const llms = (await web.inject({ method: 'GET', url: '/llms.txt' })).body;
      expect(llms).toMatch(/min_confidence=low\|medium\|high/);
      expect(llms).toMatch(/default medium/);

      const docs = (await web.inject({ method: 'GET', url: '/docs' })).body;
      expect(docs).toMatch(/min_confidence=low\|medium\|high/);
      expect(docs).toMatch(/default <code>medium<\/code>/);

      // Discovery documents must not point agents at hub routes that 302 home.
      const full = (await web.inject({ method: 'GET', url: '/llms-full.txt' })).body;
      for (const dead of ['/radar', '/use-cases', '/data', '/developers']) {
        expect(full).not.toMatch(new RegExp(`eutendersai\\.com${dead}\\b`));
      }
      expect(full).toContain('/use-cases/tender-intelligence');
      expect(full).toContain('/data/eu');
      expect(full).toContain('/data/spain');
    } finally {
      await app.close();
      await web.close();
      await db.end();
      resetPayments();
    }
  });
});
