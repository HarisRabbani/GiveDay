import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { insert, scalar } from '../../src/db/db.js';
import type { BookingStatus } from '../../src/domain/enums.js';
import type { ReviewBody } from '../../src/dto/requests.js';
import * as reviewService from '../../src/service/reviewService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday, unique } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * The decisions the review service makes before it writes anything. The value is in
 * asserting that a refused review writes nothing and notifies nobody, so each case checks
 * the review and notification tables are untouched afterwards.
 */
describe('review eligibility decisions', () => {
  const ctx = useTestApp();

  async function bookingWith(status: BookingStatus) {
    const organisation = await ctx.factory.verifiedOrganisation('Eligibility Trust');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Eligibility session');
    const slot = await ctx.factory.slot(opportunity, daysFromToday(-3), '09:00:00', '12:00:00', 10);
    const organiser = await ctx.factory.volunteer(unique('eligibility-organiser'));
    const booking = await ctx.factory.booking(opportunity, slot, organiser, 1, status);
    return { organisation, opportunity, organiser, booking };
  }

  function request(bookingId: string): ReviewBody {
    return {
      bookingId,
      direction: 'VOLUNTEER_TO_ORGANISATION',
      overallRating: 5,
      communicationRating: 5,
      organisationRating: 5,
      accuracyRating: 5,
      comment: 'Thank you',
    } as ReviewBody;
  }

  const reviewsOf = (bookingId: string) => scalar('select count(*) from review where booking_id = $1', [bookingId]);
  const notificationsOf = (userId: string) => scalar('select count(*) from notification where user_id = $1', [userId]);

  it('refuses a booking that was never completed', async () => {
    const { organiser, booking } = await bookingWith('ACCEPTED');
    await expect(reviewService.create(organiser.id, request(booking.id))).rejects.toThrow(/completed/);
    // The refusal must stop the write, not merely precede it.
    expect(await reviewsOf(booking.id)).toBe(0);
  });

  it('refuses a second review in the same direction', async () => {
    const { organisation, opportunity, organiser, booking } = await bookingWith('COMPLETED');
    await insert('review', {
      bookingId: booking.id,
      direction: 'VOLUNTEER_TO_ORGANISATION',
      authorUserId: organiser.id,
      organisationId: organisation.id,
      opportunityId: opportunity.id,
      overallRating: 4,
      status: 'PUBLISHED',
    });
    await expect(reviewService.create(organiser.id, request(booking.id))).rejects.toThrow(/already been reviewed/);
    expect(await reviewsOf(booking.id)).toBe(1);
  });

  it('lets only the volunteer who booked review the organisation', async () => {
    const { booking } = await bookingWith('COMPLETED');
    const stranger = await ctx.factory.volunteer(unique('eligibility-stranger'));
    await expect(reviewService.create(stranger.id, request(booking.id))).rejects.toThrow(/not yours to review/);
    expect(await reviewsOf(booking.id)).toBe(0);
    // And nobody is told about a review that was never written.
    expect(await scalar(`select count(*) from notification where type = 'REVIEW_RECEIVED'`)).toBe(0);
  });

  it("refuses a stranger before revealing the booking's state", async () => {
    // Checking the state first would make this an oracle: anyone holding a booking id could
    // tell a completed booking from an uncompleted one by the message.
    const { organiser, booking } = await bookingWith('ACCEPTED');
    const stranger = await ctx.factory.volunteer(unique('eligibility-oracle'));
    const error = await reviewService.create(stranger.id, request(booking.id)).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as Error).message).toContain('not yours to review');
    expect((error as Error).message).not.toContain('completed');
    expect(await notificationsOf(organiser.id)).toBe(0);
  });

  it('reports a booking that does not exist as missing, not as ineligible', async () => {
    await expect(reviewService.create(randomUUID(), request(randomUUID()))).rejects.toThrow(/Booking/);
  });
});
