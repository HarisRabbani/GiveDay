import { expect, request, test } from '@playwright/test';
import { DEMO, apiPost, apiPut, apiSignIn, registerVolunteer } from './support';

/**
 * API-level checks against the running instance.
 *
 * These cover behaviour that is awkward to assert through the browser — the shape of an
 * authenticated session, whether CSRF is genuinely required, whether an idempotent action
 * really is idempotent — and they are the evidence behind several rows of
 * `docs/IMPLEMENTATION_STATUS.md`. The browser flows cover the journeys; this file covers
 * the contract.
 */
test.describe('API contract', () => {
  test('the session is a cookie, and no token is handed to the browser', async ({ baseURL }) => {
    const api = await request.newContext({ baseURL: baseURL! });
    await api.get('/api/auth/csrf');
    const state = await api.storageState();
    const csrf = state.cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')!.value;

    const login = await api.post('/api/auth/login', {
      headers: { 'X-XSRF-TOKEN': csrf },
      data: DEMO.volunteer,
    });
    expect(login.ok(), await login.text()).toBeTruthy();

    // Nothing token-shaped comes back in the body for a client to store.
    const body = await login.text();
    expect(body).not.toMatch(/"(token|accessToken|jwt|bearer|refreshToken)"/i);
    expect(login.headers()['authorization']).toBeUndefined();

    // The session is a cookie, and it is not readable by scripts.
    const cookies = (await api.storageState()).cookies;
    const session = cookies.find((cookie) => cookie.name === 'GIVEDAY_SESSION');
    expect(session, 'a session cookie should be issued').toBeTruthy();
    expect(session!.httpOnly, 'the session cookie must be HttpOnly').toBe(true);

    // And it really does authenticate.
    const me = await (await api.get('/api/auth/me')).json();
    expect(me.email).toBe(DEMO.volunteer.email);
  });

  test('a mutation without the CSRF header is refused', async ({ baseURL }) => {
    const { api } = await apiSignIn(baseURL!, DEMO.volunteer);

    // The same call succeeds elsewhere in this suite when the header is present, so the
    // refusal here is attributable to CSRF and nothing else.
    const withoutHeader = await api.post('/api/saved-searches', {
      data: { name: 'No CSRF header', alertsEnabled: false },
    });
    expect(withoutHeader.status()).toBe(403);
  });

  test('volunteering history is available to the volunteer who earned it', async ({ baseURL }) => {
    const { api } = await apiSignIn(baseURL!, DEMO.volunteer);

    const response = await api.get('/api/my/history');
    expect(response.ok(), await response.text()).toBeTruthy();

    const history = await response.json();
    expect(history).toHaveProperty('items');
    expect(Array.isArray(history.items)).toBe(true);
  });

  test('favouriting is idempotent, and so is removing a favourite', async ({ baseURL }) => {
    const volunteer = await registerVolunteer(baseURL!);
    const { api, csrf } = await apiSignIn(baseURL!, volunteer);

    const search = await (await api.get('/api/opportunities/search?pageSize=1')).json();
    const opportunityId = search.results.items[0].id;

    // Twice — the second call must not fail, and must not create a duplicate.
    for (const attempt of [1, 2]) {
      const response = await apiPost(api, csrf, `/api/favourites/opportunities/${opportunityId}`);
      expect(response.ok(), `favouriting attempt ${attempt}: ${await response.text()}`).toBeTruthy();
    }

    const listed = await (await api.get('/api/favourites/opportunities')).json();
    const matching = listed.items.filter(
      (item: { id?: string; opportunityId?: string }) =>
        item.id === opportunityId || item.opportunityId === opportunityId,
    );
    expect(matching, 'a favourite should be recorded exactly once').toHaveLength(1);

    // Removing twice is equally safe.
    for (const attempt of [1, 2]) {
      const response = await api.delete(`/api/favourites/opportunities/${opportunityId}`, {
        headers: { 'X-XSRF-TOKEN': csrf },
      });
      expect(response.ok(), `unfavouriting attempt ${attempt}`).toBeTruthy();
    }
  });

  test('a saved search stores structured filters rather than a URL', async ({ baseURL }) => {
    const volunteer = await registerVolunteer(baseURL!);
    const { api, csrf } = await apiSignIn(baseURL!, volunteer);

    const created = await apiPost(api, csrf, '/api/saved-searches', {
      name: 'Outdoor work near Manchester',
      textQuery: 'garden',
      locationLabel: 'Manchester',
      radiusKm: 25,
      groupSize: 2,
      alertsEnabled: false,
    });
    expect(created.status(), await created.text()).toBe(201);
    const saved = await created.json();

    // The filters come back as fields, not as a query string to be re-parsed.
    expect(saved.locationLabel).toBe('Manchester');
    expect(saved.textQuery).toBe('garden');
    expect(saved.radiusKm).toBe(25);
    expect(saved.groupSize).toBe(2);
    // Nothing that looks like a stored query string — the filters are columns, not a URL.
    expect(JSON.stringify(saved)).not.toMatch(/\?[a-z]+=/i);

    // And it can be re-run as a live search.
    const rerun = await apiPost(api, csrf, `/api/saved-searches/${saved.id}/run`);
    expect(rerun.ok(), await rerun.text()).toBeTruthy();

    await api.delete(`/api/saved-searches/${saved.id}`, { headers: { 'X-XSRF-TOKEN': csrf } });
  });

  test('a volunteer can read and update their own profile and notification preferences', async ({
    baseURL,
  }) => {
    const volunteer = await registerVolunteer(baseURL!);
    const { api, csrf } = await apiSignIn(baseURL!, volunteer);

    const profile = await (await api.get('/api/profile')).json();
    expect(profile).toBeTruthy();

    const updated = await apiPut(api, csrf, '/api/profile', {
      ...profile,
      homeTown: 'Sheffield',
    });
    expect(updated.ok(), await updated.text()).toBeTruthy();
    expect((await updated.json()).homeTown).toBe('Sheffield');

    const preferences = await (await api.get('/api/profile/notification-preferences')).json();
    expect(preferences).toBeTruthy();

    // Turning an email preference off must persist, so a volunteer can genuinely opt out.
    const [firstKey] = Object.keys(preferences).filter((key) => typeof preferences[key] === 'boolean');
    expect(firstKey, 'there should be at least one boolean preference').toBeTruthy();

    const changed = await apiPut(api, csrf, '/api/profile/notification-preferences', {
      ...preferences,
      [firstKey]: !preferences[firstKey],
    });
    expect(changed.ok(), await changed.text()).toBeTruthy();
    expect((await changed.json())[firstKey]).toBe(!preferences[firstKey]);
  });

  test('a volunteer can download their own data', async ({ baseURL }) => {
    const { api } = await apiSignIn(baseURL!, DEMO.volunteer);

    const response = await api.get('/api/profile/export');
    expect(response.ok(), await response.text()).toBeTruthy();

    const exported = await response.json();
    // The export is the volunteer's own record, not someone else's and not an empty stub.
    expect(JSON.stringify(exported)).toContain(DEMO.volunteer.email);
  });

  test('the admin overview reports real counts and every queue answers', async ({ baseURL }) => {
    const { api } = await apiSignIn(baseURL!, DEMO.admin);

    const overview = await (await api.get('/api/admin/overview')).json();
    const numbers = Object.values(overview).filter((value) => typeof value === 'number');
    expect(numbers.length, 'the overview should report counts').toBeGreaterThan(0);
    expect(
      numbers.some((value) => (value as number) > 0),
      'demo data should make at least one count non-zero',
    ).toBe(true);

    for (const queue of [
      '/api/admin/organisations',
      '/api/admin/opportunities',
      '/api/admin/availability-posts',
      '/api/admin/media',
      '/api/admin/reports',
      '/api/admin/reviews',
      '/api/admin/users',
      '/api/admin/audit',
    ]) {
      const response = await api.get(`${queue}?pageSize=5`);
      expect(response.ok(), `${queue} returned ${response.status()}`).toBeTruthy();
      expect(await response.json()).toHaveProperty('items');
    }
  });

  test('the reverse marketplace is closed to unverified callers', async ({ baseURL }) => {
    // Discovery is always scoped to the organisation doing the discovering, so the caller
    // names it and the service checks their membership of it and its verified status.
    const { api: organisation } = await apiSignIn(baseURL!, DEMO.organisation);
    const organisations = await (await organisation.get('/api/organisations/mine')).json();
    const organisationId = organisations[0].id;
    const query = `/api/availability-posts/search?organisationId=${organisationId}&pageSize=5`;

    const anonymous = await request.newContext({ baseURL: baseURL! });
    expect((await anonymous.get(query)).status()).toBe(401);

    // A volunteer is authenticated, but is not a member of that organisation.
    const { api: volunteer } = await apiSignIn(baseURL!, DEMO.volunteer);
    expect((await volunteer.get(query)).status()).toBe(403);

    // The organisation itself is verified, so discovery is open to it.
    const allowed = await organisation.get(query);
    expect(allowed.ok(), await allowed.text()).toBeTruthy();
  });

  test('every booking status in the domain is reachable through the API', async ({ baseURL }) => {
    const { api } = await apiSignIn(baseURL!, DEMO.organisation);
    const organisations = await (await api.get('/api/organisations/mine')).json();
    const organisationId = organisations[0].id;

    // The filter must accept each documented status rather than rejecting it as unknown.
    for (const status of [
      'REQUESTED',
      'ACCEPTED',
      'DECLINED',
      'WITHDRAWN',
      'CANCELLED',
      'COMPLETED',
      'NO_SHOW',
    ]) {
      const response = await api.get(
        `/api/organisations/${organisationId}/bookings?status=${status}&pageSize=1`,
      );
      expect(response.ok(), `status ${status} was rejected: ${await response.text()}`).toBeTruthy();
    }
  });
});
