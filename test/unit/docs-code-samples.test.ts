// The code samples in /docs must show every placeholder, and long inline code
// must wrap instead of widening the page on a phone.

import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

describe('/docs code samples', () => {
  it('shows the API key placeholder in the curl and MCP samples', async () => {
    const app = Fastify();
    await registerWeb(app, makeTestConfig());
    const res = await app.inject({ method: 'GET', url: '/docs' });
    await app.close();

    const samples = [...new JSDOM(res.body).window.document.querySelectorAll('pre')];
    expect(samples).toHaveLength(2);
    const [curl, mcp] = samples.map((pre) => pre.textContent ?? '');
    expect(curl!.match(/x-client-key: lct_<your key>"/g)).toHaveLength(2);
    expect(mcp!.match(/"client_key":"lct_<your key>"/g)).toHaveLength(2);
    expect(samples.every((pre) => pre.children.length === 0)).toBe(true);
  });

  it('points the curl samples at the public URL', async () => {
    const app = Fastify();
    await registerWeb(app, { ...makeTestConfig(), baseUrl: 'https://tenders.example' });
    const body = (await app.inject({ method: 'GET', url: '/docs' })).body;
    await app.close();
    const curl = new JSDOM(body).window.document.querySelector('pre')!.textContent ?? '';
    expect(curl.match(/https:\/\/tenders\.example\/v1\//g)).toHaveLength(3);
    expect(curl).not.toContain('localhost');
  });

  it('lets long inline code wrap', async () => {
    const app = Fastify();
    await registerWeb(app, makeTestConfig());
    const css = (await app.inject({ method: 'GET', url: '/styles.css' })).body;
    await app.close();
    expect(css).toMatch(/code, \.mono \{[^}]*overflow-wrap: anywhere;/);
  });
});
