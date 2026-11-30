import { beforeEach, describe, expect, it } from 'vitest';
import { findById, scalar } from '../../src/db/db.js';
import type { AppUserRow, BookingRow, OpportunityRow, OrganisationRow } from '../../src/domain/rows.js';
import type { ReviewBody } from '../../src/dto/requests.js';
import * as reviewService from '../../src/service/reviewService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday } from '../support/factory.js';
import { truncate, useTestApp } from '../support/testApp.js';

/**
 * Review eligibility. Reviews are the marketplace's trust signal, so they may only come
 * from a booking that actually happened, only from the people who were part of it, and
 * only once. Everything here is an attempt to write a review that should not exist.
 */
describe('review eligibility', () => {
  const ctx = useTestApp();
  let organisation: OrganisationRow;
  let staff: AppUserRow;
  let volunteer: AppUserRow;
  let stranger: AppUserRow;
  let opportunity: OpportunityRow;
  let completed: BookingRow;
  const page = { page: 0, pageSize: 10 };

  beforeEach(async () => {
    await truncate('review', 'booking', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
    organisation = await ctx.factory.verifiedOrganisation('Reviewed Trust');
    staff = await ctx.factory.volunteer('review-staff@example.com');
    await ctx.factory.member(organisation, staff, 'ADMIN');
    volunteer = await ctx.factory.volunteer('reviewer@example.com');
    stranger = await ctx.factory.volunteer('stranger-review@example.com');
    opportunity = await ctx.factory.approvedOpportunity(organisation, 'Reviewable day');
    const past = await ctx.factory.slot(opportunity, daysFromToday(-7), '09:00:00', '15:00:00', 10);
    completed = await ctx.factory.booking(opportunity, past, volunteer, 2, 'COMPLETED');
  });

  function volunteerReview(bookingId: string, overall: number): ReviewBody {
    return {
      bookingId,
      direction: 'VOLUNTEER_TO_ORGANISATION',
      overallRating: overall,
      communicationRating: 5,
      organisationRating: 5,
      accuracyRating: 5,
      reliabilityRating: null,
      preparednessRating: null,
      comment: 'Well organised and genuinely useful.',
    };
  }

  function organisationReview(bookingId: string): ReviewBody {
    return {
      bookingId,
      direction: 'ORGANISATION_TO_VOLUNTEER',
      overallRating: null,
      communicationRating: 5,
      organisationRating: null,
      accuracyRating: null,
      reliabilityRating: 5,
      preparednessRating: 5,
      comment: 'Turned up on time and worked hard.',
    };
  }

  const reviewCount = () => scalar('select count(*) from review');
  const rated = async () => (await findById<OrganisationRow>('organisation', organisation.id))!;

  it('lets the organiser of a completed booking review the organisation', async () => {
    const review = await reviewService.create(volunteer.id, volunteerReview(completed.id, 5));
    expect(review.id).toBeDefined();
    expect(await reviewCount()).toBe(1);
    // The organisation's public rating is recomputed from it.
    const after = await rated();
    expect(after.ratingCount).toBe(1);
    expect(Number(after.ratingAverage)).toBe(5);
  });

  it('refuses a booking that has not been completed', async () => {
    const future = await ctx.factory.slot(opportunity, daysFromToday(14), '09:00:00', '12:00:00', 5);
    const pending = await ctx.factory.booking(opportunity, future, volunteer, 1, 'ACCEPTED');
    await expect(reviewService.create(volunteer.id, volunteerReview(pending.id, 5))).rejects.toBeInstanceOf(ApiException);
    expect(await reviewCount()).toBe(0);
  });

  it('refuses somebody who was not part of the booking', async () => {
    await expect(reviewService.create(stranger.id, volunteerReview(completed.id, 5))).rejects.toBeInstanceOf(ApiException);
    expect(await reviewCount()).toBe(0);
  });

  it('refuses a second review of the same booking in the same direction', async () => {
    await reviewService.create(volunteer.id, volunteerReview(completed.id, 5));
    await expect(reviewService.create(volunteer.id, volunteerReview(completed.id, 4))).rejects.toBeInstanceOf(ApiException);
    expect(await reviewCount()).toBe(1);
  });

  it('keeps the two directions for one booking as separate reviews', async () => {
    await reviewService.create(volunteer.id, volunteerReview(completed.id, 5));
    await reviewService.create(staff.id, organisationReview(completed.id));
    expect(await reviewCount()).toBe(2);
  });

  it("does not let a volunteer write the organisation's private review of themselves", async () => {
    await expect(reviewService.create(volunteer.id, organisationReview(completed.id))).rejects.toBeInstanceOf(ApiException);
  });

  it('restricts private volunteer reputation to verified organisations', async () => {
    await reviewService.create(staff.id, organisationReview(completed.id));
    // A member of a verified organisation may read it.
    expect((await reviewService.listAboutVolunteer(staff.id, volunteer.id, page)).totalItems).toBe(1);
    // Somebody with no verified organisation may not.
    await expect(reviewService.listAboutVolunteer(stranger.id, volunteer.id, page)).rejects.toBeInstanceOf(ApiException);
    const unverified = await ctx.factory.organisation('Unverified Reviewer', 'PENDING_VERIFICATION', 53.48, -2.24, 'Manchester');
    const unverifiedStaff = await ctx.factory.volunteer('unverified-reviewer@example.com');
    await ctx.factory.member(unverified, unverifiedStaff, 'ADMIN');
    await expect(reviewService.listAboutVolunteer(unverifiedStaff.id, volunteer.id, page)).rejects.toBeInstanceOf(ApiException);
  });

  it("never lists private reputation among an organisation's public reviews", async () => {
    await reviewService.create(volunteer.id, volunteerReview(completed.id, 4));
    await reviewService.create(staff.id, organisationReview(completed.id));
    const publicReviews = await reviewService.listForOrganisation(organisation.id, page);
    expect(publicReviews.reviews.totalItems, "only the volunteer's public review is listed").toBe(1);
  });

  it('removes a suspended review from the public rating', async () => {
    const first = await reviewService.create(volunteer.id, volunteerReview(completed.id, 5));
    expect((await rated()).ratingCount).toBe(1);
    const admin = await ctx.factory.admin('rating-admin@example.com');
    await reviewService.applyModerationDecision(admin.id, first.id, 'SUSPEND', 'Suspended by the test');
    expect((await rated()).ratingCount).toBe(0);
  });

  it('offers completed bookings awaiting a review to the volunteer', async () => {
    expect(await reviewService.listPending(volunteer.id)).toHaveLength(1);
    await reviewService.create(volunteer.id, volunteerReview(completed.id, 5));
    expect(await reviewService.listPending(volunteer.id)).toHaveLength(0);
  });
});
