import { expect, request, test } from '@playwright/test';
import { DEMO, apiSignIn } from './support';

/**
 * Flow 5 — the demo dataset.
 *
 * Asserts that the instance under test really was started with demo data: Flyway built the
 * schema, the seed ran, the documented accounts work, and the dataset is comprehensive
 * enough to demonstrate every screen.
 *
 * Idempotency across restarts is proved at the container level (documented in
 * docs/IMPLEMENTATION_STATUS.md) and by DemoDataSeedIntegrationTest; what is checked here
 * is that exactly one seed produced a coherent, complete dataset.
 */
test.describe('Flow 5: demo data mode', () => {
  test('the application is healthy and its schema is migrated', async ({ baseURL }) => {
    const anonymous = await request.newContext({ baseURL: baseURL! });

    const health = await anonymous.get('/actuator/health');
    expect(health.ok()).toBeTruthy();
    expect((await health.json()).status).toBe('UP');

    // Reference data comes from a Flyway migration, so its presence proves the schema built.
    const reference = await (await anonymous.get('/api/reference/all')).json();
    expect(reference.activityTypes).toHaveLength(19);
    expect(reference.causeTypes).toHaveLength(15);
    expect(reference.physicalLevels).toHaveLength(3);
    expect(reference.reportReasons).toHaveLength(8);
  });

  test('all three documented demo accounts can sign in with the right roles', async ({ baseURL }) => {
    const base = baseURL!;

    const { api: volunteer } = await apiSignIn(base, DEMO.volunteer);
    expect((await (await volunteer.get('/api/auth/me')).json()).roles).toContain('VOLUNTEER');

    const { api: organisation } = await apiSignIn(base, DEMO.organisation);
    const orgMe = await (await organisation.get('/api/auth/me')).json();
    expect(orgMe.roles).toContain('ORGANISATION');
    expect(orgMe.organisations.length).toBeGreaterThan(0);

    const { api: admin } = await apiSignIn(base, DEMO.admin);
    expect((await (await admin.get('/api/auth/me')).json()).roles).toContain('PLATFORM_ADMIN');
  });

  test('the dataset is big enough to demonstrate every screen', async ({ baseURL }) => {
    const base = baseURL!;
    const { api: admin } = await apiSignIn(base, DEMO.admin);

    const overview = await (await admin.get('/api/admin/overview')).json();

    expect(overview.totalOrganisations ?? overview.organisations).toBeGreaterThanOrEqual(20);
    expect(overview.totalOpportunities ?? overview.opportunities).toBeGreaterThanOrEqual(60);
    expect(overview.totalUsers ?? overview.users).toBeGreaterThanOrEqual(80);

    // Every moderation queue has something in it, so each admin screen is demonstrable.
    for (const path of [
      '/api/admin/organisations?status=PENDING_VERIFICATION',
      '/api/admin/opportunities?status=PENDING_APPROVAL',
      '/api/admin/availability-posts?status=PENDING_APPROVAL',
      '/api/admin/reports?status=OPEN',
    ]) {
      const queue = await (await admin.get(path)).json();
      expect(queue.totalItems, `${path} should not be empty in demo data`).toBeGreaterThan(0);
    }
  });

  test('public search returns seeded opportunities with real availability', async ({ baseURL }) => {
    const anonymous = await request.newContext({ baseURL: baseURL! });

    const search = await (await anonymous.get('/api/opportunities/search?pageSize=20')).json();
    expect(search.results.totalItems).toBeGreaterThan(0);

    const card = search.results.items[0];
    expect(card.organisation.verified).toBe(true);
    expect(card.nextSlot, 'a searchable opportunity must have a real upcoming date').toBeTruthy();
    expect(new Date(card.nextSlot.date).getTime()).toBeGreaterThanOrEqual(
      new Date(new Date().toDateString()).getTime(),
    );

    // The dataset spans the country, so location search is demonstrable.
    const manchester = await (
      await anonymous.get('/api/opportunities/search?location=Manchester&radiusKm=40')
    ).json();
    expect(manchester.resolvedLocation?.name).toBe('Manchester');
    expect(manchester.results.totalItems).toBeGreaterThan(0);

    // The homepage strip works.
    const featured = await (await anonymous.get('/api/opportunities/featured')).json();
    expect(Array.isArray(featured)).toBe(true);
    expect(featured.length).toBeGreaterThan(0);
  });
});
