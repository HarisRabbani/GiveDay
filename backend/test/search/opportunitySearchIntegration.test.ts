import { describe, expect, it } from 'vitest';
import { useTestApp } from '../support/testApp.js';
import { daysFromToday, defaultOptions, unique } from '../support/factory.js';

describe('public opportunity search integration', () => {
  const ctx = useTestApp();

  it('searches indexed text and applies date and group-size filters to real open slots', async () => {
    const token = `coastal-${randomUUID().replace(/-/g, '')}`;
    const organisation = await ctx.factory.verifiedOrganisation(`${token} Trust`);
    const matching = await ctx.factory.approvedOpportunity(organisation, `${token} beach clean`);
    const slot = await ctx.factory.slot(matching, daysFromToday(20), '09:00:00', '12:00:00', 4);
    const tooSmall = await ctx.factory.opportunity(organisation, `${token} small group`, defaultOptions({
      maxGroupSize: 1,
      activityTypeCode: null,
      causeTypeCode: null,
    }));
    await ctx.factory.slot(tooSmall, daysFromToday(21), '09:00:00', '12:00:00', 1);

    const client = await ctx.anonymous();
    const response = await client.get(`/api/opportunities/search?q=${token}&dateFrom=${daysFromToday(19)}&dateTo=${daysFromToday(21)}&groupSize=3`);
    expect(response.status).toBe(200);
    expect(response.body.results.items.map((item: { id: string }) => item.id)).toContain(matching.id);
    expect(response.body.results.items.map((item: { id: string }) => item.id)).not.toContain(tooSmall.id);
    expect(response.body.results.items.find((item: { id: string }) => item.id === matching.id).nextSlot.id).toBe(slot.id);
  });

  it('excludes unapproved listings and listings from draft organisations', async () => {
    const token = unique('visibility');
    const verified = await ctx.factory.verifiedOrganisation('Search Visible Trust');
    const draft = await ctx.factory.organisation('Search Draft Trust', 'DRAFT', 53.48, -2.24, 'Manchester');
    const visible = await ctx.factory.approvedOpportunity(verified, token);
    const hiddenModeration = await ctx.factory.opportunity(
      verified,
      `${token} pending`,
      defaultOptions({ moderationStatus: 'PENDING_APPROVAL' }),
    );
    const hiddenDraftOrg = await ctx.factory.approvedOpportunity(draft, `${token} draft org`);
    await ctx.factory.slot(visible, daysFromToday(15), '10:00:00', '12:00:00', 2);
    await ctx.factory.slot(hiddenModeration, daysFromToday(15), '10:00:00', '12:00:00', 2);
    await ctx.factory.slot(hiddenDraftOrg, daysFromToday(15), '10:00:00', '12:00:00', 2);

    const response = await (await ctx.anonymous()).get(`/api/opportunities/search?q=${token}`);
    const ids = response.body.results.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(visible.id);
    expect(ids).not.toContain(hiddenModeration.id);
    expect(ids).not.toContain(hiddenDraftOrg.id);
  });

  it('counts accepted bookings against capacity while requested bookings leave space available', async () => {
    const token = `capacity-${randomUUID().replace(/-/g, '')}`;
    const organisation = await ctx.factory.verifiedOrganisation('Search Capacity Trust');
    const free = await ctx.factory.approvedOpportunity(organisation, `${token} requested`);
    const full = await ctx.factory.approvedOpportunity(organisation, `${token} accepted`);
    const freeSlot = await ctx.factory.slot(free, daysFromToday(28), '09:00:00', '12:00:00', 1);
    const fullSlot = await ctx.factory.slot(full, daysFromToday(29), '09:00:00', '12:00:00', 1);
    const volunteer = await ctx.factory.volunteer(unique('search-capacity'));
    await ctx.factory.booking(free, freeSlot, volunteer, 1, 'REQUESTED');
    await ctx.factory.booking(full, fullSlot, await ctx.factory.volunteer(unique('search-full')), 1, 'ACCEPTED');

    const response = await (await ctx.anonymous()).get(`/api/opportunities/search?q=${token}&hasSpaces=true`);
    const ids = response.body.results.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(free.id);
    expect(ids).not.toContain(full.id);
  });

  it('filters by price, remote status and evening slot times', async () => {
    const token = `facets-${randomUUID().replace(/-/g, '')}`;
    const organisation = await ctx.factory.verifiedOrganisation('Search Facet Trust');
    const freeEvening = await ctx.factory.approvedOpportunity(organisation, `${token} free evening`);
    const paidRemote = await ctx.factory.opportunity(
      organisation,
      `${token} paid remote`,
      defaultOptions({ environment: 'REMOTE', costType: 'PER_PERSON', costAmount: 5 }),
    );
    await ctx.factory.slot(freeEvening, daysFromToday(32), '19:00:00', '21:00:00', 4);
    await ctx.factory.slot(paidRemote, daysFromToday(33), '19:00:00', '21:00:00', 4);

    const client = await ctx.anonymous();
    const evening = await client.get(`/api/opportunities/search?q=${token}&timeOfDay=EVENING`);
    const eveningIds = evening.body.results.items.map((item: { id: string }) => item.id);
    expect(eveningIds).toContain(freeEvening.id);
    expect(eveningIds).toContain(paidRemote.id);

    const free = await client.get(`/api/opportunities/search?q=${token}&cost=FREE&remote=false`);
    const freeIds = free.body.results.items.map((item: { id: string }) => item.id);
    expect(freeIds).toContain(freeEvening.id);
    expect(freeIds).not.toContain(paidRemote.id);

    const remote = await client.get(`/api/opportunities/search?q=${token}&remote=true`);
    expect(remote.body.results.items.map((item: { id: string }) => item.id)).toEqual([paidRemote.id]);
  });
});
import { randomUUID } from 'node:crypto';
