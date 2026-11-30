import { describe, expect, it } from 'vitest';
import { useTestApp } from '../support/testApp.js';
import { unique } from '../support/factory.js';

describe('organisation integration', () => {
  const ctx = useTestApp();

  it('makes the creator an organisation administrator and adds the platform role', async () => {
    const founder = await ctx.factory.volunteer(unique('org-founder'));
    const session = await ctx.signIn(founder.email);
    const created = await session.post('/api/organisations', {
      name: `Creator Trust ${Date.now()}`,
      description: 'A local community organisation.',
    });
    expect(created.status).toBe(201);
    const mine = await session.get('/api/organisations/mine');
    expect(mine.status).toBe(200);
    expect(mine.body[0].callerRole).toBe('ADMIN');
    const current = await session.get('/api/auth/me');
    expect(current.body.roles).toContain('ORGANISATION');
    expect(current.body.organisations[0].verified).toBe(false);
  });

  it('publishes verified organisations in the profile and directory', async () => {
    const organisation = await ctx.factory.verifiedOrganisation(`Public Integration ${Date.now()}`);
    const anonymous = await ctx.anonymous();
    const profile = await anonymous.get(`/api/organisations/${organisation.id}/public`);
    expect(profile.status).toBe(200);
    expect(profile.body.name).toBe(organisation.name);
    const bySlug = await anonymous.get(`/api/organisations/slug/${organisation.slug}`);
    expect(bySlug.status).toBe(200);
    expect(bySlug.body.id).toBe(organisation.id);
    const directory = await anonymous.get(`/api/organisations?q=${encodeURIComponent(organisation.name)}`);
    expect(directory.body.items.map((item: { id: string }) => item.id)).toContain(organisation.id);
  });

  it('scopes draft profiles to members and lets only an administrator submit for verification', async () => {
    const organisation = await ctx.factory.organisation('Draft Integration Trust', 'DRAFT', 53.4808, -2.2426, 'Manchester');
    const admin = await ctx.factory.volunteer(unique('org-admin'));
    const member = await ctx.factory.volunteer(unique('org-member'));
    const stranger = await ctx.factory.volunteer(unique('org-stranger'));
    await ctx.factory.member(organisation, admin, 'ADMIN');
    await ctx.factory.member(organisation, member, 'MEMBER');
    const adminSession = await ctx.signIn(admin.email);
    const memberSession = await ctx.signIn(member.email);
    const strangerSession = await ctx.signIn(stranger.email);
    const anonymous = await ctx.anonymous();

    expect((await anonymous.get(`/api/organisations/${organisation.id}/public`)).status).toBe(404);
    expect((await strangerSession.get(`/api/organisations/${organisation.id}`)).status).toBe(403);
    expect((await memberSession.get(`/api/organisations/${organisation.id}/public`)).status).toBe(200);
    expect((await memberSession.post(`/api/organisations/${organisation.id}/submit-verification`)).status).toBe(403);
    const submitted = await adminSession.post(`/api/organisations/${organisation.id}/submit-verification`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('PENDING_VERIFICATION');
    const duplicate = await adminSession.post(`/api/organisations/${organisation.id}/submit-verification`);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('organisation.not_submittable');
  });
});
