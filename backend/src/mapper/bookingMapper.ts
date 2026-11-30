import { exists, findById, query, queryOne } from '../db/db.js';
import type { AppUserRow, BookingRow, OpportunityRow, OpportunitySlotRow, OrganisationRow } from '../domain/rows.js';
import { isAfter, minutesBetween, type LocalDate } from '../support/time.js';
import { toSlotResponse } from './opportunityMapper.js';
import { toOrganisationSummaryDto } from './organisationMapper.js';

/** A booking with everything its response describes. */
export interface BookingContext {
  booking: BookingRow;
  slot: OpportunitySlotRow;
  opportunity: OpportunityRow;
  organisation: OrganisationRow;
  organiser: Pick<AppUserRow, 'id' | 'displayName'>;
}

export async function loadBookingContext(booking: BookingRow): Promise<BookingContext> {
  const slot = (await findById<OpportunitySlotRow>('opportunity_slot', booking.slotId))!;
  const opportunity = (await findById<OpportunityRow>('opportunity', booking.opportunityId))!;
  const organisation = (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
  const organiser = (await queryOne<Pick<AppUserRow, 'id' | 'displayName'>>(
    'select id, display_name from app_user where id = $1',
    [booking.organiserUserId],
  ))!;
  return { booking, slot, opportunity, organisation, organiser };
}

/** Session length in hours, to one decimal place. */
export function hoursOf(slot: OpportunitySlotRow): number {
  const minutes = minutesBetween(slot.startTime, slot.endTime);
  return Math.round((minutes / 60.0) * 10.0) / 10.0;
}

/** The image a card should show: the primary one, else the lowest sort order. */
export async function primaryImageMediaId(opportunityId: string): Promise<string | null> {
  const row = await queryOne<{ mediaId: string }>(
    `select media_id from opportunity_image where opportunity_id = $1
      order by primary_image desc, sort_order asc, created_at, id limit 1`,
    [opportunityId],
  );
  return row?.mediaId ?? null;
}

/** Just enough about an opportunity to label a booking, message or invitation. */
export async function toOpportunitySummary(opportunity: OpportunityRow) {
  return {
    id: opportunity.id,
    title: opportunity.title,
    summary: opportunity.summary,
    city: opportunity.city,
    postcode: opportunity.postcode,
    venueName: opportunity.venueName,
    remote: opportunity.remote,
    primaryImageMediaId: await primaryImageMediaId(opportunity.id),
  };
}

async function volunteerReviewed(bookingId: string): Promise<boolean> {
  return exists(`select 1 from review where booking_id = $1 and direction = 'VOLUNTEER_TO_ORGANISATION'`, [bookingId]);
}

/**
 * A booking as shown to the volunteer or the organisation, including the "what can I do
 * next" flags the UI uses to decide which buttons to show. The backend still re-checks
 * every transition, so these are a convenience, never the control.
 */
export async function toBookingResponse(
  context: BookingContext,
  bookedOnSlot: number,
  today: LocalDate,
  isOrganiser: boolean,
  isOrganisation: boolean,
) {
  const { booking, slot, opportunity, organisation, organiser } = context;
  const status = booking.status;
  const sessionHasHappened = !isAfter(slot.slotDate, today);
  const alreadyReviewed = await volunteerReviewed(booking.id);
  const conversation = await queryOne<{ id: string }>('select id from conversation where booking_id = $1 limit 1', [
    booking.id,
  ]);
  return {
    id: booking.id,
    reference: booking.reference,
    status,
    opportunity: await toOpportunitySummary(opportunity),
    organisation: toOrganisationSummaryDto(organisation),
    slot: toSlotResponse(slot, bookedOnSlot, today, opportunity.minNoticeDays),
    organiser: { id: organiser.id, displayName: organiser.displayName },
    partySize: booking.partySize,
    companyName: booking.companyName,
    teamName: booking.teamName,
    volunteerMessage: booking.volunteerMessage,
    organisationResponse: booking.organisationResponse,
    cancellationReason: booking.cancellationReason,
    hours: hoursOf(slot),
    canWithdraw: isOrganiser && status === 'REQUESTED',
    canCancel: (isOrganiser || isOrganisation) && status === 'ACCEPTED',
    canAccept: isOrganisation && status === 'REQUESTED',
    canDecline: isOrganisation && status === 'REQUESTED',
    canComplete: isOrganisation && status === 'ACCEPTED' && sessionHasHappened,
    canReview: isOrganiser && status === 'COMPLETED' && !alreadyReviewed,
    conversationId: conversation?.id ?? null,
    requestedAt: booking.requestedAt,
    acceptedAt: booking.acceptedAt,
    declinedAt: booking.declinedAt,
    withdrawnAt: booking.withdrawnAt,
    cancelledAt: booking.cancelledAt,
    completedAt: booking.completedAt,
  };
}

export type BookingResponse = Awaited<ReturnType<typeof toBookingResponse>>;

/** One completed session, as it appears in a volunteer's history and VTO evidence. */
export async function toHistory(context: BookingContext) {
  const { booking, slot, opportunity, organisation } = context;
  const hours = hoursOf(slot);
  return {
    bookingId: booking.id,
    reference: booking.reference,
    organisationName: organisation.name,
    organisationId: organisation.id,
    opportunityTitle: opportunity.title,
    opportunityId: opportunity.id,
    date: slot.slotDate,
    startTime: slot.startTime,
    endTime: slot.endTime,
    partySize: booking.partySize,
    hours,
    totalVolunteerHours: hours * booking.partySize,
    companyName: booking.companyName,
    teamName: booking.teamName,
    reviewed: await volunteerReviewed(booking.id),
  };
}

export async function activeMemberIds(organisationId: string): Promise<string[]> {
  const rows = await query<{ userId: string }>(
    `select user_id from organisation_member where organisation_id = $1 and status = 'ACTIVE' order by created_at, id`,
    [organisationId],
  );
  return rows.map((row) => row.userId);
}
