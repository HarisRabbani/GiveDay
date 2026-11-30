import { describe, expect, it } from 'vitest';
import { query } from '../../src/db/db.js';
import { SavedSearchRequest, type SavedSearchBody } from '../../src/dto/requests.js';
import { useTestApp } from '../support/testApp.js';
import { unique } from '../support/factory.js';

describe('user-scoped resource IDOR sweep', () => {
  const ctx = useTestApp();

  it('keeps saved searches private across read, update, run and delete', async () => {
    const owner = await ctx.factory.volunteer(unique('idor-owner'));
    const stranger = await ctx.factory.volunteer(unique('idor-stranger'));
    const ownerSession = await ctx.signIn(owner.email);
    const strangerSession = await ctx.signIn(stranger.email);
    const empty = Object.fromEntries(Object.keys(SavedSearchRequest.shape).map((key) => [key, null])) as unknown as SavedSearchBody;
    const created = await ownerSession.post('/api/saved-searches', { ...empty, name: 'Private search', alertsEnabled: false });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect((await strangerSession.get(`/api/saved-searches/${id}`)).status).toBe(403);
    expect((await strangerSession.put(`/api/saved-searches/${id}`, { ...empty, name: 'Changed', alertsEnabled: false })).status).toBe(403);
    expect((await strangerSession.post(`/api/saved-searches/${id}/run`)).status).toBe(403);
    expect((await strangerSession.delete(`/api/saved-searches/${id}`)).status).toBe(403);
    expect((await ownerSession.get(`/api/saved-searches/${id}`)).status).toBe(200);
  });

  it('cannot remove another volunteer’s favourite by guessing its opportunity id', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('IDOR Sweep Trust');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'IDOR sweep opportunity');
    const owner = await ctx.factory.volunteer(unique('idor-favourite-owner'));
    const stranger = await ctx.factory.volunteer(unique('idor-favourite-stranger'));
    const ownerSession = await ctx.signIn(owner.email);
    const strangerSession = await ctx.signIn(stranger.email);
    expect((await ownerSession.post(`/api/favourites/opportunities/${opportunity.id}`)).status).toBe(204);
    expect((await strangerSession.delete(`/api/favourites/opportunities/${opportunity.id}`)).status).toBe(204);
    expect(await query('select 1 from favourite_opportunity where user_id = $1 and opportunity_id = $2', [owner.id, opportunity.id])).toHaveLength(1);
  });
});
