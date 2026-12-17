// The homepage no longer mounts a separate live evidence card. Proof lives in
// #renovaciones (rich empty state + historical TED anatomy). #demo-sample stays
// in the DOM for contract needles but remains hidden/idle.

import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import Fastify from 'fastify';
import { registerWeb } from '../../src/web/pages.js';
import { makeTestConfig } from './testconfig.js';

async function homeHtml(): Promise<string> {
  const app = Fastify({ logger: false });
  registerWeb(app, makeTestConfig());
  const res = await app.inject({ method: 'GET', url: '/' });
  await app.close();
  return res.body;
}

describe('homepage live sample card', () => {
  it('keeps #demo-sample hidden and puts the rich empty proof in #renovaciones', async () => {
    const html = await homeHtml();
    const dom = new JSDOM(html);
    const sample = dom.window.document.getElementById('demo-sample');
    expect(sample).not.toBeNull();
    expect(sample?.hasAttribute('hidden')).toBe(true);
    expect(sample?.dataset.state).toBe('idle');

    const renewal = dom.window.document.getElementById('renewal-table');
    expect(renewal?.textContent).toMatch(/no software or IT renewal signals|No rows were invented/i);
    expect(renewal?.textContent).toContain('618052-2024');
    expect(renewal?.textContent).toContain('ted.europa.eu');
    expect(renewal?.querySelector('.live-dot--neutral')).not.toBeNull();
    dom.window.close();
  });

  it('still ships the demo boot helper for non-home surfaces without auto-running it when sample is hidden', async () => {
    const html = await homeHtml();
    expect(html).toContain('function bootDemoSample');
    expect(html).toContain("if(sample&&!sample.hidden)bootDemoSample(sample)");
  });
});
