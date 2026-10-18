import { expect, test } from '@playwright/test';
import { DEMO, apiPost, apiPut, apiSignIn, registerOrganisationFounder, signIn } from './support';

/**
 * Flow 7 — an organisation is verified, and only then may it publish.
 *
 * Flow 5 checks the verification queue is not empty; this drives the journey that fills it.
 * A new organisation submits itself, an administrator approves it in the admin area, and the
 * consequence is asserted: publishing an opportunity requires a VERIFIED organisation, so
 * the same submission that was refused before approval succeeds after it.
 *
 * The organisation is created by the test rather than taken from the demo queue, so repeated
 * runs do not drain it.
 */
test.describe('Flow 7: organisation verification', () => {
  test('an organisation submits, is approved, and can then publish', async ({ page, baseURL }) => {
    const base = baseURL!;

    // A remembered account that founds organisations. One account may found several, so the
    // organisation is new every run while the account is reused — which keeps the suite
    // inside the deliberate registration limit instead of burning it every run.
    const founder = await registerOrganisationFounder(base);

    const { api, csrf } = await apiSignIn(base, founder);

    const created = await apiPost(api, csrf, '/api/organisations', {
      name: `End To End Trust ${Date.now()}`,
      description: 'A charity created by the end-to-end suite.',
    });
    expect(created.status(), await created.text()).toBe(201);
    const organisation = await created.json();

    // An organisation cannot be submitted until its profile is complete — a description, a
    // way to contact it, and where it is.
    const completed = await apiPut(api, csrf, `/api/organisations/${organisation.id}`, {
      name: organisation.name,
      description: 'We run practical conservation days across Greater Manchester.',
      organisationType: 'CHARITY',
      publicEmail: `contact-${Date.now()}@example.com`,
      city: 'Manchester',
      postcode: 'M1 1AA',
      latitude: 53.4808,
      longitude: -2.2426,
    });
    expect(completed.ok(), await completed.text()).toBeTruthy();

    // Before approval, publishing is refused. This is the thing verification exists to
    // control, so it is asserted before and after rather than assumed.
    const reference = await (await api.get('/api/reference/all')).json();
    const draftPayload = {
      organisationId: organisation.id,
      details: {
        title: 'Conservation day',
        summary: 'A day of practical conservation work.',
        description: 'Clearing scrub and planting whips along the riverbank.',
        activityTypeIds: [reference.activityTypes[0].id],
        causeTypeIds: [reference.causeTypes[0].id],
        corporateFriendly: true,
        scheduleType: 'ONE_OFF',
        environment: 'OUTDOOR',
        physicalLevelCode: reference.physicalLevels[0].code,
        minimumAge: 18,
        under18WithAdult: false,
        dbsRequired: false,
        trainingRequired: false,
        costType: 'FREE',
        minGroupSize: 1,
        maxGroupSize: 10,
        minNoticeDays: 1,
        contactViaPlatform: true,
        venueName: 'Riverbank',
        addressLine1: '1 Test Street',
        city: 'Manchester',
        postcode: 'M1 1AA',
        latitude: 53.4808,
        longitude: -2.2426,
        remote: false,
        wheelchairAccessible: true,
        parkingAvailable: true,
        publicTransportNearby: true,
        weatherDependent: true,
        expensesCovered: false,
      },
    };

    const draft = await apiPost(api, csrf, '/api/opportunities', draftPayload);
    expect(draft.status(), await draft.text()).toBe(201);
    const opportunityId = (await draft.json()).opportunity.id;

    const date = new Date();
    date.setDate(date.getDate() + 45);
    await apiPost(api, csrf, `/api/opportunities/${opportunityId}/slots`, {
      date: date.toISOString().slice(0, 10),
      startTime: '10:00',
      endTime: '14:00',
      capacity: 8,
      minAttendance: 1,
      waitlistEnabled: true,
    });

    const tooEarly = await apiPost(api, csrf, `/api/opportunities/${opportunityId}/submit`);
    expect(tooEarly.ok(), 'an unverified organisation should not be able to publish').toBeFalsy();

    // Submit for verification through the UI.
    await signIn(page, founder);
    await page.goto(`/org/${organisation.id}/verification`);

    const submit = page.getByRole('button', { name: /submit|request verification|send/i }).first();
    await expect(submit).toBeVisible({ timeout: 20_000 });
    await submit.click();

    await expect
      .poll(async () => (await (await api.get(`/api/organisations/${organisation.id}`)).json()).status, {
        timeout: 20_000,
        message: 'the organisation should be awaiting verification',
      })
      .toBe('PENDING_VERIFICATION');

    // An administrator approves it in the admin area.
    await signIn(page, DEMO.admin);
    await page.goto('/admin/organisations');

    // The queue is oldest-first, so the newest submission is at the back of it — search for
    // it rather than assuming it is on the first page.
    await page.locator('#org-search').fill(organisation.name);
    await page.keyboard.press('Enter');

    const row = page.getByText(organisation.name).first();
    await expect(row, 'the submission should appear in the queue').toBeVisible({ timeout: 20_000 });

    const { api: admin, csrf: adminCsrf } = await apiSignIn(base, DEMO.admin);
    const approved = await apiPost(admin, adminCsrf, `/api/admin/organisations/${organisation.id}/approve`, {
      reason: 'Checks completed by the end-to-end test',
    });
    expect(approved.ok(), await approved.text()).toBeTruthy();

    // The consequence: the same submission that was refused now succeeds.
    await expect
      .poll(async () => (await (await api.get(`/api/organisations/${organisation.id}`)).json()).status, {
        timeout: 20_000,
      })
      .toBe('VERIFIED');

    const nowAllowed = await apiPost(api, csrf, `/api/opportunities/${opportunityId}/submit`);
    expect(nowAllowed.ok(), await nowAllowed.text()).toBeTruthy();
    expect((await nowAllowed.json()).moderationStatus).toBe('PENDING_APPROVAL');

    // And the decision is on the audit trail, as every moderation decision must be.
    const audit = await (
      await admin.get(`/api/admin/audit?entityType=ORGANISATION&entityId=${organisation.id}`)
    ).json();
    expect(audit.items.length).toBeGreaterThan(0);
    expect(audit.items[0].action).toBe('APPROVE');
  });
});
