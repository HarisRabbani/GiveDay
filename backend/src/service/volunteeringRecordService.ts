import { config } from '../config.js';
import { pagedQuery } from '../db/paging.js';
import type { BookingRow } from '../domain/rows.js';
import { mapPage } from '../dto/page.js';
import type { Paging } from '../http/params.js';
import { hoursOf, loadBookingContext, toHistory, type BookingContext } from '../mapper/bookingMapper.js';
import { ApiException } from '../support/apiException.js';
import { now } from '../support/clock.js';
import { writeCalendar } from '../support/icsCalendarWriter.js';
import { writeConfirmation } from '../support/volunteeringConfirmationPdfWriter.js';
import { requireVisibleBooking } from './bookingService.js';

/** Volunteering history and the evidence a volunteer can hand to an employer. */

export async function history(userId: string, paging: Paging) {
  const page = await pagedQuery<BookingRow>(
    `select b.* from booking b join opportunity_slot s on s.id = b.slot_id
      where b.organiser_user_id = $1 and b.status = 'COMPLETED'`,
    [userId],
    's.slot_date desc, b.id desc',
    paging,
  );
  return mapPage(page, async (booking) => toHistory(await loadBookingContext(booking)));
}

/** A file to download, with the name it should be saved under. */
export interface Download {
  content: Buffer;
  filename: string;
}

/** The calendar entry for a confirmed booking the caller may see. */
export async function calendarFor(userId: string, bookingId: string): Promise<Download> {
  const booking = await requireVisibleBooking(userId, bookingId);
  if (booking.status !== 'ACCEPTED' && booking.status !== 'COMPLETED') {
    throw ApiException.conflict('booking.not_confirmed', 'Only a confirmed booking has a calendar entry');
  }
  const context = await loadBookingContext(booking);
  const content = writeCalendar({
    bookingReference: booking.reference,
    opportunityTitle: context.opportunity.title,
    organisationName: context.organisation.name,
    location: venueOf(context),
    description: context.opportunity.summary,
    date: context.slot.slotDate,
    startTime: context.slot.startTime,
    endTime: context.slot.endTime,
    url: `${config().appUrl}/opportunities/${context.opportunity.id}`,
  });
  return { content, filename: `giveday-${booking.reference}.ics` };
}

/**
 * The employer confirmation for a completed session. "Must be complete" is a business rule
 * about what a confirmation means, so it lives here beside the read.
 */
export async function confirmationFor(userId: string, bookingId: string): Promise<Download> {
  const booking = await requireVisibleBooking(userId, bookingId);
  if (booking.status !== 'COMPLETED') {
    throw ApiException.conflict(
      'booking.not_completed',
      'A confirmation is available once the session is marked complete',
    );
  }
  const context = await loadBookingContext(booking);
  const content = await writeConfirmation({
    bookingReference: booking.reference,
    volunteerName: context.organiser.displayName,
    companyName: booking.companyName,
    teamName: booking.teamName,
    organisationName: context.organisation.name,
    opportunityTitle: context.opportunity.title,
    venue: venueOf(context),
    date: context.slot.slotDate,
    startTime: context.slot.startTime,
    endTime: context.slot.endTime,
    partySize: booking.partySize,
    hours: hoursOf(context.slot),
    status: booking.status,
    generatedAt: now(),
  });
  return { content, filename: `giveday-confirmation-${booking.reference}.pdf` };
}

/** A human-readable place for the calendar entry and the confirmation. */
function venueOf(context: BookingContext): string {
  const { opportunity, organisation } = context;
  if (opportunity.remote) {
    return 'Remote';
  }
  const parts = [opportunity.venueName, opportunity.addressLine1, opportunity.city, opportunity.postcode].filter(
    (part): part is string => part !== null && part.trim() !== '',
  );
  return parts.length === 0 ? organisation.name : parts.join(', ');
}
