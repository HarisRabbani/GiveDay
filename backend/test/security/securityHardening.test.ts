import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppUserRow } from '../../src/domain/rows.js';
import { TestDataFactory } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * Proves two hardening claims from the outside: that the configured rate limits actually
 * cut a caller off with 429, and that the headers and error bodies a real response carries
 * hand an attacker nothing useful. Rate limiting is switched on here, with low limits, so
 * each test needs only a handful of requests to prove the boundary.
 */
describe('security hardening', () => {
  const ctx = useTestApp({ RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_LOGIN: '3', RATE_LIMIT_REGISTRATION: '3' });
  let volunteer: AppUserRow;

  beforeEach(async () => {
    volunteer = await ctx.factory.volunteer(`rate-limited-volunteer-${randomUUID()}@example.com`);
  });

  /**
   * Presents requests as coming from a given socket address. X-Forwarded-For is believed
   * only from a trusted proxy, and these tests are about genuinely different callers, so
   * they move the real thing - here by standing in for the socket's peer address.
   */
  function fromPeer(address: string) {
    const outer = express();
    outer.use((req, _res, next) => {
      Object.defineProperty(req.socket, 'remoteAddress', { value: address, configurable: true });
      next();
    });
    outer.use(ctx.app);
    return request(outer);
  }

  /** The XSRF cookie and header pair, fetched through the same peer. */
  async function csrfFor(client: ReturnType<typeof fromPeer>) {
    const response = await client.get('/api/auth/csrf');
    const cookie = ([] as string[]).concat(response.headers['set-cookie'] ?? []).find((c) => c.startsWith('XSRF-TOKEN='))!;
    const token = cookie.split(';')[0].slice('XSRF-TOKEN='.length);
    return { cookie: `XSRF-TOKEN=${token}`, token };
  }

  async function login(address: string, email: string, password: string) {
    const client = fromPeer(address);
    const csrf = await csrfFor(client);
    return client.post('/api/auth/login').set('Cookie', csrf.cookie).set('X-XSRF-TOKEN', csrf.token).send({ email, password });
  }

  it('refuses a caller with 429 once they exceed the configured login rate', async () => {
    // A fixed, test-specific address keeps this bucket apart from the other tests'.
    const address = '198.51.100.1';
    // The first three attempts (the configured limit) are within budget.
    for (let i = 0; i < 3; i++) {
      expect((await login(address, volunteer.email, TestDataFactory.PASSWORD)).status).toBe(200);
    }
    const limited = await login(address, volunteer.email, TestDataFactory.PASSWORD);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('rate_limited');
  });

  it("tracks the login limit by email address regardless of the caller's address", async () => {
    // A fresh address every time resets the address-keyed bucket, so tripping at the limit
    // can only be the email-keyed bucket doing its job.
    for (let i = 0; i < 3; i++) {
      expect((await login(`203.0.113.${i}`, volunteer.email, 'wrong-password')).status).toBe(401);
    }
    const limited = await login('203.0.113.99', volunteer.email, 'wrong-password');
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('rate_limited');
  });

  it("tracks the login limit by the caller's address regardless of which account it tries", async () => {
    // A different, unregistered email every time defeats the email-keyed bucket, so a 429
    // here can only come from the address-keyed one.
    const address = '198.51.100.2';
    for (let i = 0; i < 3; i++) {
      expect((await login(address, `no-such-user-${i}@example.com`, 'wrong-password')).status).toBe(401);
    }
    const limited = await login(address, 'no-such-user-final@example.com', 'wrong-password');
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('rate_limited');
  });

  it('refuses a caller with 429 once they exceed the configured registration rate', async () => {
    const client = await ctx.anonymous();
    const body = (suffix: string) => ({
      email: `new-signup-${suffix}-${randomUUID()}@example.com`,
      password: 'CorrectHorse123!',
      displayName: `New Signup ${suffix}`,
    });
    for (let i = 0; i < 3; i++) {
      expect((await client.post('/api/auth/register', body(String(i)))).status).toBe(201);
    }
    const limited = await client.post('/api/auth/register', body('final'));
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('rate_limited');
  });

  it('puts the security headers on a real response', async () => {
    // HSTS is only sent on a request considered secure.
    const response = await request(ctx.app).get('/api/auth/csrf').set('X-Forwarded-Proto', 'https');
    expect(response.status).toBe(204);
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe('same-origin');
    expect(response.headers['strict-transport-security']).toBeDefined();
  });

  function assertNoInternalDetailsLeak(body: string) {
    const lower = body.toLowerCase();
    expect(lower).not.toContain('trace');
    expect(lower).not.toContain('exception');
    expect(lower).not.toContain('error:');
    expect(lower).not.toContain('select ');
    expect(body).not.toContain('C:\\');
    expect(body).not.toContain('Z:\\');
    expect(body).not.toContain('/app/');
    expect(body).not.toContain('node_modules');
  }

  it('leaks no stack trace, SQL or filesystem path in a 404 body', async () => {
    const response = await request(ctx.app).get(`/api/opportunities/${randomUUID()}`);
    expect(response.status).toBe(404);
    assertNoInternalDetailsLeak(response.text);
  });

  it('leaks no stack trace, SQL or filesystem path in a validation failure body', async () => {
    // Missing every required field trips validation before any service code runs.
    const response = await (await ctx.anonymous()).post('/api/auth/register', {});
    expect(response.status).toBe(400);
    assertNoInternalDetailsLeak(response.text);
  });
});
