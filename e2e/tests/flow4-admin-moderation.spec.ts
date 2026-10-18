import { expect, test } from '@playwright/test';
import { DEMO, apiPost, apiSignIn, signIn } from './support';

/**
 * Flow 4 — moderation controls what the public can see.
 *
 * An administrator approves a pending opportunity and it becomes searchable; suspending one
 * takes it back out of search. This is the guarantee the whole marketplace rests on.
 */
test.describe('Flow 4: admin moderation', () => {
  test('approving a pending opportunity makes it publicly searchable', async ({ baseURL }) => {
    const base = baseURL!;
    const { api: admin, csrf: adminCsrf } = await apiSignIn(base, DEMO.admin);
    const anonymous = await (await import('@playwright/test')).request.newContext({ baseURL: base });

    // Arrange: the organisation drafts a new opportunity, gives it a date and submits it
    // for approval. The test creates the item it moderates rather than consuming one the
    // demo seed left in the queue, so repeated runs do not drain the queue.
    const pending = await submitOpportunityForApproval(base);

    // Before approval it is invisible to the public.
    const before = await anonymous.get(`/api/opportunities/${pending.id}`);
    expect(before.status()).toBe(404);

    const approved = await apiPost(admin, adminCsrf, `/api/admin/opportunities/${pending.id}/approve`, {
      reason: 'Approved by the end-to-end test',
    });
    expect(approved.ok(), await approved.text()).toBeTruthy();

    // After approval the public can read it.
    await expect
      .poll(async () => (await anonymous.get(`/api/opportunities/${pending.id}`)).status(), {
        timeout: 20_000,
        message: 'an approved opportunity should become publicly readable',
      })
      .toBe(200);

    // And the decision is on the audit trail with the transition recorded.
    const audit = await (
      await admin.get(`/api/admin/audit?entityType=OPPORTUNITY&entityId=${pending.id}`)
    ).json();
    expect(audit.items.length).toBeGreaterThan(0);
    expect(audit.items[0].action).toBe('APPROVE');
    expect(audit.items[0].newState).toBe('APPROVED');

    // Suspending it takes it straight back out of public view.
    const suspended = await apiPost(admin, adminCsrf, `/api/admin/opportunities/${pending.id}/suspend`, {
      reason: 'Suspended by the end-to-end test',
    });
    expect(suspended.ok()).toBeTruthy();

    await expect
      .poll(async () => (await anonymous.get(`/api/opportunities/${pending.id}`)).status(), {
        timeout: 20_000,
      })
      .toBe(404);
  });

  test('the admin area is closed to everyone else', async ({ baseURL }) => {
    const base = baseURL!;
    const { api: volunteer } = await apiSignIn(base, DEMO.volunteer);
    const anonymous = await (await import('@playwright/test')).request.newContext({ baseURL: base });

    expect((await anonymous.get('/api/admin/overview')).status()).toBe(401);
    expect((await volunteer.get('/api/admin/overview')).status()).toBe(403);
    expect((await volunteer.get('/api/admin/users')).status()).toBe(403);
  });

  test('an administrator can work the queues in the UI', async ({ page }) => {
    await signIn(page, DEMO.admin);

    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Every queue is reachable and renders.
    for (const path of [
      '/admin/organisations',
      '/admin/opportunities',
      '/admin/availability-posts',
      '/admin/media',
      '/admin/reports',
      '/admin/reviews',
      '/admin/users',
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
      // No unhandled error boundary.
      await expect(page.getByText(/something went wrong/i)).toHaveCount(0);
    }
  });
});

/**
 * Drafts an opportunity as the demo organisation, adds a future date and submits it for
 * approval. Returns the pending opportunity, ready for an administrator to decide on.
 */
async function submitOpportunityForApproval(base: string): Promise<{ id: string }> {
  const { api, csrf } = await apiSignIn(base, DEMO.organisation);

  const organisations = await (await api.get('/api/organisations/mine')).json();
  const organisationId = organisations[0].id;

  const reference = await (await api.get('/api/reference/all')).json();
  const activityTypeId = reference.activityTypes[0].id;
  const causeTypeId = reference.causeTypes[0].id;
  const physicalLevelCode = reference.physicalLevels[0].code;

  const created = await apiPost(api, csrf, '/api/opportunities', {
    organisationId,
    details: {
      title: `End-to-end moderation subject ${Date.now()}`,
      summary: 'Created by the end-to-end suite so moderation has something to decide on.',
      description: 'A short description of the work, written so the record is realistic.',
      activityTypeIds: [activityTypeId],
      causeTypeIds: [causeTypeId],
      corporateFriendly: true,
      scheduleType: 'ONE_OFF',
      environment: 'OUTDOOR',
      physicalLevelCode,
      minimumAge: 18,
      under18WithAdult: false,
      dbsRequired: false,
      trainingRequired: false,
      costType: 'FREE',
      minGroupSize: 1,
      maxGroupSize: 10,
      minNoticeDays: 1,
      contactViaPlatform: true,
      venueName: 'End-to-end test site',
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
  });
  expect(created.status(), await created.text()).toBe(201);
  // The create response wraps the opportunity alongside a re-moderation flag.
  const opportunity = (await created.json()).opportunity;

  // An opportunity cannot be submitted without at least one future date.
  const date = new Date();
  date.setDate(date.getDate() + 45);
  const slot = await apiPost(api, csrf, `/api/opportunities/${opportunity.id}/slots`, {
    date: date.toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '14:00',
    capacity: 8,
    minAttendance: 1,
    waitlistEnabled: true,
  });
  expect(slot.status(), await slot.text()).toBe(201);

  const submitted = await apiPost(api, csrf, `/api/opportunities/${opportunity.id}/submit`);
  expect(submitted.ok(), await submitted.text()).toBeTruthy();
  expect((await submitted.json()).moderationStatus).toBe('PENDING_APPROVAL');

  return opportunity;
}
