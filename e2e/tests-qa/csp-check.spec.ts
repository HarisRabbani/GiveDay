import { test, expect } from '@playwright/test';

/**
 * The Content-Security-Policy added for finding 12 is the one change that can break a page
 * silently: a blocked script or tile shows up only in the console. The map is the page that
 * matters, because it is the only thing loading from an origin other than this one.
 */
test('the CSP blocks nothing the app actually needs', async ({ page }) => {
  const violations: string[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (m) => {
    const text = m.text();
    if (/content security policy|refused to (load|execute|connect)/i.test(text)) violations.push(text);
    else if (m.type() === 'error') consoleErrors.push(text.slice(0, 200));
  });
  page.on('requestfailed', (r) => failedRequests.push(`${r.failure()?.errorText} ${r.url().slice(0, 100)}`));

  for (const path of ['/', '/opportunities', '/signin', '/register']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
  }

  // The map view, which loads OpenStreetMap tiles.
  await page.goto('/opportunities', { waitUntil: 'networkidle' });
  const mapToggle = page.getByRole('button', { name: /map|split/i }).first();
  if (await mapToggle.count()) {
    await mapToggle.click();
    await page.waitForTimeout(2500);
  }
  const tiles = await page.locator('img.leaflet-tile').count();

  const header = await page.request.get('/').then((r) => r.headers()['content-security-policy']);

  console.log('\n===== CSP =====');
  console.log('  header present:', Boolean(header));
  console.log('  leaflet tiles rendered:', tiles);
  console.log('  CSP violations:', violations.length, violations.slice(0, 3));
  console.log('  other console errors:', consoleErrors.length, consoleErrors.slice(0, 3));
  console.log('  failed requests:', failedRequests.length, failedRequests.slice(0, 3));

  expect(violations, 'the CSP should not block anything the app needs').toEqual([]);
  expect(header).toBeTruthy();
});
