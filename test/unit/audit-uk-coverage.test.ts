// TED returns no UK rows after Brexit. Public copy must not claim UK coverage.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { interpretResearchTopic } from '../../src/domain/research-topic.js';
import { registerWeb } from '../../src/web/pages.js';
import { buildServer } from '../../src/api/server.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

const UK_CLAIM = /\bUK coverage\b|\bcovers the UK\b|\bUK buyers\b|\bincluding the UK\b|\bUnited Kingdom coverage\b/i;

describe('UK is not claimed as covered', () => {
  it('does not treat the United Kingdom as a live research region', () => {
    expect(interpretResearchTopic('software tenders United Kingdom').region).not.toBe('UK');
    expect(interpretResearchTopic('licitaciones Reino Unido').region).not.toBe('UK');
  });

  it('marks UK unsupported on discovery surfaces and does not advertise UK coverage', async () => {
    const db = await makeTestDb();
    const web = Fastify({ logger: false });
    registerWeb(web, makeTestConfig(), db);
    const api = await buildServer(makeTestConfig(), db);
    const pages = await Promise.all([
      web.inject({ method: 'GET', url: '/' }),
      web.inject({ method: 'GET', url: '/es' }),
      web.inject({ method: 'GET', url: '/docs' }),
      web.inject({ method: 'GET', url: '/llms.txt' }),
      web.inject({ method: 'GET', url: '/llms-full.txt' }),
      web.inject({ method: 'GET', url: '/about' }),
      web.inject({ method: 'GET', url: '/methodology' }),
      api.inject({ method: 'GET', url: '/openapi.json' }),
    ]);
    for (const res of pages) {
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toMatch(UK_CLAIM);
    }
    const llms = pages[3].body;
    const openapi = pages[7].body;
    expect(llms).toMatch(/United Kingdom is not covered/i);
    expect(openapi).toMatch(/United Kingdom is not covered/i);
    await web.close();
    await api.close();
    await db.end();
  });
});
