import { describe, expect, it } from 'vitest';
import { useTestApp } from '../support/testApp.js';
import { daysFromToday, unique } from '../support/factory.js';

describe('invitation integration', () => {
  const ctx = useTestApp();

  it('creates an invitation conversation, rejects duplicates, and turns acceptance into a booking request', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('Invitation Integration Trust');
    const staff = await ctx.factory.volunteer(unique('invitation-staff'));
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const volunteer = await ctx.factory.volunteer(unique('invitation-volunteer'));
    const outsider = await ctx.factory.volunteer(unique('invitation-outsider'));
    const post = await ctx.factory.approvedAvailabilityPost(volunteer);
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Invitation community day');
    const slot = await ctx.factory.slot(opportunity, daysFromToday(30), '09:00:00', '13:00:00', 5);
    const staffSession = await ctx.signIn(staff.email);
    const volunteerSession = await ctx.signIn(volunteer.email);
    const outsiderSession = await ctx.signIn(outsider.email);
    const payload = {
      organisationId: organisation.id,
      opportunityId: opportunity.id,
      availabilityPostId: post.id,
      slotId: slot.id,
      message: 'Would you like to join us?',
    };

    const created = await staffSession.post('/api/invitations', payload);
    expect(created.status).toBe(201);
    expect(created.body.conversationId).toBeTruthy();
    expect((await staffSession.post('/api/invitations', payload)).status).toBe(409);
    expect((await outsiderSession.post(`/api/invitations/${created.body.id}/accept`)).status).toBe(403);

    const accepted = await volunteerSession.post(`/api/invitations/${created.body.id}/accept`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('ACCEPTED');
    expect(accepted.body.bookingId).toBeTruthy();
    expect((await volunteerSession.post(`/api/invitations/${created.body.id}/decline`)).status).toBe(409);
  });

  it('refuses invitations from unverified organisations and supports decline and withdrawal', async () => {
    const draft = await ctx.factory.organisation('Unverified Invitation Trust', 'DRAFT', 53.48, -2.24, 'Manchester');
    const draftStaff = await ctx.factory.volunteer(unique('draft-invitation-staff'));
    await ctx.factory.member(draft, draftStaff, 'ADMIN');
    const firstVolunteer = await ctx.factory.volunteer(unique('declining-volunteer'));
    const firstPost = await ctx.factory.approvedAvailabilityPost(firstVolunteer);
    const draftOpportunity = await ctx.factory.approvedOpportunity(draft, 'Draft invitation opportunity');
    const draftAttempt = await (await ctx.signIn(draftStaff.email)).post('/api/invitations', {
      organisationId: draft.id,
      opportunityId: draftOpportunity.id,
      availabilityPostId: firstPost.id,
      message: 'Please join us.',
    });
    expect(draftAttempt.status).toBe(403);

    const organisation = await ctx.factory.verifiedOrganisation('Verified Invitation Follow-up Trust');
    const staff = await ctx.factory.volunteer(unique('follow-up-staff'));
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const secondVolunteer = await ctx.factory.volunteer(unique('withdrawing-volunteer'));
    const secondPost = await ctx.factory.approvedAvailabilityPost(secondVolunteer);
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Follow-up invitation opportunity');
    const staffSession = await ctx.signIn(staff.email);
    const firstSession = await ctx.signIn(firstVolunteer.email);
    const secondSession = await ctx.signIn(secondVolunteer.email);
    const send = (availabilityPostId: string) =>
      staffSession.post('/api/invitations', {
        organisationId: organisation.id,
        opportunityId: opportunity.id,
        availabilityPostId,
        message: 'Please join us.',
      });
    const declined = await send(firstPost.id);
    expect(declined.status).toBe(201);
    expect((await firstSession.post(`/api/invitations/${declined.body.id}/decline`)).status).toBe(200);
    expect((await firstSession.post(`/api/invitations/${declined.body.id}/decline`)).status).toBe(409);

    const pending = await send(secondPost.id);
    expect(pending.status).toBe(201);
    expect((await staffSession.post(`/api/invitations/${pending.body.id}/withdraw`)).status).toBe(200);
    expect((await secondSession.get(`/api/invitations/${pending.body.id}`)).body.status).toBe('WITHDRAWN');
  });
});
