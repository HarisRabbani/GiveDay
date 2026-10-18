import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { DEMO, signIn } from './support';

/**
 * Automated accessibility checks.
 *
 * Runs axe against the WCAG 2.0/2.1 A and AA rule sets on the pages a visitor and a
 * signed-in volunteer actually use. Automation cannot prove conformance on its own — it
 * catches roughly a third of issues — but it does reliably catch the ones that matter most
 * here: unlabelled controls, insufficient contrast, missing alt text and broken landmark
 * or heading structure.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function scan(page: import('@playwright/test').Page) {
  return new AxeBuilder({ page }).withTags(TAGS).analyze();
}

/** Reports the rule and the offending element, so a failure is actionable. */
function describe(violations: Awaited<ReturnType<typeof scan>>['violations']) {
  return violations
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes[0]?.html ?? ''}`)
    .join('\n  ');
}

test.describe('Accessibility', () => {
  const publicPages = [
    { name: 'home', path: '/' },
    { name: 'opportunity search', path: '/opportunities' },
    { name: 'sign in', path: '/signin' },
    { name: 'register', path: '/register' },
    { name: 'forgotten password', path: '/forgot-password' },
  ];

  for (const { name, path } of publicPages) {
    test(`${name} has no serious or critical accessibility violations`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      const results = await scan(page);
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');

      expect(serious, `\n  ${describe(serious)}`).toEqual([]);
    });
  }

  test('the signed-in volunteer area has no serious or critical violations', async ({ page }) => {
    await signIn(page, DEMO.volunteer);

    for (const path of ['/dashboard', '/my/bookings', '/notifications']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      const results = await scan(page);
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious, `${path}\n  ${describe(serious)}`).toEqual([]);
    }
  });

  test('the search page is keyboard navigable and shows focus', async ({ page }) => {
    await page.goto('/opportunities');
    await page.waitForLoadState('networkidle');

    // Tabbing from the top must reach a real, visible control.
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus-visible, :focus');
    await expect(focused).toBeVisible();

    // And the focused element must be something operable, not a div.
    const tag = await focused.evaluate((el) => el.tagName.toLowerCase());
    expect(['a', 'button', 'input', 'select', 'textarea']).toContain(tag);
  });

  test('the layout works at phone width without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const path of ['/', '/opportunities', '/signin']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      // A couple of pixels of rounding is tolerable; a sideways-scrolling page is not.
      expect(overflow, `${path} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(2);
    }
  });
});
