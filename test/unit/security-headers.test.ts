// Production-readiness QA 2026-12-29: baseline security headers on every
// response (HTML pages, API JSON, errors) and the CSP allowances the site
// actually needs (Google Fonts, inline scripts/styles, consent-gated pixels).

import { describe, expect, it } from 'vitest';
import { buildServer } from '../../src/api/server.js';
import { resetPayments } from '../../src/pay/middleware.js';
import { makeTestConfig } from './testconfig.js';
import { makeTestDb } from './testdb.js';

describe('security headers', () => {
  it('sets HSTS, nosniff, frame, referrer, permissions and CSP on HTML and API responses', async () => {
    const db = await makeTestDb();
    const app = await buildServer(makeTestConfig(), db);
    try {
      for (const url of ['/', '/docs', '/health', '/v1/pricing', '/does-not-exist']) {
        const res = await app.inject({ method: 'GET', url });
        expect(res.headers['strict-transport-security'], url).toBe('max-age=31536000; includeSubDomains');
        expect(res.headers['x-content-type-options'], url).toBe('nosniff');
        expect(res.headers['x-frame-options'], url).toBe('DENY');
        expect(res.headers['referrer-policy'], url).toBe('strict-origin-when-cross-origin');
        expect(String(res.headers['permissions-policy']), url).toContain('camera=()');
        const csp = String(res.headers['content-security-policy']);
        expect(csp, url).toContain("default-src 'self'");
        expect(csp, url).toContain("frame-ancestors 'none'");
        expect(csp, url).toContain("script-src 'self' 'unsafe-inline'");
        expect(csp, url).toContain('https://fonts.googleapis.com');
        expect(csp, url).toContain('https://fonts.gstatic.com');
        expect(csp, url).toContain('https://connect.facebook.net');
      }
    } finally {
      await app.close();
      await db.end();
      resetPayments();
    }
  });
});
