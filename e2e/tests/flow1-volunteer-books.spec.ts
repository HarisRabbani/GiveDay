import { expect, test } from '@playwright/test';
import { apiPost, apiSignIn, registerVolunteer, signIn } from './support';

/**
 * Flow 1 — a volunteer finds something to do and asks to join.
 *
 * Signs in, searches with real filters, opens an opportunity, requests a booking, and
 * sees the request afterwards in their own area.
 */
test.describe('Flow 1: volunteer searches and requests a booking', () => {
  test('search, filter, open an opportunity and request a place', async ({ page, baseURL }) => {
    // A fresh account, so this booking cannot collide with one the demo seed already made.
    const volunteer = await registerVolunteer(baseURL!);
    await signIn(page, volunteer);

    await page.goto('/opportunities');

    // Filter the way the product is meant to be used: a place and a team size.
    await page.getByTestId('search-location').fill('Manchester');
    await page.getByTestId('search-group-size').fill('2');
    await page.getByTestId('search-submit').click();

    const results = page.getByTestId('search-results');
    await expect(results).toBeVisible();

    const cards = page.getByTestId('opportunity-card');
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    const resultCount = await cards.count();
    expect(resultCount).toBeGreaterThan(0);

    // Every card must answer the practical questions without opening it.
    const firstCard = cards.first();
    await expect(firstCard).toContainText(/\d/); // a date or a capacity figure

    await firstCard.click();
    await expect(page).toHaveURL(/\/opportunities\/[0-9a-f-]{36}/);
    await expect(page.getByTestId('opportunity-title')).toBeVisible();

    // Pick the date furthest out, which comfortably clears any minimum notice period the
    // organisation has set. An earlier date can be legitimately refused, and that refusal
    // is covered by the backend tests rather than here.
    const slots = page.getByTestId('slot-option');
    await expect(slots.first()).toBeVisible({ timeout: 20_000 });
    await slots.last().click();

    const partySize = page.getByTestId('party-size');
    if (await partySize.isVisible()) {
      await partySize.fill('1');
    }

    await page.getByTestId('request-booking').click();

    // Surface the real reason if the request was refused, instead of a bare timeout.
    const confirmation = page.getByTestId('booking-confirmation');
    const alert = page.getByRole('alert');
    await expect
      .poll(
        async () => {
          if (await confirmation.isVisible().catch(() => false)) return 'confirmed';
          if (
            await alert
              .first()
              .isVisible()
              .catch(() => false)
          ) {
            return `refused: ${await alert.first().innerText()}`;
          }
          return 'waiting';
        },
        { timeout: 20_000, message: 'the booking request should be confirmed' },
      )
      .toBe('confirmed');

    // The request appears in the volunteer's own area.
    await page.goto('/my/bookings');
    await expect(page.getByTestId('booking-row').first()).toBeVisible({ timeout: 20_000 });

    // Withdraw it again. The test account is reused between runs, and a second request for
    // the same date is correctly refused — leaving the booking in place would make the next
    // run fail for a reason that is not its subject.
    const { api, csrf } = await apiSignIn(baseURL!, volunteer);
    const mine = await (await api.get('/api/bookings/mine?status=REQUESTED&pageSize=50')).json();
    for (const booking of mine.items) {
      await apiPost(api, csrf, `/api/bookings/${booking.id}/withdraw`);
    }
  });

  test('list, map and split views are all reachable', async ({ page }) => {
    await page.goto('/opportunities');

    await page.getByTestId('view-map').click();
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 });

    // The map must actually plot the results. Markers are clustered, so at this zoom the
    // pins may be drawn either individually or as cluster bubbles — require at least one.
    await expect
      .poll(async () => await page.locator('.leaflet-marker-icon, .marker-cluster').count(), {
        timeout: 20_000,
        message: 'the map should plot at least one pin or cluster',
      })
      .toBeGreaterThan(0);

    await page.getByTestId('view-split').click();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByTestId('opportunity-card').first()).toBeVisible();

    // The list is always available, so the map is never the only way to use the page.
    await page.getByTestId('view-list').click();
    await expect(page.getByTestId('opportunity-card').first()).toBeVisible();
  });

  test('a search with no matches explains itself rather than showing a blank page', async ({ page }) => {
    await page.goto('/opportunities');
    await page.getByTestId('search-location').fill('Manchester');
    await page.getByTestId('search-group-size').fill('999');
    await page.getByTestId('search-submit').click();

    await expect(page.getByTestId('search-empty')).toBeVisible({ timeout: 20_000 });
  });
});
