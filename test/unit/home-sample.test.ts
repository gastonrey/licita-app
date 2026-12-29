import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import Fastify from 'fastify';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

async function homeHtml(url: string): Promise<string> {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig());
  const res = await app.inject({ method: 'GET', url });
  await app.close();
  return res.body;
}

describe('homepage early-access preview', () => {
  it('renders the locked EUR preview on / and /es instead of the old live sample card', async () => {
    for (const url of ['/', '/es']) {
      const html = await homeHtml(url);
      const dom = new JSDOM(html);
      expect(dom.window.document.body.classList.contains('early-access-landing')).toBe(true);
      expect(dom.window.document.getElementById('demo-sample')).toBeNull();
      const rows = dom.window.document.querySelectorAll('.ea-table tbody tr');
      expect(rows.length).toBeGreaterThanOrEqual(5);
      expect(dom.window.document.querySelector('.ea-locked-cell')).not.toBeNull();
      dom.window.close();
    }
  });

  it('posts the early-access form to the existing demo request endpoint', async () => {
    for (const url of ['/', '/es']) {
      const html = await homeHtml(url);
      expect(html).toContain('/v1/demo/request?source=early-access');
      expect(html).toContain('id="early-access-form"');
    }
  });
});
