import { expect, test } from '@playwright/test';
import { DEMO, apiPost, apiSignIn, registerVolunteer, signIn } from './support';

/**
 * Flow 2 — an organisation answers a booking request.
 *
 * The request is arranged through the API (making one is flow 1's subject, not this one's),
 * then the organisation accepts it through the UI and the slot's remaining capacity drops.
 *
 * The test creates the request it later accepts, against the organisation it signs in as, so
 * it never depends on the demo seed still holding an unanswered request — repeated runs
 * would otherwise exhaust them.
 */
test.describe('Flow 2: organisation accepts a booking request', () => {
  test('accepting a request reduces the remaining capacity', async ({ page, baseURL }) => {
    const base = baseURL!;

    // The demo organisation account belongs to exactly one organisation.
    const { api: orgApi, csrf: orgCsrf } = await apiSignIn(base, DEMO.organisation);
    const organisations = await (await orgApi.get('/api/organisations/mine')).json();
    const organisationId = organisations[0].id;

    // Arrange: a fresh volunteer requests a place on one of that organisation's dates.
    const volunteer = await registerVolunteer(base);
    const { api: volunteerApi, csrf: volunteerCsrf } = await apiSignIn(base, volunteer);

    const listingResponse = await orgApi.get(
      `/api/opportunities/by-organisation/${organisationId}?pageSize=50`,
    );
    expect(listingResponse.ok()).toBeTruthy();
    const listing = await listingResponse.json();
    expect(listing.items.length, 'the demo organisation should have live opportunities').toBeGreaterThan(0);

    // Not every listed date is bookable — some are full, some fall inside the notice
    // period. Walk the listing until one is genuinely accepted.
    let booking: { id: string; reference: string; slot: { id: string } } | undefined;
    for (const candidate of listing.items) {
      if (!candidate.nextSlot || candidate.nextSlot.remainingCapacity < 1) continue;

      const attempt = await apiPost(volunteerApi, volunteerCsrf, '/api/bookings', {
        opportunityId: candidate.id,
        slotId: candidate.nextSlot.id,
        partySize: Math.max(candidate.minGroupSize, 1),
        volunteerMessage: 'End-to-end test request',
      });
      if (attempt.status() === 201) {
        booking = await attempt.json();
        break;
      }
    }
    expect(booking, 'no date was free for this volunteer to book').toBeTruthy();

    const slotId = booking!.slot.id;
    const remainingBefore = (await (await orgApi.get(`/api/opportunity-slots/${slotId}`)).json())
      .remainingCapacity;

    // Act: the organisation finds that request and accepts it through the UI.
    await signIn(page, DEMO.organisation);
    await page.goto(`/org/${organisationId}/bookings`);

    // Narrow to outstanding requests using the page's own control, the way an
    // organisation would.
    await page.getByLabel('Status').selectOption('REQUESTED');

    const row = page.getByTestId('booking-request-row').filter({ hasText: booking!.reference });
    await expect(row, 'the new request should be listed for the organisation').toBeVisible({
      timeout: 20_000,
    });

    await row.getByTestId('accept-booking').click();

    // A confirmation dialog asks for an optional response message.
    const confirm = page.getByRole('button', { name: /accept|confirm/i }).last();
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.click();
    }

    // Assert: capacity on that date has actually moved, and the booking is confirmed.
    await expect
      .poll(
        async () => {
          const slotResponse = await orgApi.get(`/api/opportunity-slots/${slotId}`);
          if (!slotResponse.ok()) return remainingBefore;
          return (await slotResponse.json()).remainingCapacity;
        },
        { timeout: 20_000, message: 'remaining capacity should fall once a booking is accepted' },
      )
      .toBeLessThan(remainingBefore);

    const accepted = await (await orgApi.get(`/api/bookings/${booking!.id}`)).json();
    expect(accepted.status).toBe('ACCEPTED');

    // Cleanup, so the capacity this run consumed is returned and repeat runs stay honest.
    await apiPost(orgApi, orgCsrf, `/api/bookings/${booking!.id}/cancel`, {
      cancellationReason: 'End-to-end test cleanup',
    });
  });
});
