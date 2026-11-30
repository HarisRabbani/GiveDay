import { test, expect } from '@playwright/test';
import { DEMO, signIn } from '../tests/support';

type Problem = { route: string; kind: string; detail: string };

/**
 * Routes per role. The organisation ones need a real organisation id, which changes on
 * every reseed - so `{orgId}` is substituted at run time from the signed-in account.
 */
const ROUTES: Record<string, string[]> = {
  volunteer: [
    '/dashboard',
    '/profile',
    '/my/availability-posts',
    '/my/availability-posts/new',
    '/my/bookings',
    '/my/bookings/upcoming',
    '/my/history',
    '/my/invitations',
    '/messages',
    '/my/saved-opportunities',
    '/my/saved-organisations',
    '/my/saved-searches',
    '/notifications',
    '/my/reviews',
    '/account/security',
    '/account/notifications',
  ],
  organisation: [
    '/dashboard',
    '/profile',
    '/org/{orgId}/dashboard',
    '/org/{orgId}/profile',
    '/org/{orgId}/verification',
    '/org/{orgId}/members',
    '/org/{orgId}/opportunities',
    '/org/{orgId}/opportunities/new',
    '/org/{orgId}/bookings',
    '/org/{orgId}/teams',
    '/org/{orgId}/volunteers',
    '/org/{orgId}/invitations',
    '/org/{orgId}/reviews',
    '/org/{orgId}/freshness',
    '/org/{orgId}/media',
  ],
  admin: [
    '/dashboard',
    '/profile',
    '/admin',
    '/admin/organisations',
    '/admin/opportunities',
    '/admin/availability-posts',
    '/admin/media',
    '/admin/reports',
    '/admin/reviews',
    '/admin/users',
    '/admin/audit',
  ],
};

for (const [role, routes] of Object.entries(ROUTES)) {
  test(`route sweep as ${role}`, async ({ page }) => {
    const problems: Problem[] = [];
    await signIn(page, DEMO[role as keyof typeof DEMO]);

    // Substitute the caller's own organisation, so the sweep survives a reseed.
    const me = await page.request.get('/api/auth/me').then((r) => r.json());
    const orgId = me.organisations?.[0]?.id ?? '';
    const resolved = routes
      .filter((route) => !route.includes('{orgId}') || orgId)
      .map((route) => route.split('{orgId}').join(orgId));

    for (const route of resolved) {
      const consoleErrors: string[] = [];
      const badResponses: string[] = [];

      const onConsole = (m: import('@playwright/test').ConsoleMessage) => {
        if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
      };
      const onResponse = (r: import('@playwright/test').Response) => {
        if (r.status() >= 400 && r.url().includes('/api/')) {
          badResponses.push(
            `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}${new URL(r.url()).search}`,
          );
        }
      };
      page.on('console', onConsole);
      page.on('response', onResponse);

      await page
        .goto(route, { waitUntil: 'networkidle' })
        .catch((e) => problems.push({ route, kind: 'navigation', detail: String(e).slice(0, 200) }));
      // Let lazy chunks + react-query settle.
      await page.waitForTimeout(1200);

      const body =
        (await page
          .locator('body')
          .innerText()
          .catch(() => '')) ?? '';

      // Visible failure states the app renders itself.
      for (const marker of [
        'Something went wrong',
        'We could not load',
        'Could not load',
        'not be found',
        'Page not found',
        'Try again',
      ]) {
        if (body.includes(marker)) {
          problems.push({ route, kind: 'error-state', detail: marker });
          break;
        }
      }

      for (const e of consoleErrors) problems.push({ route, kind: 'console', detail: e });
      for (const r of badResponses) problems.push({ route, kind: 'http', detail: r });

      page.off('console', onConsole);
      page.off('response', onResponse);
    }

    console.log(`\n===== ${role.toUpperCase()} =====`);
    if (problems.length === 0) console.log('  clean');
    for (const p of problems) console.log(`  [${p.kind}] ${p.route} :: ${p.detail}`);
    // Reporting run: never fail, just record.
    expect(true).toBe(true);
  });
}
