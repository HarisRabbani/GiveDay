import { beforeEach, describe, expect, it } from 'vitest';
import { insert, query, queryOne, scalar as count } from '../../src/db/db.js';
import { generateToken, hashToken } from '../../src/service/secureTokenGenerator.js';
import { truncate, useTestApp } from '../support/testApp.js';

const PASSWORD = 'CorrectHorse123!';

describe('Authentication', () => {
  const ctx = useTestApp();

  beforeEach(async () => {
    await truncate('email_verification_token', 'password_reset_token', 'app_user');
  });

  async function register(email: string) {
    const client = await ctx.anonymous();
    const response = await client.post('/api/auth/register', { email, password: PASSWORD, displayName: 'Test Volunteer' });
    expect(response.status).toBe(201);
  }

  async function userId(email: string): Promise<string> {
    return (await queryOne<{ id: string }>('select id from app_user where lower(email) = lower($1)', [email]))!.id;
  }

  /**
   * Registration already issued a token, but its raw value only ever existed inside the
   * email, so the test issues one whose raw value it knows.
   */
  async function issueToken(table: 'email_verification_token' | 'password_reset_token', email: string): Promise<string> {
    const raw = generateToken();
    await insert(table, { userId: await userId(email), tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 3_600_000) });
    return raw;
  }

  it('registers, verifies email, signs in, changes password, signs in again', async () => {
    await register('lifecycle@example.com');
    const before = await queryOne<{ emailVerified: boolean }>('select email_verified from app_user where email = $1', [
      'lifecycle@example.com',
    ]);
    expect(before!.emailVerified).toBe(false);

    const rawToken = await issueToken('email_verification_token', 'lifecycle@example.com');
    const client = await ctx.anonymous();
    expect((await client.post('/api/auth/verify-email', { token: rawToken })).status).toBe(204);
    const after = await queryOne<{ emailVerified: boolean }>('select email_verified from app_user where email = $1', [
      'lifecycle@example.com',
    ]);
    expect(after!.emailVerified).toBe(true);

    // A verification token is single use.
    const reused = await client.post('/api/auth/verify-email', { token: rawToken });
    expect(reused.status).toBe(400);
    expect(reused.body.code).toBe('token.used');

    const session = await ctx.signIn('lifecycle@example.com', PASSWORD);
    const me = await session.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.email).toBe('lifecycle@example.com');
    expect(me.body.emailVerified).toBe(true);
    expect(me.body.roles[0]).toBe('VOLUNTEER');

    const newPassword = 'AnotherStrong456!';
    const changed = await session.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword });
    expect(changed.status).toBe(204);
    await ctx.signIn('lifecycle@example.com', newPassword);
  });

  it('does not let anonymous callers read the current user', async () => {
    const response = await (await ctx.anonymous()).get('/api/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('unauthenticated');
  });

  it('rejects a wrong password with a generic message', async () => {
    await register('wrongpass@example.com');
    const response = await (await ctx.anonymous()).post('/api/auth/login', {
      email: 'wrongpass@example.com',
      password: 'NotThePassword1',
    });
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('invalid_credentials');
  });

  it('does not let a suspended account sign in', async () => {
    await register('suspended@example.com');
    await query(`update app_user set status = 'SUSPENDED' where email = $1`, ['suspended@example.com']);
    const response = await (await ctx.anonymous()).post('/api/auth/login', { email: 'suspended@example.com', password: PASSWORD });
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('invalid_credentials');
  });

  it('neither duplicates nor reveals an existing address on registration', async () => {
    await register('enumerate@example.com');
    const afterFirst = await count('select count(*) from app_user');
    // Identical status and body shape for an address that is already registered.
    await register('enumerate@example.com');
    expect(await count('select count(*) from app_user')).toBe(afterFirst);
  });

  it('returns 202 from forgot-password for known and unknown addresses alike', async () => {
    await register('known@example.com');
    const client = await ctx.anonymous();
    expect((await client.post('/api/auth/forgot-password', { email: 'known@example.com' })).status).toBe(202);
    expect((await client.post('/api/auth/forgot-password', { email: 'nobody@example.com' })).status).toBe(202);
    // A token was created only for the address that actually exists.
    expect(await count('select count(*) from password_reset_token')).toBe(1);
  });

  it('rejects a password shorter than the policy minimum', async () => {
    const response = await (await ctx.anonymous()).post('/api/auth/register', {
      email: 'weak@example.com',
      password: 'short',
      displayName: 'Weak',
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('validation_failed');
  });

  it('rejects a mutating request without a CSRF token', async () => {
    await register('csrf@example.com');
    const session = await ctx.signIn('csrf@example.com', PASSWORD);
    const body = { currentPassword: PASSWORD, newPassword: 'Whatever12345' };
    expect((await session.postWithoutCsrf('/api/auth/change-password', body)).status).toBe(403);
    // With the token it succeeds, proving the rejection was the CSRF check.
    expect((await session.post('/api/auth/change-password', body)).status).toBe(204);
  });

  it('consumes a password reset token exactly once', async () => {
    await register('reset@example.com');
    const rawToken = await issueToken('password_reset_token', 'reset@example.com');
    const client = await ctx.anonymous();
    const newPassword = 'ResetPassword789!';
    expect((await client.post('/api/auth/reset-password', { token: rawToken, newPassword })).status).toBe(204);
    await ctx.signIn('reset@example.com', newPassword);
    const reused = await client.post('/api/auth/reset-password', { token: rawToken, newPassword: 'YetAnother999!' });
    expect(reused.status).toBe(400);
    expect(reused.body.code).toBe('token.used');
  });
});
