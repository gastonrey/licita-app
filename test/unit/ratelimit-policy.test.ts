import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../src/api/ratelimit.js';
import {
  DEMO_HOUR_LIMIT,
  RATE_LIMIT_CLASSES,
  classifyRateLimit,
  parseDenyIps,
  rateLimitIdentityKey,
} from '../../src/api/ratelimit-policy.js';

const hash24 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 24);

describe('rate-limit policy classification (P1)', () => {
  it('uses documented capacities: demo 5, mcp 30, free 20, default 60', () => {
    expect(RATE_LIMIT_CLASSES.demo.capacity).toBe(5);
    expect(RATE_LIMIT_CLASSES.mcp.capacity).toBe(30);
    expect(RATE_LIMIT_CLASSES.free.capacity).toBe(20);
    expect(RATE_LIMIT_CLASSES.default.capacity).toBe(60);
    expect(DEMO_HOUR_LIMIT.capacity).toBe(20);
  });

  it('classifies demo capture, mcp, free samples, and paid/default paths', () => {
    expect(classifyRateLimit('POST', '/v1/demo/request')).toBe('demo');
    expect(classifyRateLimit('POST', '/v1/demo/request?source=homepage')).toBe('demo');
    expect(classifyRateLimit('GET', '/mcp')).toBe('mcp');
    expect(classifyRateLimit('POST', '/mcp')).toBe('mcp');
    expect(classifyRateLimit('POST', '/mcp/')).toBe('mcp');
    expect(classifyRateLimit('GET', '/v1/demo')).toBe('free');
    expect(classifyRateLimit('GET', '/v1/radar/preview')).toBe('free');
    expect(classifyRateLimit('GET', '/v1/pricing')).toBe('default');
    expect(classifyRateLimit('GET', '/v1/search')).toBe('default');
    expect(classifyRateLimit('GET', '/v1/stats')).toBe('default');
    expect(classifyRateLimit('GET', '/health')).toBe('default');
    expect(classifyRateLimit('GET', '/v1/demo/request')).toBe('default');
  });
});

describe('rate-limit identity key (P1)', () => {
  it('prefers X-PAYMENT over x-client-key over IP', () => {
    expect(rateLimitIdentityKey({ 'x-payment': 'proof', 'x-client-key': 'ck' }, '1.1.1.1', hash24)).toBe(
      `pay:${hash24('proof')}`,
    );
    expect(rateLimitIdentityKey({ 'x-client-key': 'lct_trial_abc' }, '1.1.1.1', hash24)).toBe(
      `client:${hash24('lct_trial_abc')}`,
    );
    expect(rateLimitIdentityKey({}, '203.0.113.9', hash24)).toBe('ip:203.0.113.9');
  });

  it('ignores empty header values', () => {
    expect(rateLimitIdentityKey({ 'x-payment': '', 'x-client-key': '' }, '10.0.0.1', hash24)).toBe(
      'ip:10.0.0.1',
    );
  });
});

describe('deny IP parse', () => {
  it('parses comma/whitespace lists and ignores empties', () => {
    expect([...parseDenyIps('1.1.1.1, 2.2.2.2 3.3.3.3')].sort()).toEqual([
      '1.1.1.1',
      '2.2.2.2',
      '3.3.3.3',
    ]);
    expect(parseDenyIps(undefined).size).toBe(0);
    expect(parseDenyIps('  ').size).toBe(0);
  });
});

describe('demo hour ceiling', () => {
  it('rejects the 21st capture in an hour window', () => {
    const hour = createRateLimiter({
      capacity: DEMO_HOUR_LIMIT.capacity,
      refillPerMinute: DEMO_HOUR_LIMIT.refillPerMinute,
      now: () => 0,
    });
    for (let i = 0; i < 20; i++) expect(hour.take('demo-ip').allowed).toBe(true);
    expect(hour.take('demo-ip').allowed).toBe(false);
  });
});
