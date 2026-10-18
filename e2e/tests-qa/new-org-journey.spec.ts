import { test, expect } from '@playwright/test';
import { DEMO, signIn } from '../tests/support';

/**
 * The journey a new organisation takes.
 *
 * Originally a reproduction: "Register your organisation" led to the volunteer sign-up
 * form, which told the reader to finish "from your dashboard" — and the dashboard offered
 * no way to do it. `organisationsApi.create` existed in the API client and was never
 * called from anywhere. The whole organisation side of the product was unreachable through
 * the website.
 *
 * Now it asserts the journey works, from both ends.
 */

test('an anonymous visitor following the call to action is sent to sign in, then to the form', async ({
  page,
}) => {
  const notes: string[] = [];

  await page.goto('/');
  const cta = page.getByRole('button', { name: /register your organisation/i });
  await expect(cta).toBeVisible();
  await cta.click();
  await page.waitForLoadState('networkidle');

  const url = new URL(page.url());
  notes.push(`landed on: ${url.pathname}${url.search}`);
  expect(url.pathname).toBe('/signin');
  expect(url.searchParams.get('next')).toBe('/org/new');

  console.log('\n===== ANONYMOUS CTA =====');
  for (const n of notes) console.log('  ' + n);
});

test('a signed-in volunteer can reach the form and create an organisation', async ({ page }) => {
  const notes: string[] = [];
  await signIn(page, DEMO.volunteer);

  // The dashboard offers it to anyone not already in an organisation — the place the
  // registration page always claimed it would be.
  await page.goto('/dashboard', { waitUntil: 'networkidle' });
  const me = await page.request.get('/api/auth/me').then((r) => r.json());
  const alreadyInOrg = (me.organisations ?? []).length > 0;
  notes.push(`already in an organisation: ${alreadyInOrg}`);
  if (!alreadyInOrg) {
    await expect(
      page.getByRole('button', { name: /set up your organisation/i }),
      'the dashboard should offer organisation setup',
    ).toBeVisible();
    notes.push('dashboard offers "Set up your organisation"');
  }

  // The header call to action goes straight there for a signed-in visitor.
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /register your organisation/i }).click();
  await page.waitForLoadState('networkidle');
  notes.push(`signed-in CTA landed on: ${new URL(page.url()).pathname}`);
  expect(new URL(page.url()).pathname).toBe('/org/new');

  // And the form actually creates one.
  const name = `QA Journey Trust ${Date.now()}`;
  await page.getByLabel(/organisation name/i).fill(name);
  await page.getByRole('button', { name: /create organisation/i }).click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);

  const landed = new URL(page.url()).pathname;
  notes.push(`after creating: ${landed}`);
  expect(landed, 'should land inside the new organisation area, not on Forbidden').toMatch(
    /^\/org\/[0-9a-f-]{36}\/profile$/,
  );

  // The guards must see the new membership — that is what the refresh() before navigating
  // is for. Landing on Forbidden here would mean the session was still stale.
  const body = await page.locator('body').innerText();
  expect(body).not.toContain('Forbidden');

  const after = await page.request.get('/api/auth/me').then((r) => r.json());
  const created = (after.organisations ?? []).find((o: { name: string }) => o.name === name);
  notes.push(`membership visible on /api/auth/me: ${Boolean(created)} role=${created?.role}`);
  expect(created, 'the new organisation should appear on the session').toBeTruthy();
  expect(created.role).toBe('ADMIN');

  console.log('\n===== SIGNED-IN JOURNEY =====');
  for (const n of notes) console.log('  ' + n);
});
