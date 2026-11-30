import { describe, expect, it } from 'vitest';
import { useTestApp } from '../support/testApp.js';
import { unique } from '../support/factory.js';

describe('conversation integration', () => {
  const ctx = useTestApp();

  it('lets participants exchange plain-text messages and refuses an unrelated user', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('Conversation Integration Trust');
    const staff = await ctx.factory.volunteer(unique('conversation-staff'));
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const volunteer = await ctx.factory.volunteer(unique('conversation-volunteer'));
    const stranger = await ctx.factory.volunteer(unique('conversation-stranger'));
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Conversation garden session');

    const volunteerSession = await ctx.signIn(volunteer.email);
    const staffSession = await ctx.signIn(staff.email);
    const strangerSession = await ctx.signIn(stranger.email);
    const started = await volunteerSession.post('/api/conversations/start', {
      opportunityId: opportunity.id,
      message: '<b>Hello</b>',
    });
    expect(started.status).toBe(201);
    const conversationId = started.body.id as string;

    expect((await staffSession.get('/api/conversations/unread-count')).body.count).toBe(1);

    expect((await strangerSession.get(`/api/conversations/${conversationId}`)).status).toBe(403);
    expect((await strangerSession.post(`/api/conversations/${conversationId}/messages`, { body: 'intrusion' })).status).toBe(403);
    const sent = await staffSession.post(`/api/conversations/${conversationId}/messages`, { body: 'Thanks for writing.' });
    expect(sent.status).toBe(201);
    expect((await volunteerSession.get('/api/conversations/unread-count')).body.count).toBe(1);
    expect((await volunteerSession.post(`/api/conversations/${conversationId}/read`)).status).toBe(204);
    expect((await volunteerSession.get('/api/conversations/unread-count')).body.count).toBe(0);
    const listed = await volunteerSession.get(`/api/conversations/${conversationId}/messages`);
    expect(listed.status).toBe(200);
    expect(listed.body.items.some((message: { body: string }) => message.body === '<b>Hello</b>')).toBe(true);
    expect(listed.body.items.some((message: { body: string }) => message.body === 'Thanks for writing.')).toBe(true);
    expect((await volunteerSession.delete(`/api/conversations/${conversationId}/messages/${sent.body.id}`)).status).toBe(403);
    expect((await staffSession.delete(`/api/conversations/${conversationId}/messages/${sent.body.id}`)).status).toBe(204);
  });
});
