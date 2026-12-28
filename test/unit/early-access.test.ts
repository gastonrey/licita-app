import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import Fastify from 'fastify';
import { JSDOM } from 'jsdom';
import { registerWeb } from '../../src/web/pages.js';
import { EARLY_ACCESS_CSS, EARLY_ACCESS_MEDIA } from '../../src/web/early-access.js';
import { buildServer } from '../../src/api/server.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

describe('early access landing (/) and media routes', () => {
  it('renders the dark early-access landing at / with form, scarcity line, video, and blurred EUR table', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());

    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);

    const dom = new JSDOM(res.body);
    const doc = dom.window.document;

    expect(doc.body.classList.contains('early-access-landing')).toBe(true);
    expect(doc.querySelector('h1')?.textContent).toContain("Your competitors’ EU public IT contracts are expiring");
    expect(doc.querySelector('h1')?.textContent).toContain('See them before the tender drops.');

    // 1-step Early Access form
    const form = doc.getElementById('early-access-form') as HTMLFormElement | null;
    expect(form).not.toBeNull();
    expect(form?.getAttribute('action')).toBe('/v1/demo/request?source=early-access');
    expect(form?.querySelector('input[name="email"][required]')).not.toBeNull();
    const regionValues = [...(form?.querySelectorAll('select[name="region"] option') ?? [])].map((o) =>
      o.getAttribute('value'),
    );
    expect(regionValues).toEqual(expect.arrayContaining(['', 'ES', 'DE', 'FR', 'NL', 'PT']));
    const cpvValues = [...(form?.querySelectorAll('select[name="cpv"] option') ?? [])].map((o) =>
      o.getAttribute('value'),
    );
    expect(cpvValues).toEqual(expect.arrayContaining(['', '48', '72']));
    expect(form?.querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Start 14-day free trial');

    // Sober B2B scarcity line
    expect(doc.querySelector('.ea-scarcity')?.textContent).toContain('No credit card required');

    // Embedded video + poster
    const video = doc.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.hasAttribute('autoplay')).toBe(true);
    expect(video?.hasAttribute('muted')).toBe(true);
    expect(video?.hasAttribute('playsinline')).toBe(true);
    expect(video?.getAttribute('preload')).toBe('metadata');
    expect(video?.getAttribute('poster')).toBe(EARLY_ACCESS_MEDIA.posterUrl);
    expect(video?.querySelector('source')?.getAttribute('src')).toBe(EARLY_ACCESS_MEDIA.videoUrl);

    // Diverse EUR preview table with blurred incumbents
    const rows = [...doc.querySelectorAll('.ea-table tbody tr')];
    expect(rows.length).toBeGreaterThanOrEqual(5);
    const countries = new Set(rows.map((r) => r.querySelector('.ea-country')?.textContent?.trim()));
    expect(countries.size).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      expect(row.querySelector('.ea-value')?.textContent).toContain('€');
      expect(row.querySelector('.ea-blurred')).not.toBeNull();
      expect(row.querySelector('.ea-lock-badge')?.textContent).toContain('14-day trial');
    }

    // Hygiene: disclaimer must not repeat multiple times on /
    const disclaimerMatches = res.body.match(/Renewal radar for software and IT/gi) ?? [];
    expect(disclaimerMatches.length).toBeLessThanOrEqual(1);

    dom.window.close();
    await app.close();
  });

  it('serves the MP4 video with Range (206 Partial Content), Cache-Control, and poster PNG', async () => {
    const app = Fastify({ logger: false });
    registerWeb(app, makeTestConfig());

    const full = await app.inject({ method: 'GET', url: EARLY_ACCESS_MEDIA.videoUrl });
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toBe('video/mp4');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['cache-control']).toContain('public');

    const partial = await app.inject({
      method: 'GET',
      url: EARLY_ACCESS_MEDIA.videoUrl,
      headers: { range: 'bytes=0-1023' },
    });
    expect(partial.statusCode).toBe(206);
    expect(partial.headers['content-type']).toBe('video/mp4');
    expect(partial.headers['content-range']).toMatch(/^bytes 0-1023\/\d+$/);
    expect(partial.rawPayload.length).toBe(1024);

    const badRange = await app.inject({
      method: 'GET',
      url: EARLY_ACCESS_MEDIA.videoUrl,
      headers: { range: 'bytes=999999999-9999999999' },
    });
    expect(badRange.statusCode).toBe(416);

    const poster = await app.inject({ method: 'GET', url: EARLY_ACCESS_MEDIA.posterUrl });
    expect(poster.statusCode).toBe(200);
    expect(poster.headers['content-type']).toBe('image/png');
    expect(poster.headers['cache-control']).toContain('public');

    await app.close();
  });

  it('accepts ES region in POST /v1/demo/request?source=early-access and keeps /es intact', async () => {
    const db = await makeTestDb();
    await db.query(readFileSync(new URL('../../migrations/007_demo_requests.sql', import.meta.url), 'utf8'));
    const config = makeTestConfig({ operatorKey: 'ea-key' });
    const app = await buildServer(config, db);
    registerWeb(app, config, db);

    const post = await app.inject({
      method: 'POST',
      url: '/v1/demo/request?source=early-access',
      payload: { email: 'lead@acme.eu', region: 'ES', cpv: '72', locale: 'en' },
    });
    expect(post.statusCode).toBe(201);
    expect(post.json().data).toMatchObject({ email: 'lead@acme.eu', channel: 'early-access' });

    const es = await app.inject({ method: 'GET', url: '/es' });
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('early-access-landing');
    expect(es.body).toContain('<html lang="es">');
    expect(es.body).toContain('Empezar trial gratis de 14 días');
    expect(es.body).toContain('Adjudicatario actual');
    expect(es.body).toContain('class="lang-switch"');

    await app.close();
    await db.end();
  });

  it('wires 14-day free trial (/v1/trial + 404 fallback), medium/high confidence badges, PDF provenance, and zero white buttons', async () => {
    const config = makeTestConfig();
    const app = await buildServer(config);
    registerWeb(app, config);

    const en = await app.inject({ method: 'GET', url: '/' });
    expect(en.statusCode).toBe(200);
    expect(en.body).toContain('data-trial-endpoint="/v1/trial"');
    expect(en.body).toContain('fetch("/v1/trial"');
    expect(en.body).toContain('res.status === 404');
    expect(en.body).toContain('/v1/demo/request?source=early-access');
    expect(en.body).toContain('/v1/radar/preview?limit=6');
    expect(en.body).toContain('ea-conf-high');
    expect(en.body).toContain('ea-conf-medium');
    expect(en.body).toContain('ea-quote');
    expect(en.body).toContain('ea-quote-src');
    expect(en.body).toContain('ea-trial-result');

    const es = await app.inject({ method: 'GET', url: '/es' });
    expect(es.statusCode).toBe(200);
    expect(es.body).toContain('Empezar trial gratis de 14 días');
    expect(es.body).toContain('Trial gratis 14 días');
    expect(es.body).toContain('Cláusula PDF verificada');

    expect(EARLY_ACCESS_CSS).not.toMatch(/background(?:-color)?\s*:\s*(?:#fff(?:fff)?|white)\b/i);

    await app.close();
  });
});
