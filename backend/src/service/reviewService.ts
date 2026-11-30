import * as moderationAudit from '../admin/moderationAudit.js';
import { exists, findById, insert, isUniqueViolation, query, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { ModerationActionType, ReviewStatus } from '../domain/enums.js';
import type { BookingRow, OpportunityRow, OrganisationRow, ReviewRow } from '../domain/rows.js';
import { emptyPage, mapPage } from '../dto/page.js';
import type { ReviewBody } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import { activeMemberIds, toOpportunitySummary } from '../mapper/bookingMapper.js';
import { toOrganisationSummaryDto } from '../mapper/organisationMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import { ApiException } from '../support/apiException.js';
import * as access from './organisationAccess.js';

/**
 * Reviews of a completed booking, in either direction.
 *
 * Eligibility is the point of this module: a review can only be written from a COMPLETED
 * booking, only by the right party, and only once per (booking, direction). The
 * organisation-to-volunteer direction is a private reputation signal - never surfaced by a
 * public endpoint, only ever shown to a verified organisation, and only when the volunteer
 * has opted in.
 */

/** A review joined with the names its response shows. */
type ReviewView = ReviewRow & {
  bookingReference: string;
  authorDisplayName: string;
  organisationName: string;
  opportunityTitle: string;
  subjectDisplayName: string | null;
};

const REVIEW_VIEW = `select r.*, b.reference as booking_reference, a.display_name as author_display_name,
        o.name as organisation_name, p.title as opportunity_title, s.display_name as subject_display_name
   from review r
   join booking b on b.id = r.booking_id
   join app_user a on a.id = r.author_user_id
   join organisation o on o.id = r.organisation_id
   join opportunity p on p.id = r.opportunity_id
   left join app_user s on s.id = r.subject_user_id`;

export function toReviewResponse(review: ReviewView) {
  return {
    id: review.id,
    bookingId: review.bookingId,
    bookingReference: review.bookingReference,
    direction: review.direction,
    authorUserId: review.authorUserId,
    authorDisplayName: review.authorDisplayName,
    organisationId: review.organisationId,
    organisationName: review.organisationName,
    opportunityId: review.opportunityId,
    opportunityTitle: review.opportunityTitle,
    subjectUserId: review.subjectUserId,
    subjectDisplayName: review.subjectDisplayName,
    overallRating: review.overallRating,
    communicationRating: review.communicationRating,
    organisationRating: review.organisationRating,
    accuracyRating: review.accuracyRating,
    reliabilityRating: review.reliabilityRating,
    preparednessRating: review.preparednessRating,
    comment: review.comment,
    status: review.status,
    createdAt: review.createdAt,
  };
}

async function viewOf(reviewId: string): Promise<ReviewView> {
  return (await queryOne<ReviewView>(`${REVIEW_VIEW} where r.id = $1`, [reviewId]))!;
}

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

function requireRating(value: number | null, what: string): void {
  if (value === null || value < 1 || value > 5) {
    throw ApiException.unprocessable('review.rating_required', `Give ${what} from 1 to 5`);
  }
}

function duplicate(): ApiException {
  return ApiException.conflict('review.duplicate', 'This booking has already been reviewed');
}

export async function create(userId: string, request: ReviewBody) {
  return transaction(async () => {
    const booking = await findById<BookingRow>('booking', request.bookingId!);
    if (!booking) {
      throw ApiException.notFound('Booking');
    }
    const opportunity = (await findById<OpportunityRow>('opportunity', booking.opportunityId))!;
    // Establish that the caller has anything to do with this booking before saying a word
    // about its state. Checking the state first turns the endpoint into an oracle: anyone
    // holding a booking id would learn whether it is completed, whoever it belongs to.
    const organiser = booking.organiserUserId === userId;
    const hosted = await access.isMember(userId, opportunity.organisationId);
    if (!organiser && !hosted) {
      throw ApiException.forbidden('This booking is not yours to review');
    }
    if (booking.status !== 'COMPLETED') {
      throw ApiException.conflict('review.not_completed', 'Only a completed booking can be reviewed');
    }
    if (
      await exists('select 1 from review where booking_id = $1 and direction = $2', [booking.id, request.direction])
    ) {
      throw duplicate();
    }
    const review: Partial<ReviewRow> = {
      bookingId: booking.id,
      direction: request.direction!,
      organisationId: opportunity.organisationId,
      opportunityId: opportunity.id,
      status: 'PUBLISHED',
      comment: blankToNull(request.comment),
    };
    if (request.direction === 'VOLUNTEER_TO_ORGANISATION') {
      if (!organiser) {
        throw ApiException.forbidden('Only the person who booked this session can review it');
      }
      requireRating(request.overallRating, 'an overall rating');
      requireRating(request.communicationRating, 'a communication rating');
      requireRating(request.organisationRating, 'an organisation rating');
      requireRating(request.accuracyRating, 'an accuracy rating');
      Object.assign(review, {
        authorUserId: booking.organiserUserId,
        overallRating: request.overallRating,
        communicationRating: request.communicationRating,
        organisationRating: request.organisationRating,
        accuracyRating: request.accuracyRating,
      });
    } else {
      if (!hosted) {
        throw ApiException.forbidden('Only a member of this organisation can review the volunteer');
      }
      requireRating(request.communicationRating, 'a communication rating');
      requireRating(request.reliabilityRating, 'a reliability rating');
      requireRating(request.preparednessRating, 'a preparedness rating');
      Object.assign(review, {
        authorUserId: userId,
        subjectUserId: booking.organiserUserId,
        communicationRating: request.communicationRating,
        reliabilityRating: request.reliabilityRating,
        preparednessRating: request.preparednessRating,
      });
    }
    let saved: ReviewRow;
    try {
      saved = await insert<ReviewRow>('review', review as ReviewRow);
    } catch (error) {
      // A concurrent request won the race against the pre-check above.
      if (isUniqueViolation(error, 'ux_review_booking_direction')) {
        throw duplicate();
      }
      throw error;
    }
    await recomputeRatings(saved.organisationId, saved.opportunityId);
    const view = await viewOf(saved.id);
    await notifySubject(view);
    return toReviewResponse(view);
  });
}

/** Moderation of one review, in the same shape as for opportunities. */
export async function applyModerationDecision(
  adminUserId: string,
  reviewId: string,
  action: ModerationActionType,
  reason: string | null,
): Promise<void> {
  await transaction(async () => {
    const review = await requireReview(reviewId);
    const previous = review.status;
    let next: ReviewStatus;
    switch (action) {
      case 'APPROVE':
      case 'RESTORE':
        next = 'PUBLISHED';
        break;
      case 'SUSPEND':
        next = 'SUSPENDED';
        break;
      case 'REJECT':
      case 'ARCHIVE':
        next = 'REMOVED';
        break;
      default:
        throw ApiException.badRequest('review.unsupported_action', 'A review can only be published, suspended or removed');
    }
    review.status = next;
    review.moderationReason = reason;
    await update('review', review);
    await moderationAudit.record(adminUserId, 'REVIEW', reviewId, action, previous, next, reason);
    await recomputeRatings(review.organisationId, review.opportunityId);
  });
}

export async function deleteReview(userId: string, isAdmin: boolean, reviewId: string): Promise<void> {
  await transaction(async () => {
    const review = await requireReview(reviewId);
    if (!isAdmin && review.authorUserId !== userId) {
      throw ApiException.forbidden('You cannot delete this review');
    }
    await query('delete from review where id = $1', [review.id]);
    await recomputeRatings(review.organisationId, review.opportunityId);
  });
}

// ------------------------------------------------------------------ reads

/** The aggregate rating shown beside a page of reviews: average, count and 1-5 spread. */
async function breakdown(column: 'organisation_id' | 'opportunity_id', id: string) {
  const aggregate = (await queryOne<{ average: number | null; count: number }>(
    `select round(avg(overall_rating)::numeric, 2) as average, count(*)::int as count from review
      where ${column} = $1 and direction = 'VOLUNTEER_TO_ORGANISATION' and status = 'PUBLISHED'
        and overall_rating is not null`,
    [id],
  ))!;
  const rows = await query<{ overallRating: number; count: number }>(
    `select overall_rating, count(*)::int as count from review
      where ${column} = $1 and direction = 'VOLUNTEER_TO_ORGANISATION' and status = 'PUBLISHED'
        and overall_rating is not null group by overall_rating`,
    [id],
  );
  const spread: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  for (const row of rows) {
    spread[String(row.overallRating)] = row.count;
  }
  return {
    average: aggregate.count === 0 ? null : aggregate.average,
    count: aggregate.count,
    breakdown: spread,
  };
}

async function publicReviews(column: 'organisation_id' | 'opportunity_id', id: string, paging: Paging) {
  const page = await pagedQuery<ReviewView>(
    `${REVIEW_VIEW} where r.${column} = $1 and r.direction = 'VOLUNTEER_TO_ORGANISATION' and r.status = 'PUBLISHED'`,
    [id],
    'r.created_at desc, r.id desc',
    paging,
  );
  return { reviews: await mapPage(page, toReviewResponse), rating: await breakdown(column, id) };
}

export async function listForOpportunity(opportunityId: string, paging: Paging) {
  return publicReviews('opportunity_id', opportunityId, paging);
}

export async function listForOrganisation(organisationId: string, paging: Paging) {
  return publicReviews('organisation_id', organisationId, paging);
}

export async function listMine(userId: string, paging: Paging) {
  const page = await pagedQuery<ReviewView>(
    `${REVIEW_VIEW} where r.author_user_id = $1`,
    [userId],
    'r.created_at desc, r.id desc',
    paging,
  );
  return mapPage(page, toReviewResponse);
}

/** Completed bookings the caller has not yet written a volunteer review for. */
export async function listPending(userId: string) {
  const bookings = await query<BookingRow & { slotDate: string }>(
    `select b.*, s.slot_date from booking b join opportunity_slot s on s.id = b.slot_id
      where b.organiser_user_id = $1 and b.status = 'COMPLETED'
        and not exists (select 1 from review r where r.booking_id = b.id and r.direction = 'VOLUNTEER_TO_ORGANISATION')
      order by s.slot_date desc, b.id desc`,
    [userId],
  );
  const pending = [];
  for (const booking of bookings) {
    const opportunity = (await findById<OpportunityRow>('opportunity', booking.opportunityId))!;
    const organisation = (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
    pending.push({
      bookingId: booking.id,
      bookingReference: booking.reference,
      opportunity: await toOpportunitySummary(opportunity),
      organisation: toOrganisationSummaryDto(organisation),
      slotDate: booking.slotDate,
    });
  }
  return pending;
}

/** Private reputation: visible only to a member of a verified organisation. */
export async function listAboutVolunteer(callerId: string, subjectUserId: string, paging: Paging) {
  const verifiedMember = await exists(
    `select 1 from organisation_member m join organisation o on o.id = m.organisation_id
      where m.user_id = $1 and m.status = 'ACTIVE' and o.status = 'VERIFIED'`,
    [callerId],
  );
  if (!verifiedMember) {
    throw ApiException.forbidden('Only a member of a verified organisation can see volunteer reputation');
  }
  const profile = await queryOne<{ participateInReputation: boolean }>(
    'select participate_in_reputation from volunteer_profile where user_id = $1',
    [subjectUserId],
  );
  if (profile && !profile.participateInReputation) {
    return emptyPage(paging.page, paging.pageSize);
  }
  const page = await pagedQuery<ReviewView>(
    `${REVIEW_VIEW} where r.subject_user_id = $1 and r.direction = 'ORGANISATION_TO_VOLUNTEER' and r.status = 'PUBLISHED'`,
    [subjectUserId],
    'r.created_at desc, r.id desc',
    paging,
  );
  return mapPage(page, toReviewResponse);
}

// ------------------------------------------------------------------ internals

async function requireReview(reviewId: string): Promise<ReviewRow> {
  const review = await findById<ReviewRow>('review', reviewId);
  if (!review) {
    throw ApiException.notFound('Review');
  }
  return review;
}

/**
 * Recomputes and stores the average and count shown on the organisation and the
 * opportunity, from PUBLISHED volunteer-to-organisation reviews only.
 */
export async function recomputeRatings(organisationId: string, opportunityId: string): Promise<void> {
  const organisationRating = await breakdown('organisation_id', organisationId);
  const organisation = await findById<OrganisationRow>('organisation', organisationId);
  if (organisation) {
    organisation.ratingAverage = organisationRating.average;
    organisation.ratingCount = organisationRating.count;
    await update('organisation', organisation);
  }
  const opportunityRating = await breakdown('opportunity_id', opportunityId);
  const opportunity = await findById<OpportunityRow>('opportunity', opportunityId);
  if (opportunity) {
    opportunity.ratingAverage = opportunityRating.average;
    opportunity.ratingCount = opportunityRating.count;
    await update('opportunity', opportunity);
  }
}

async function notifySubject(review: ReviewView): Promise<void> {
  if (review.direction === 'ORGANISATION_TO_VOLUNTEER') {
    await dispatch({
      recipientUserId: review.subjectUserId!,
      type: 'REVIEW_RECEIVED',
      title: 'You have a new review',
      body: `${review.organisationName} reviewed your volunteering on ${review.opportunityTitle}`,
      linkPath: '/my/reviews',
      entityType: 'REVIEW',
      entityId: review.id,
    });
    return;
  }
  for (const memberId of await activeMemberIds(review.organisationId)) {
    await dispatch({
      recipientUserId: memberId,
      type: 'REVIEW_RECEIVED',
      title: 'You have a new review',
      body: `${review.authorDisplayName} reviewed ${review.opportunityTitle}`,
      linkPath: `/org/${review.organisationId}/reviews`,
      entityType: 'REVIEW',
      entityId: review.id,
    });
  }
}

export { type ReviewView, REVIEW_VIEW };
