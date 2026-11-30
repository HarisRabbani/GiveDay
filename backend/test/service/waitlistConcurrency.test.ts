import { beforeEach, describe, expect, it } from 'vitest';
import { findById, query } from '../../src/db/db.js';
import type { BookingRow } from '../../src/domain/rows.js';
import { sumAcceptedPartySize } from '../../src/repository/slotRepository.js';
import * as bookingService from '../../src/service/bookingService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday } from '../support/factory.js';
import { truncate, useTestApp } from '../support/testApp.js';

/**
 * A place freeing up on a full slot cannot be handed to more waitlisted parties than fit,
 * even when several of their requests are accepted at the same instant. Each `accept`
 * below runs in its own transaction on its own pooled connection, started together, so
 * they genuinely race for the slot's row lock.
 */
interface Outcome {
  accepted: number;
  rejectedAsFull: number;
  otherFailures: number;
}

async function raceAccepts(staffId: string, bookingIds: string[]): Promise<Outcome> {
  const outcome: Outcome = { accepted: 0, rejectedAsFull: 0, otherFailures: 0 };
  await Promise.all(
    bookingIds.map(async (bookingId) => {
      try {
        await bookingService.accept(staffId, bookingId, null);
        outcome.accepted++;
      } catch (error) {
        if (error instanceof ApiException && error.code === 'booking.slot_full') {
          outcome.rejectedAsFull++;
        } else {
          outcome.otherFailures++;
        }
      }
    }),
  );
  return outcome;
}

describe('waitlist concurrency', () => {
  const ctx = useTestApp();

  beforeEach(async () => {
    await truncate('waitlist_entry', 'booking', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
  });

  it('never exceeds the freed capacity when several waitlisted requests are accepted at once', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('Waitlist Trust');
    const staff = await ctx.factory.volunteer('waitlist-staff@example.com');
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Oversubscribed river clean');
    // Capacity 2, fully booked by one party of two.
    const slot = await ctx.factory.slot(opportunity, daysFromToday(21), '09:00:00', '16:00:00', 2);
    const incumbent = await ctx.factory.volunteer('incumbent@example.com');
    const incumbentBooking = await ctx.factory.booking(opportunity, slot, incumbent, 2, 'ACCEPTED');

    // Three volunteers wait for a place, and each asks for a single spot on that date.
    const entryIds: string[] = [];
    const requestIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const volunteer = await ctx.factory.volunteer(`waiter${i}@example.com`);
      await bookingService.joinWaitlist(volunteer.id, slot.id, 1);
      const [entry] = await query<{ id: string }>('select id from waitlist_entry where slot_id = $1 and user_id = $2', [
        slot.id,
        volunteer.id,
      ]);
      entryIds.push(entry.id);
      requestIds.push((await ctx.factory.booking(opportunity, slot, volunteer, 1, 'REQUESTED')).id);
    }

    // Cancelling the incumbent frees two spots and offers them to the two longest-waiting.
    await bookingService.cancel(staff.id, incumbentBooking.id, 'Change of plans');
    expect(await sumAcceptedPartySize(slot.id)).toBe(0);

    const outcome = await raceAccepts(staff.id, requestIds);
    // Two single-person requests fit into the freed capacity of two; the third cannot.
    expect(outcome).toEqual({ accepted: 2, rejectedAsFull: 1, otherFailures: 0 });
    const committed = await sumAcceptedPartySize(slot.id);
    expect(committed).toBe(2);
    expect(committed).toBeLessThanOrEqual(slot.capacity);

    // Each request settles into ACCEPTED or stays REQUESTED, never both or neither.
    const statuses = await Promise.all(requestIds.map(async (id) => (await findById<BookingRow>('booking', id))!.status));
    expect(statuses.filter((status) => status === 'ACCEPTED')).toHaveLength(2);
    expect(statuses.filter((status) => status === 'REQUESTED')).toHaveLength(1);

    // The race must not corrupt the waitlist bookkeeping: two places were freed, so exactly
    // two entries hold an offer and the third is still waiting. accept() never moves an
    // entry, so these counts are the promotion's doing alone.
    const entries = await query<{ status: string }>('select status from waitlist_entry where id = any($1::uuid[])', [entryIds]);
    expect(entries.filter((entry) => entry.status === 'INVITED')).toHaveLength(2);
    expect(entries.filter((entry) => entry.status === 'WAITING')).toHaveLength(1);
    expect(entries.some((entry) => entry.status === 'CONVERTED')).toBe(false);
  });

  it('promotes exactly one of several competing waitlisted parties when a single space frees up', async () => {
    const organisation = await ctx.factory.verifiedOrganisation('Single Space Trust');
    const staff = await ctx.factory.volunteer('single-space-staff@example.com');
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Popular workshop');
    // Capacity 3, with two people already accepted, leaving exactly one free space.
    const slot = await ctx.factory.slot(opportunity, daysFromToday(21), '09:00:00', '16:00:00', 3);
    await ctx.factory.booking(opportunity, slot, await ctx.factory.volunteer('holder@example.com'), 2, 'ACCEPTED');

    const waiterOne = await ctx.factory.volunteer('single-waiter-1@example.com');
    const waiterTwo = await ctx.factory.volunteer('single-waiter-2@example.com');
    await bookingService.joinWaitlist(waiterOne.id, slot.id, 1);
    await bookingService.joinWaitlist(waiterTwo.id, slot.id, 1);
    const requestOne = await ctx.factory.booking(opportunity, slot, waiterOne, 1, 'REQUESTED');
    const requestTwo = await ctx.factory.booking(opportunity, slot, waiterTwo, 1, 'REQUESTED');

    const outcome = await raceAccepts(staff.id, [requestOne.id, requestTwo.id]);
    expect(outcome.accepted).toBe(1);
    expect(outcome.rejectedAsFull).toBe(1);
    expect(await sumAcceptedPartySize(slot.id)).toBe(3);
  });
});
