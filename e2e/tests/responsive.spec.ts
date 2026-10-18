import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEMO, apiSignIn, signIn } from './support';

/**
 * Responsive behaviour at the three breakpoints the design targets.
 *
 * The check that matters on a small screen is that nothing forces the page sideways: a
 * horizontally scrolling page is the usual symptom of a fixed width, an unwrapped table or
 * an oversized image, and it makes a page genuinely hard to use on a phone. At every size
 * the page must also render its own heading, so a layout that collapses to nothing fails
 * rather than passes quietly.
 */

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 }, // iPhone 14
  { name: 'tablet', width: 820, height: 1180 }, // iPad Air, portrait
  { name: 'desktop', width: 1440, height: 900 },
] as const;

/** Pixels of overflow tolerated — sub-pixel rounding is normal, a scrollbar is not. */
const OVERFLOW_TOLERANCE = 2;

async function assertLaysOutCleanly(page: Page, path: string, label: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');

  // The page rendered something of its own, rather than an empty shell.
  await expect(page.getByRole('heading', { level: 1 }).first(), `${label} has no heading`).toBeVisible({
    timeout: 20_000,
  });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${label} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(
    OVERFLOW_TOLERANCE,
  );

  // No element sticks out past the viewport either — a page can avoid document-level
  // overflow and still clip a card off the right-hand edge. A region that scrolls
  // horizontally on purpose (a wide data table in an `overflow-x-auto` wrapper) is a
  // deliberate, usable pattern, so anything inside one is exempt.
  const widest = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;

    const insideScrollableRegion = (element: Element) => {
      let node: Element | null = element.parentElement;
      while (node && node !== document.body) {
        const overflowX = getComputedStyle(node).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden') return true;
        node = node.parentElement;
      }
      return false;
    };

    let worst = 0;
    let culprit = '';
    for (const element of Array.from(document.body.querySelectorAll('*'))) {
      const box = element.getBoundingClientRect();
      // Ignore zero-width nodes and anything deliberately positioned off-screen
      // (closed drawers, skip links).
      if (box.width === 0 || box.left < 0) continue;
      if (insideScrollableRegion(element)) continue;

      const past = box.right - limit;
      if (past > worst) {
        worst = past;
        culprit = `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`;
      }
    }
    return { worst: Math.round(worst), culprit };
  });
  expect(
    widest.worst,
    `${label} has an element extending ${widest.worst}px past the viewport (${widest.culprit})`,
  ).toBeLessThanOrEqual(OVERFLOW_TOLERANCE);
}

test.describe('Responsive layout', () => {
  for (const viewport of VIEWPORTS) {
    test(`public screens lay out cleanly at ${viewport.name} width`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      // A real opportunity, so the detail page is exercised with real content rather than
      // an empty state.
      const anonymous = await (
        await import('@playwright/test')
      ).request.newContext({
        baseURL: baseURL!,
      });
      const search = await (await anonymous.get('/api/opportunities/search?pageSize=1')).json();
      const opportunityId = search.results.items[0]?.id;
      expect(opportunityId, 'demo data should contain an opportunity to open').toBeTruthy();

      await assertLaysOutCleanly(page, '/', `home @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/opportunities', `search @ ${viewport.name}`);
      await assertLaysOutCleanly(page, `/opportunities/${opportunityId}`, `detail @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/signin', `sign in @ ${viewport.name}`);
    });

    test(`volunteer screens lay out cleanly at ${viewport.name} width`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await signIn(page, DEMO.volunteer);

      await assertLaysOutCleanly(page, '/my/bookings', `bookings @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/messages', `messaging @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/my/history', `history @ ${viewport.name}`);
    });

    test(`admin screens lay out cleanly at ${viewport.name} width`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await signIn(page, DEMO.admin);

      await assertLaysOutCleanly(page, '/admin', `admin overview @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/admin/opportunities', `admin queue @ ${viewport.name}`);
      await assertLaysOutCleanly(page, '/admin/users', `admin users @ ${viewport.name}`);
    });

    test(`organisation screens lay out cleanly at ${viewport.name} width`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      const { api } = await apiSignIn(baseURL!, DEMO.organisation);
      const organisations = await (await api.get('/api/organisations/mine')).json();
      const orgId = organisations[0].id;

      await signIn(page, DEMO.organisation);

      await assertLaysOutCleanly(page, `/org/${orgId}/dashboard`, `org dashboard @ ${viewport.name}`);
      await assertLaysOutCleanly(page, `/org/${orgId}/bookings`, `org bookings @ ${viewport.name}`);
      await assertLaysOutCleanly(page, `/org/${orgId}/opportunities`, `org opportunities @ ${viewport.name}`);
    });
  }
});
