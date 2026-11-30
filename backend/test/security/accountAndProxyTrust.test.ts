import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { config } from '../../src/config.js';
import { query } from '../../src/db/db.js';
import type { AppUserRow } from '../../src/domain/rows.js';
import { useTestApp } from '../support/testApp.js';

/**
 * Two controls that were each bypassable, and each looked fine from the outside.
 *
 * Suspension must end a session that is already open, not only future sign-ins: the
 * principal lives in the session, and the person a moderator is trying to stop is exactly
 * the one who will not sign out.
 *
 * The rate limiter must not key on X-Forwarded-For from an untrusted peer: any client can
 * set that header, which would give every caller an unlimited supply of fresh buckets.
 * Trusted proxies stay at their empty default, the single-container deployment's shape.
 */
describe('account status and proxy trust', () => {
  const ctx = useTestApp({ RATE_LIMIT_ENABLED: 'true', RATE_LIMIT_REGISTRATION: '2' });

  async function suspend(user: AppUserRow) {
    await query(`update app_user set status = 'SUSPENDED' where id = $1`, [user.id]);
  }

  it('ends the session a suspended account already holds, not just future sign-ins', async () => {
    const volunteer = await ctx.factory.volunteer(`live-session-${randomUUID()}@example.com`);
    // Sign in while still active and keep the session, exactly as a browser would.
    const session = await ctx.signIn(volunteer.email);
    expect((await session.get('/api/bookings/mine')).status).toBe(200);

    await suspend(volunteer);
    // The same session, the same cookie - now refused, and told why.
    const refused = await session.get('/api/bookings/mine');
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('account_suspended');
    // Still refused on the next request: the check is per request, not a one-off.
    const again = await session.get('/api/bookings/mine');
    expect(again.status).toBe(403);
    expect(again.body.code).toBe('account_suspended');
  });

  it('stops a suspended session writing too', async () => {
    const volunteer = await ctx.factory.volunteer(`live-write-${randomUUID()}@example.com`);
    const session = await ctx.signIn(volunteer.email);
    await suspend(volunteer);
    const response = await session.post('/api/profile', {});
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('account_suspended');
  });

  it('lets a suspended caller still read who they are, so the UI can explain why', async () => {
    const volunteer = await ctx.factory.volunteer(`still-me-${randomUUID()}@example.com`);
    const session = await ctx.signIn(volunteer.email);
    await suspend(volunteer);
    const me = await session.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.status).toBe('SUSPENDED');
  });

  it('actually switches on the rate limit this file relies on', () => {
    // Rate limiting is off for the rest of the suite. If this override ever stopped
    // applying, the X-Forwarded-For test would pass every request and look like a fix.
    expect(config().rateLimit.enabled).toBe(true);
    expect(config().rateLimit.registrationPerHour).toBe(2);
    expect(config().security.trustedProxies).toEqual([]);
  });

  it('does not grant a fresh registration bucket for a spoofed X-Forwarded-For', async () => {
    const client = await ctx.anonymous();
    const body = () => ({ email: `xff-${randomUUID()}@example.com`, password: 'ProxyTrust123!', displayName: 'Proxy Trust' });
    // The limit is 2 per hour, keyed on the caller. If the header were believed, a fresh
    // spoofed address on every request would reset the bucket and the third would succeed.
    for (let i = 0; i < 2; i++) {
      const created = await client.post('/api/auth/register', body()).set('X-Forwarded-For', `203.0.113.${i}`);
      expect(created.status).toBe(201);
    }
    const limited = await client.post('/api/auth/register', body()).set('X-Forwarded-For', '203.0.113.200');
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('rate_limited');
  });
});
