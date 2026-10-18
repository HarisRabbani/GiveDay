import { expect, request, test } from '@playwright/test';
import { DEMO, apiPost, apiSignIn, signIn } from './support';

/**
 * Flow 8 — a volunteer reviews an organisation after taking part.
 *
 * A review is only permitted from a COMPLETED booking, and a booking can only be completed
 * once its date has passed — so a completed session cannot be manufactured through the API
 * alone. This flow therefore uses the demo data's own volunteering history, which includes
 * past sessions awaiting a review.
 *
 * The review is deleted again at the end. Reviewing is one-per-booking, so without that the
 * pool of eligible sessions would shrink with every run until the flow had nothing left to
 * review.
 */
test.describe('Flow 8: leaving a review', () => {
  test('a volunteer reviews a completed session, and the public sees it', async ({ page, baseURL }) => {
    const base = baseURL!;
    const { api, csrf } = await apiSignIn(base, DEMO.volunteer);

    const pending = await (await api.get('/api/reviews/pending')).json();
    const items = pending.items ?? pending;

    // Reviewing is once per booking and a completed session cannot be manufactured
    // through the API — completion requires the date to have passed — so this flow
    // borrows the seed's own pool of reviewable sessions. It puts back what it takes
    // (see the delete at the end), but anything else that consumes the pool, a developer
    // clicking through or a second run against the same database, can still empty it.
    // Skipping with the real reason beats failing with a message that blames the seed.
    test.skip(
      !Array.isArray(items) || items.length === 0,
      'No completed session is awaiting a review. The demo pool has been used up — ' +
        'rebuild the database (docker compose down -v, then reseed) to restore it.',
    );

    const subject = items[0];
    const opportunityId = subject.opportunity.id;

    const comment = `Well organised and genuinely useful work ${Date.now()}`;

    // Act: leave the review through the UI, the way a volunteer would.
    await signIn(page, DEMO.volunteer);
    await page.goto('/my/reviews');

    const leaveReview = page.getByRole('button', { name: /leave a review/i }).first();
    await expect(leaveReview, 'a completed session should be waiting for a review').toBeVisible({
      timeout: 20_000,
    });
    await leaveReview.click();

    // The form stays shut until every required rating is given, so a volunteer is never
    // invited to submit something the server will refuse.
    const submit = page.getByRole('button', { name: /submit review/i });
    await expect(submit).toBeDisabled();

    // Every rating is required — the server refuses a review missing any of them, so the
    // form keeps the button shut until all four are given.
    for (const group of [
      'Overall rating',
      'Communication rating',
      'Organisation rating',
      'Accuracy rating',
    ]) {
      await page
        .getByRole('radiogroup', { name: group })
        .first()
        .getByRole('radio', { name: '5 stars' })
        .click();
    }
    await page
      .getByLabel(/comment|anything else|tell/i)
      .first()
      .fill(comment);

    await expect(submit).toBeEnabled();

    // Wait for the request the button is supposed to make, so a click that silently does
    // nothing fails here with a clear reason rather than later.
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/reviews') && r.request().method() === 'POST', {
        timeout: 20_000,
      }),
      submit.click(),
    ]);
    expect(response.status(), await response.text()).toBe(201);

    // The review is recorded against this volunteer.
    let reviewId: string | undefined;
    await expect
      .poll(
        async () => {
          const mine = await (await api.get('/api/reviews/mine?pageSize=50')).json();
          const found = (mine.items ?? []).find(
            (review: { comment?: string; id: string }) => review.comment === comment,
          );
          reviewId = found?.id;
          return Boolean(found);
        },
        { timeout: 20_000, message: 'the review should be saved against the volunteer' },
      )
      .toBe(true);

    // Assert: the public can read it, which is the whole point of leaving one.
    const anonymous = await request.newContext({ baseURL: base });
    await expect
      .poll(
        async () => {
          const response = await anonymous.get(`/api/opportunities/${opportunityId}/reviews?pageSize=50`);
          if (!response.ok()) return '';
          return JSON.stringify(await response.json());
        },
        { timeout: 20_000, message: 'the review should appear on the public listing' },
      )
      .toContain(comment);

    // Cleanup: remove it so the next run finds the same session eligible again. A volunteer
    // may delete their own review, so this uses the same route a user would.
    expect(reviewId).toBeTruthy();
    const deleted = await api.delete(`/api/reviews/${reviewId}`, {
      headers: { 'X-XSRF-TOKEN': csrf },
    });
    expect(deleted.ok(), await deleted.text()).toBeTruthy();
  });

  test('a session that never happened cannot be reviewed', async ({ baseURL }) => {
    const base = baseURL!;
    const { api, csrf } = await apiSignIn(base, DEMO.volunteer);

    // Ratings only mean anything if they come from people who actually turned up, so the
    // rule is asserted rather than assumed.
    const search = await (await api.get('/api/opportunities/search?pageSize=1')).json();
    const notABooking = search.results.items[0].id;

    const refused = await apiPost(api, csrf, '/api/reviews', {
      bookingId: notABooking,
      direction: 'VOLUNTEER_TO_ORGANISATION',
      overallRating: 5,
      comment: 'Should never be accepted',
    });
    expect(refused.ok()).toBeFalsy();
  });
});
