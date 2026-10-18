import { expect, test } from '@playwright/test';
import { DEMO, apiPost, apiSignIn } from './support';

/**
 * Flow 3 — the reverse marketplace, end to end.
 *
 * A volunteer publishes availability, an administrator approves it, a verified
 * organisation discovers it and sends an invitation, and the volunteer receives it.
 *
 * Driven through the API because it spans three different accounts; each step is the real
 * endpoint the UI calls.
 */
test.describe('Flow 3: availability post, approval, discovery and invitation', () => {
  test('a published availability post becomes discoverable and can be invited', async ({ baseURL }) => {
    const base = baseURL!;
    const today = new Date();
    const plusDays = (days: number) =>
      new Date(today.getTime() + days * 86_400_000).toISOString().slice(0, 10);

    const { api: volunteer, csrf: volunteerCsrf } = await apiSignIn(base, DEMO.volunteer);
    const { api: admin, csrf: adminCsrf } = await apiSignIn(base, DEMO.admin);
    const { api: organisation, csrf: orgCsrf } = await apiSignIn(base, DEMO.organisation);

    const reference = await (await volunteer.get('/api/reference/all')).json();
    const activityTypeId = reference.activityTypes[0].id;
    const causeTypeId = reference.causeTypes[0].id;

    // 1. The volunteer publishes availability.
    const createResponse = await apiPost(volunteer, volunteerCsrf, '/api/availability-posts', {
      postType: 'TEAM',
      companyName: 'Playwright Industries',
      teamName: 'End to end team',
      volunteerCount: 4,
      locationLabel: 'Manchester',
      postcodeArea: 'M1',
      travelRadiusKm: 30,
      availableFrom: plusDays(7),
      availableTo: plusDays(60),
      weekdays: [1, 2, 3, 4, 5],
      earliestStartTime: '09:00:00',
      latestFinishTime: '17:00:00',
      activityTypeIds: [activityTypeId],
      causeTypeIds: [causeTypeId],
      skills: [],
      budgetPreference: 'FREE_ONLY',
      environmentPreference: 'ANY',
      physicalPreference: 'ANY',
      introduction: 'A team of four created by the end-to-end test.',
      contactPreference: 'PLATFORM',
      expiresAt: plusDays(90),
    });
    expect(createResponse.status(), await createResponse.text()).toBe(201);
    const post = await createResponse.json();

    // 2. Submitting sends it for moderation.
    const submitted = await apiPost(volunteer, volunteerCsrf, `/api/availability-posts/${post.id}/submit`);
    expect(submitted.ok()).toBeTruthy();
    expect((await submitted.json()).status).toBe('PENDING_APPROVAL');

    // It is not discoverable while it waits.
    const organisations = await (await organisation.get('/api/organisations/mine')).json();
    const organisationId = organisations[0].id;

    const beforeApproval = await organisation.get(
      `/api/availability-posts/search?organisationId=${organisationId}&q=Playwright`,
    );
    expect(beforeApproval.ok()).toBeTruthy();
    const beforeIds = (await beforeApproval.json()).results.items.map((p: { id: string }) => p.id);
    expect(beforeIds).not.toContain(post.id);

    // 3. The administrator approves it.
    const approved = await apiPost(admin, adminCsrf, `/api/admin/availability-posts/${post.id}/approve`, {
      reason: 'Approved by the end-to-end test',
    });
    expect(approved.ok(), await approved.text()).toBeTruthy();

    // 4. The verified organisation can now discover it.
    await expect
      .poll(
        async () => {
          const response = await organisation.get(
            `/api/availability-posts/search?organisationId=${organisationId}&q=Playwright`,
          );
          if (!response.ok()) return [];
          const body = await response.json();
          return body.results.items.map((p: { id: string }) => p.id);
        },
        { timeout: 20_000, message: 'an approved post should become discoverable' },
      )
      .toContain(post.id);

    // The discovery response must never leak the volunteer's contact details.
    const discovery = await (
      await organisation.get(`/api/availability-posts/search?organisationId=${organisationId}&q=Playwright`)
    ).json();
    const raw = JSON.stringify(discovery);
    expect(raw).not.toContain(DEMO.volunteer.email);
    expect(raw.toLowerCase()).not.toContain('"telephone"');

    // 5. The organisation invites them to one of its approved opportunities.
    const opportunities = await (
      await organisation.get(`/api/organisations/${organisationId}/opportunities?status=APPROVED&pageSize=1`)
    ).json();
    const opportunityId = opportunities.items[0].id;

    const invitation = await apiPost(organisation, orgCsrf, '/api/invitations', {
      organisationId,
      opportunityId,
      availabilityPostId: post.id,
      message: 'We would love to have your team.',
    });
    expect(invitation.status(), await invitation.text()).toBe(201);
    const invitationBody = await invitation.json();
    expect(invitationBody.status).toBe('PENDING');

    // 6. The volunteer receives it.
    const mine = await (await volunteer.get('/api/invitations/mine?status=PENDING')).json();
    const invitationIds = mine.items.map((i: { id: string }) => i.id);
    expect(invitationIds).toContain(invitationBody.id);

    // And accepting it is recorded.
    const accepted = await apiPost(volunteer, volunteerCsrf, `/api/invitations/${invitationBody.id}/accept`);
    expect(accepted.ok(), await accepted.text()).toBeTruthy();
    expect((await accepted.json()).status).toBe('ACCEPTED');
  });
});
