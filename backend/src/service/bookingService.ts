import { randomInt } from 'node:crypto';
import { config } from '../config.js';
import { exists, findById, insert, isUniqueViolation, query, queryOne, transaction, update } from '../db/db.js';
import { pagedQuery } from '../db/paging.js';
import type { BookingStatus } from '../domain/enums.js';
import type {
  AppUserRow,
  BookingRow,
  OpportunityRow,
  OpportunitySlotRow,
  OrganisationRow,
  WaitlistEntryRow,
} from '../domain/rows.js';
import { mapPage, type PageResponse } from '../dto/page.js';
import type { BookingRequestBody } from '../dto/requests.js';
import type { Paging } from '../http/params.js';
import {
  activeMemberIds,
  loadBookingContext,
  toBookingResponse,
  type BookingResponse,
} from '../mapper/bookingMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { findByIdForUpdate, sumAcceptedPartySize } from '../repository/slotRepository.js';
import { ApiException } from '../support/apiException.js';
import { now, today } from '../support/clock.js';
import { getLogger } from '../support/log.js';
import { daysBetween, isAfter, isBefore, type LocalDate } from '../support/time.js';
import { startOrFindBookingConversation } from './conversationService.js';
import * as access from './organisationAccess.js';

const log = getLogger('BookingService');

/**
 * The booking workflow: request, accept, decline, withdraw, cancel and complete.
 *
 * The invariant this module exists to protect is that a slot cannot be overbooked. Only
 * ACCEPTED bookings consume capacity, and acceptance takes a write lock on the slot before
 * recomputing that capacity, so two organisation users clicking "accept" at the same
 * moment serialise rather than both seeing a stale total.
 */

/** Unambiguous alphabet: no I, O, 0 or 1, so a reference can be read aloud. */
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Statuses that mean the volunteer still has a live claim on the slot. */
const ACTIVE_STATUSES: BookingStatus[] = ['REQUESTED', 'ACCEPTED'];

function duplicate(): ApiException {
  return ApiException.conflict('booking.duplicate', 'You already have a booking for this date');
}

async function requireBooking(bookingId: string): Promise<BookingRow> {
  const booking = await findById<BookingRow>('booking', bookingId);
  if (!booking) {
    throw ApiException.notFound('Booking');
  }
  return booking;
}

async function opportunityOf(booking: BookingRow): Promise<OpportunityRow> {
  return (await findById<OpportunityRow>('opportunity', booking.opportunityId))!;
}

async function slotOf(booking: BookingRow): Promise<OpportunitySlotRow> {
  return (await findById<OpportunitySlotRow>('opportunity_slot', booking.slotId))!;
}

async function organiserOf(booking: BookingRow): Promise<AppUserRow> {
  return (await findById<AppUserRow>('app_user', booking.organiserUserId))!;
}

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === '' ? null : value.trim();
}

// ------------------------------------------------------------------ request

export async function request(userId: string, body: BookingRequestBody): Promise<BookingResponse> {
  return transaction(async () => {
    const organiser = await findById<AppUserRow>('app_user', userId);
    if (!organiser) {
      throw ApiException.notFound('Account');
    }
    const opportunity = await findById<OpportunityRow>('opportunity', body.opportunityId!);
    if (!opportunity) {
      throw ApiException.notFound('Opportunity');
    }
    const slot = await findById<OpportunitySlotRow>('opportunity_slot', body.slotId!);
    if (!slot) {
      throw ApiException.notFound('Date');
    }
    if (slot.opportunityId !== opportunity.id) {
      throw ApiException.badRequest('booking.slot_mismatch', 'That date does not belong to this opportunity');
    }
    const organisation = (await findById<OrganisationRow>('organisation', opportunity.organisationId))!;
    if (opportunity.moderationStatus !== 'APPROVED' || organisation.status !== 'VERIFIED') {
      throw ApiException.conflict('booking.not_bookable', 'This opportunity is not currently accepting bookings');
    }
    if (slot.status !== 'OPEN') {
      throw ApiException.conflict('booking.slot_closed', 'That date is not open for bookings');
    }
    if (isBefore(slot.slotDate, today())) {
      throw ApiException.conflict('booking.slot_past', 'That date has already passed');
    }
    const partySize = body.partySize;
    if (partySize < opportunity.minGroupSize || partySize > opportunity.maxGroupSize) {
      throw ApiException.unprocessable(
        'booking.party_size',
        `This opportunity takes between ${opportunity.minGroupSize} and ${opportunity.maxGroupSize} people`,
      );
    }
    if (daysBetween(today(), slot.slotDate) < opportunity.minNoticeDays) {
      throw ApiException.unprocessable(
        'booking.notice_period',
        `This organisation needs at least ${opportunity.minNoticeDays} days' notice`,
      );
    }
    if (
      await exists(
        `select 1 from booking where slot_id = $1 and organiser_user_id = $2 and status = any($3::text[])`,
        [slot.id, userId, ACTIVE_STATUSES],
      )
    ) {
      throw duplicate();
    }
    // A courtesy check so the volunteer hears "there are only 2 places left" now, rather
    // than having the organisation decline them later. It is deliberately NOT the capacity
    // invariant: requests reserve nothing, so this figure can move before the decision.
    // The guarantee lives in accept(), which locks the slot before it commits.
    const remaining = slot.capacity - (await sumAcceptedPartySize(slot.id));
    if (partySize > remaining) {
      throw ApiException.unprocessable(
        'booking.insufficient_capacity',
        remaining <= 0
          ? 'This date is now full'
          : `Only ${remaining}${remaining === 1 ? ' place is' : ' places are'} left on this date`,
      );
    }
    let booking: BookingRow;
    try {
      booking = await insert<BookingRow>('booking', {
        reference: await generateReference(),
        opportunityId: opportunity.id,
        slotId: slot.id,
        organiserUserId: organiser.id,
        partySize,
        companyName: blankToNull(body.companyName),
        teamName: blankToNull(body.teamName),
        volunteerMessage: blankToNull(body.volunteerMessage),
        status: 'REQUESTED',
        requestedAt: now(),
      } as BookingRow);
    } catch (error) {
      // The duplicate check above is an unlocked read, so two requests sent at once - a
      // double-clicked button, or a retry after a timeout - can both pass it. The partial
      // unique index is what actually enforces the rule; this turns the loser of that race
      // into the same answer the pre-check gives.
      if (isUniqueViolation(error, 'ux_booking_live_per_volunteer_slot')) {
        throw duplicate();
      }
      throw error;
    }
    await notifyOrganisation(
      booking,
      organisation.id,
      'BOOKING_REQUESTED',
      'New booking request',
      `${organiser.displayName} asked to join ${opportunity.title} on ${slot.slotDate}`,
    );
    return describe(booking, userId);
  });
}

// ------------------------------------------------------------------ organisation decisions

/**
 * Accepts a request, reserving capacity. The slot row is locked for the rest of the
 * transaction before capacity is recomputed, which is what makes concurrent acceptances
 * safe.
 */
export async function accept(userId: string, bookingId: string, organisationResponse: string | null) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    const opportunity = await opportunityOf(booking);
    await access.requireMember(userId, opportunity.organisationId);
    if (booking.status !== 'REQUESTED') {
      throw ApiException.conflict('booking.not_pending', 'Only a pending request can be accepted');
    }
    // Take the write lock first; everything below reads committed state.
    const slot = await findByIdForUpdate(booking.slotId);
    if (!slot) {
      throw ApiException.notFound('Date');
    }
    const remaining = slot.capacity - (await sumAcceptedPartySize(slot.id));
    if (booking.partySize > remaining) {
      throw ApiException.conflict(
        'booking.slot_full',
        remaining <= 0
          ? 'This date is now full'
          : `Only ${remaining} place${remaining === 1 ? '' : 's'} remain on this date`,
      );
    }
    booking.status = 'ACCEPTED';
    booking.acceptedAt = now();
    booking.organisationResponse = blankToNull(organisationResponse);
    booking = await update('booking', booking);
    await startOrFindBookingConversation(booking.id);
    await dispatch({
      recipientUserId: booking.organiserUserId,
      type: 'BOOKING_ACCEPTED',
      title: 'Your booking is confirmed',
      body: `${opportunity.title} on ${slot.slotDate}. Reference ${booking.reference}.`,
      linkPath: '/my/bookings',
      entityType: 'BOOKING',
      entityId: booking.id,
    });
    return describe(booking, userId);
  });
}

export async function decline(userId: string, bookingId: string, organisationResponse: string | null) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    const opportunity = await opportunityOf(booking);
    await access.requireMember(userId, opportunity.organisationId);
    if (booking.status !== 'REQUESTED') {
      throw ApiException.conflict('booking.not_pending', 'Only a pending request can be declined');
    }
    booking.status = 'DECLINED';
    booking.declinedAt = now();
    booking.organisationResponse = blankToNull(organisationResponse);
    booking = await update('booking', booking);
    await dispatch({
      recipientUserId: booking.organiserUserId,
      type: 'BOOKING_DECLINED',
      title: 'Your booking request was declined',
      body: `${opportunity.title} on ${(await slotOf(booking)).slotDate}`,
      linkPath: '/my/bookings',
      entityType: 'BOOKING',
      entityId: booking.id,
    });
    return describe(booking, userId);
  });
}

export async function complete(userId: string, bookingId: string) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    const opportunity = await opportunityOf(booking);
    await access.requireMember(userId, opportunity.organisationId);
    if (booking.status !== 'ACCEPTED') {
      throw ApiException.conflict('booking.not_accepted', 'Only a confirmed booking can be completed');
    }
    if (isAfter((await slotOf(booking)).slotDate, today())) {
      throw ApiException.conflict('booking.not_yet_happened', 'This session has not happened yet');
    }
    booking.status = 'COMPLETED';
    booking.completedAt = now();
    booking = await update('booking', booking);
    await dispatch({
      recipientUserId: booking.organiserUserId,
      type: 'REVIEW_REQUESTED',
      title: 'How did it go?',
      body: `Leave a review for ${opportunity.title}`,
      linkPath: '/my/reviews',
      entityType: 'BOOKING',
      entityId: booking.id,
    });
    return describe(booking, userId);
  });
}

export async function markNoShow(userId: string, bookingId: string) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    const opportunity = await opportunityOf(booking);
    await access.requireMember(userId, opportunity.organisationId);
    if (booking.status !== 'ACCEPTED') {
      throw ApiException.conflict('booking.not_accepted', 'Only a confirmed booking can be marked as a no-show');
    }
    if (isAfter((await slotOf(booking)).slotDate, today())) {
      throw ApiException.conflict('booking.not_yet_happened', 'This session has not happened yet');
    }
    booking.status = 'NO_SHOW';
    booking.completedAt = now();
    booking = await update('booking', booking);
    return describe(booking, userId);
  });
}

// ------------------------------------------------------------------ volunteer actions

export async function withdraw(userId: string, bookingId: string) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    if (booking.organiserUserId !== userId) {
      throw ApiException.forbidden('This is not your booking');
    }
    if (booking.status !== 'REQUESTED') {
      throw ApiException.conflict(
        'booking.not_pending',
        'Only a request that has not been answered can be withdrawn. Cancel a confirmed booking instead.',
      );
    }
    booking.status = 'WITHDRAWN';
    booking.withdrawnAt = now();
    booking = await update('booking', booking);
    const opportunity = await opportunityOf(booking);
    const organiser = await organiserOf(booking);
    await notifyOrganisation(
      booking,
      opportunity.organisationId,
      'BOOKING_WITHDRAWN',
      'A booking request was withdrawn',
      `${organiser.displayName} withdrew their request for ${opportunity.title}`,
    );
    return describe(booking, userId);
  });
}

/** Cancels a confirmed booking from either side, freeing the capacity it held. */
export async function cancel(userId: string, bookingId: string, reason: string | null) {
  return transaction(async () => {
    let booking = await requireBooking(bookingId);
    const opportunity = await opportunityOf(booking);
    const isOrganiser = booking.organiserUserId === userId;
    const isOrganisation = await access.isMember(userId, opportunity.organisationId);
    if (!isOrganiser && !isOrganisation) {
      throw ApiException.forbidden('You cannot cancel this booking');
    }
    if (booking.status !== 'ACCEPTED') {
      throw ApiException.conflict('booking.not_accepted', 'Only a confirmed booking can be cancelled');
    }
    booking.status = 'CANCELLED';
    booking.cancelledAt = now();
    booking.cancellationReason = reason;
    booking = await update('booking', booking);
    const slot = await slotOf(booking);
    if (isOrganiser) {
      const organiser = await organiserOf(booking);
      await notifyOrganisation(
        booking,
        opportunity.organisationId,
        'BOOKING_CANCELLED',
        'A booking was cancelled',
        `${organiser.displayName} cancelled their place on ${opportunity.title}`,
      );
    } else {
      await dispatch({
        recipientUserId: booking.organiserUserId,
        type: 'BOOKING_CANCELLED',
        title: 'Your booking was cancelled',
        body: `${opportunity.title} on ${slot.slotDate}${reason === null ? '' : ' - ' + reason}`,
        linkPath: '/my/bookings',
        entityType: 'BOOKING',
        entityId: booking.id,
      });
    }
    // Capacity has just been freed, so the people waiting longest are offered it.
    await promoteWaitlist(slot, new Set());
    return describe(booking, userId);
  });
}

// ------------------------------------------------------------------ reads

export async function get(userId: string, bookingId: string) {
  const booking = await requireVisibleBooking(userId, bookingId);
  return describe(booking, userId);
}

/** Loads a booking for a caller entitled to see it, used by the ICS and PDF endpoints. */
export async function requireVisibleBooking(userId: string, bookingId: string): Promise<BookingRow> {
  const booking = await requireBooking(bookingId);
  // The organiser, any member of the owning organisation, or a platform admin.
  if (booking.organiserUserId !== userId) {
    await access.requireMember(userId, (await opportunityOf(booking)).organisationId);
  }
  return booking;
}

const BOOKING_WITH_SLOT = 'select b.* from booking b join opportunity_slot s on s.id = b.slot_id';

export async function listForVolunteer(
  userId: string,
  status: BookingStatus | null,
  upcomingOnly: boolean,
  paging: Paging,
): Promise<PageResponse<BookingResponse>> {
  const page = upcomingOnly
    ? await pagedQuery<BookingRow>(
        `${BOOKING_WITH_SLOT} where b.organiser_user_id = $1 and b.status = any($2::text[]) and s.slot_date >= $3`,
        [userId, ACTIVE_STATUSES, today()],
        's.slot_date asc, s.start_time asc, b.id asc',
        paging,
      )
    : await pagedQuery<BookingRow>(
        `${BOOKING_WITH_SLOT} where b.organiser_user_id = $1 and ($2::text is null or b.status = $2::text)`,
        [userId, status],
        's.slot_date desc, s.start_time desc, b.id desc',
        paging,
      );
  return mapPage(page, (booking) => describe(booking, userId));
}

/** An organisation's bookings, narrowed however the coordinator needs. */
export async function listForOrganisation(
  userId: string,
  organisationId: string,
  filters: {
    status: BookingStatus | null;
    from: LocalDate | null;
    to: LocalDate | null;
    opportunityId: string | null;
    slotId: string | null;
  },
  paging: Paging,
) {
  await access.requireMember(userId, organisationId);
  const page = await pagedQuery<BookingRow>(
    `${BOOKING_WITH_SLOT} join opportunity o on o.id = b.opportunity_id
      where o.organisation_id = $1
        and ($2::text is null or b.status = $2::text)
        and ($3::date is null or s.slot_date >= $3::date)
        and ($4::date is null or s.slot_date <= $4::date)
        and ($5::uuid is null or b.opportunity_id = $5::uuid)
        and ($6::uuid is null or b.slot_id = $6::uuid)`,
    [organisationId, filters.status, filters.from, filters.to, filters.opportunityId, filters.slotId],
    's.slot_date asc, s.start_time asc, b.id asc',
    paging,
  );
  return mapPage(page, (booking) => describe(booking, userId));
}

/** Confirmed volunteer teams coming up. */
export async function upcomingTeams(userId: string, organisationId: string, paging: Paging) {
  await access.requireMember(userId, organisationId);
  const page = await pagedQuery<BookingRow>(
    `${BOOKING_WITH_SLOT} join opportunity o on o.id = b.opportunity_id
      where o.organisation_id = $1 and b.status = 'ACCEPTED' and s.slot_date >= $2`,
    [organisationId, today()],
    's.slot_date asc, s.start_time asc, b.id asc',
    paging,
  );
  return mapPage(page, (booking) => describe(booking, userId));
}

// ------------------------------------------------------------------ waitlist

export async function joinWaitlist(userId: string, slotId: string, partySize: number): Promise<void> {
  await transaction(async () => {
    const slot = await findById<OpportunitySlotRow>('opportunity_slot', slotId);
    if (!slot) {
      throw ApiException.notFound('Date');
    }
    if (!slot.waitlistEnabled) {
      throw ApiException.conflict('waitlist.disabled', 'There is no waiting list for this date');
    }
    if (isBefore(slot.slotDate, today())) {
      throw ApiException.conflict('booking.slot_past', 'That date has already passed');
    }
    // Idempotent: joining twice is not an error. But a second call carrying a different
    // party size is someone changing how many people are coming, and silently keeping the
    // old number would tell them it worked when it did not.
    const existing = await queryOne<WaitlistEntryRow>(
      'select * from waitlist_entry where slot_id = $1 and user_id = $2',
      [slotId, userId],
    );
    if (existing) {
      if (existing.status === 'WAITING' && existing.partySize !== Math.max(1, partySize)) {
        existing.partySize = Math.max(1, partySize);
        await update('waitlist_entry', existing);
      }
      return;
    }
    if (!(await findById('app_user', userId))) {
      throw ApiException.notFound('Account');
    }
    await insert('waitlist_entry', {
      slotId,
      userId,
      partySize: Math.max(1, partySize),
      status: 'WAITING',
    });
  });
}

export async function leaveWaitlist(userId: string, slotId: string): Promise<void> {
  await query('delete from waitlist_entry where slot_id = $1 and user_id = $2', [slotId, userId]);
}

export async function listWaitlist(userId: string, slotId: string) {
  const slot = await findById<OpportunitySlotRow>('opportunity_slot', slotId);
  if (!slot) {
    throw ApiException.notFound('Date');
  }
  const opportunity = (await findById<OpportunityRow>('opportunity', slot.opportunityId))!;
  await access.requireMember(userId, opportunity.organisationId);
  const entries = await query<WaitlistEntryRow & { displayName: string }>(
    `select w.*, u.display_name from waitlist_entry w join app_user u on u.id = w.user_id
      where w.slot_id = $1 order by w.created_at asc, w.id asc`,
    [slotId],
  );
  return entries.map((entry) => ({
    id: entry.id,
    slotId: entry.slotId,
    volunteer: { id: entry.userId, displayName: entry.displayName },
    partySize: entry.partySize,
    status: entry.status,
    notifiedAt: entry.notifiedAt,
    createdAt: entry.createdAt,
  }));
}

/**
 * Offers the places a cancellation freed to the people who have been waiting longest.
 *
 * Notifying every waiting volunteer and leaving them to race rewards whoever happens to be
 * at their phone, and tells a hundred people about a place only one can have. Instead the
 * freed capacity is offered in join order, one entry at a time, and only the volunteers
 * actually offered a place hear about it. An offer holds a place, so it expires - see
 * `reclaimUnansweredWaitlistOffers`.
 *
 * @param passOver entries not to offer a place this round - used when an offer has just
 *                 been reclaimed, so the place moves on rather than straight back to whoever
 *                 ignored it. They keep their position for the next place that frees up.
 */
async function promoteWaitlist(slot: OpportunitySlotRow, passOver: Set<string>): Promise<void> {
  if (!slot.waitlistEnabled || isBefore(slot.slotDate, today())) {
    return;
  }
  // Places already offered to somebody are not free to offer again.
  const outstanding = await query<WaitlistEntryRow>(
    `select * from waitlist_entry where slot_id = $1 and status = 'INVITED' order by created_at asc, id asc`,
    [slot.id],
  );
  const heldByOffers = outstanding.reduce((sum, entry) => sum + entry.partySize, 0);
  let free = slot.capacity - (await sumAcceptedPartySize(slot.id)) - heldByOffers;
  if (free <= 0) {
    return;
  }
  const opportunity = (await findById<OpportunityRow>('opportunity', slot.opportunityId))!;
  const waiting = await query<WaitlistEntryRow>(
    `select * from waitlist_entry where slot_id = $1 and status = 'WAITING' order by created_at asc, id asc`,
    [slot.id],
  );
  for (const entry of waiting) {
    if (passOver.has(entry.id)) {
      continue;
    }
    if (entry.partySize > free) {
      // Skip a party too large for what is left and keep looking: a group of six should
      // not block a solo volunteer from taking the one remaining place.
      continue;
    }
    entry.status = 'INVITED';
    entry.invitedAt = now();
    entry.notifiedAt = now();
    await update('waitlist_entry', entry);
    free -= entry.partySize;
    await dispatch({
      recipientUserId: entry.userId,
      type: 'WAITLIST_SPACE_AVAILABLE',
      title: 'A place is yours if you want it',
      body:
        `A place has opened up on ${opportunity.title} on ${slot.slotDate}. ` +
        `It is held for you for ${config().waitlist.offerTtlHours} hours.`,
      linkPath: `/opportunities/${opportunity.id}`,
      entityType: 'SLOT',
      entityId: slot.id,
    });
    if (free === 0) {
      break;
    }
  }
}

/**
 * Takes up a place offered from the waiting list. Routed through `request`, so an offer is
 * a shortcut to the front of the queue and nothing more: the notice period, group size,
 * capacity and duplicate rules all still apply.
 */
export async function claimWaitlistOffer(userId: string, slotId: string) {
  return transaction(async () => {
    const entry = await queryOne<WaitlistEntryRow>(
      'select * from waitlist_entry where slot_id = $1 and user_id = $2',
      [slotId, userId],
    );
    if (!entry) {
      throw ApiException.notFound('Waiting list place');
    }
    if (entry.status !== 'INVITED') {
      throw ApiException.conflict('waitlist.not_invited', 'You have not been offered a place on this date');
    }
    const expiresAt = entry.invitedAt!.getTime() + config().waitlist.offerTtlHours * 3_600_000;
    if (now().getTime() > expiresAt) {
      throw ApiException.conflict('waitlist.offer_expired', 'That offer has expired and the place has been passed on');
    }
    const slot = (await findById<OpportunitySlotRow>('opportunity_slot', slotId))!;
    const booking = await request(userId, {
      opportunityId: slot.opportunityId,
      slotId,
      partySize: entry.partySize,
      companyName: null,
      teamName: null,
      volunteerMessage: 'Taking up a place offered from the waiting list',
    });
    entry.status = 'CONVERTED';
    await update('waitlist_entry', entry);
    return booking;
  });
}

/**
 * Reclaims offers nobody answered and passes the place to the next person waiting.
 * Without this one unresponsive volunteer holds a place until the date passes, and
 * everybody behind them waits for nothing.
 */
export async function reclaimUnansweredWaitlistOffers(): Promise<void> {
  await transaction(async () => {
    const cutoff = new Date(now().getTime() - config().waitlist.offerTtlHours * 3_600_000);
    const lapsed = await query<WaitlistEntryRow>(
      `select * from waitlist_entry where status = 'INVITED' and invited_at < $1 order by invited_at, id`,
      [cutoff],
    );
    const affectedSlots: string[] = [];
    const justReclaimed = new Set<string>();
    for (const entry of lapsed) {
      // Back to waiting rather than removed: they keep their place in the queue and may be
      // offered the next place that frees up.
      entry.status = 'WAITING';
      entry.invitedAt = null;
      await update('waitlist_entry', entry);
      if (!affectedSlots.includes(entry.slotId)) {
        affectedSlots.push(entry.slotId);
      }
      justReclaimed.add(entry.id);
    }
    // Re-offer inside the same transaction, so a reclaimed place is passed on at once - but
    // not back to the person who just let it lapse, or the queue would never move.
    for (const slotId of affectedSlots) {
      const slot = await findById<OpportunitySlotRow>('opportunity_slot', slotId);
      if (slot) {
        await promoteWaitlist(slot, justReclaimed);
      }
    }
  });
}

// ------------------------------------------------------------------ internals

async function describe(booking: BookingRow, viewerId: string): Promise<BookingResponse> {
  const context = await loadBookingContext(booking);
  const booked = await sumAcceptedPartySize(booking.slotId);
  const isOrganiser = booking.organiserUserId === viewerId;
  const isOrganisation = await access.isMember(viewerId, context.opportunity.organisationId);
  return toBookingResponse(context, booked, today(), isOrganiser, isOrganisation);
}

async function notifyOrganisation(
  booking: BookingRow,
  organisationId: string,
  type: NotificationType,
  title: string,
  body: string,
): Promise<void> {
  for (const memberId of await activeMemberIds(organisationId)) {
    await dispatch({
      recipientUserId: memberId,
      type,
      title,
      body,
      linkPath: `/org/${organisationId}/bookings`,
      entityType: 'BOOKING',
      entityId: booking.id,
    });
  }
}

/** Collision is vanishingly unlikely, but the reference is unique in the database. */
async function generateReference(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    let candidate = 'GD-';
    for (let index = 0; index < 8; index++) {
      candidate += REFERENCE_ALPHABET.charAt(randomInt(REFERENCE_ALPHABET.length));
    }
    if (!(await exists('select 1 from booking where reference = $1', [candidate]))) {
      return candidate;
    }
  }
  log.error('Could not generate a unique booking reference after 10 attempts');
  throw new Error('Unable to generate a booking reference');
}
