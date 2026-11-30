import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { query, queryOne } from '../../src/db/db.js';
import { useTestApp } from '../support/testApp.js';

/**
 * Responses the caller could do nothing about. A profile read must work for accounts
 * created outside registration (the bootstrap administrator, organisation users); a wrong
 * verb or content type must be 405/415 rather than 500; and closing an account must not
 * strand an organisation by removing its last administrator.
 */
describe('profile and protocol', () => {
  const ctx = useTestApp();

  const profileExists = async (userId: string) =>
    (await queryOne('select user_id from volunteer_profile where user_id = $1', [userId])) !== undefined;

  it('creates a missing profile row on first read rather than returning 404', async () => {
    const user = await ctx.factory.volunteer(`no-profile-${randomUUID()}@example.com`);
    // A valid, signed-in user with no volunteer_profile row behind it.
    await query('delete from volunteer_profile where user_id = $1', [user.id]);
    expect(await profileExists(user.id)).toBe(false);

    const session = await ctx.signIn(user.email);
    const response = await session.get('/api/profile');
    expect(response.status).toBe(200);
    expect(response.body.userId).toBe(user.id);
    expect(response.body.email).toBe(user.email);
    expect(await profileExists(user.id), 'the read should have created the missing row').toBe(true);
  });

  it('creates notification preferences on first read too', async () => {
    const user = await ctx.factory.volunteer(`no-prefs-${randomUUID()}@example.com`);
    await query('delete from user_notification_preference where user_id = $1', [user.id]);
    const session = await ctx.signIn(user.email);
    expect((await session.get('/api/profile/notification-preferences')).status).toBe(200);
  });

  it('answers a wrong HTTP verb with 405 and an Allow header, not 500', async () => {
    const user = await ctx.factory.volunteer(`verb-${randomUUID()}@example.com`);
    const session = await ctx.signIn(user.email);
    // /api/profile exists for GET, PUT and DELETE, but not PATCH.
    const response = await session.patch('/api/profile', {});
    expect(response.status).toBe(405);
    expect(response.body.code).toBe('method_not_allowed');
    expect(response.headers.allow).toBeDefined();
  });

  it('answers a wrong verb on a read-only public route with 401, as authentication is decided first', async () => {
    // /api/reference/** is public for GET only, so a POST falls to the authenticated rule
    // and is refused before any handler is matched.
    const response = await (await ctx.anonymous()).post('/api/reference/all', {});
    expect(response.status).toBe(401);
  });

  it('answers a signed-in caller using the wrong verb on that route with 405', async () => {
    const user = await ctx.factory.volunteer(`public-verb-${randomUUID()}@example.com`);
    const session = await ctx.signIn(user.email);
    const response = await session.post('/api/reference/all', {});
    expect(response.status).toBe(405);
    expect(response.body.code).toBe('method_not_allowed');
  });

  it('answers a body in a content type the endpoint cannot read with 415, not 500', async () => {
    const user = await ctx.factory.volunteer(`media-${randomUUID()}@example.com`);
    const session = await ctx.signIn(user.email);
    const response = await session.put('/api/profile').set('Content-Type', 'text/plain').send('not json');
    expect(response.status).toBe(415);
    expect(response.body.code).toBe('unsupported_media_type');
  });

  it("refuses to close an account while it is an organisation's only administrator", async () => {
    // Left unguarded this strands the organisation: listings stay public and bookable with
    // nobody able to accept a request or take them down.
    const soleAdmin = await ctx.factory.volunteer(`sole-admin-${randomUUID()}@example.com`);
    const organisation = await ctx.factory.verifiedOrganisation(`Sole Admin Trust ${randomUUID().slice(0, 8)}`);
    await ctx.factory.member(organisation, soleAdmin, 'ADMIN');
    const session = await ctx.signIn(soleAdmin.email);
    const response = await session.delete('/api/profile');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('account.last_admin');
    const stored = await queryOne<{ status: string }>('select status from app_user where id = $1', [soleAdmin.id]);
    expect(stored!.status, 'the account should be untouched').toBe('ACTIVE');
  });

  it('closes the account once somebody else administers the organisation', async () => {
    const leaving = await ctx.factory.volunteer(`leaving-admin-${randomUUID()}@example.com`);
    const staying = await ctx.factory.volunteer(`staying-admin-${randomUUID()}@example.com`);
    const organisation = await ctx.factory.verifiedOrganisation(`Two Admin Trust ${randomUUID().slice(0, 8)}`);
    await ctx.factory.member(organisation, leaving, 'ADMIN');
    await ctx.factory.member(organisation, staying, 'ADMIN');
    const session = await ctx.signIn(leaving.email);
    expect((await session.delete('/api/profile')).status).toBe(204);
    const stored = await queryOne<{ status: string }>('select status from app_user where id = $1', [leaving.id]);
    expect(stored!.status).toBe('DISABLED');
  });
});
