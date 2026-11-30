import { beforeEach, describe, expect, it } from 'vitest';
import { scalar } from '../../src/db/db.js';
import type { BookingRequestBody } from '../../src/dto/requests.js';
import { sumAcceptedPartySize } from '../../src/repository/slotRepository.js';
import * as bookingService from '../../src/service/bookingService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday } from '../support/factory.js';
import { truncate, useTestApp } from '../support/testApp.js';

/**
 * A slot cannot be overbooked by simultaneous acceptances - the marketplace's most
 * important invariant. Each call runs in its own transaction on its own pooled
 * connection, started together, exactly as concurrent HTTP requests would.
 */
function bookingRequest(opportunityId: string, slotId: string, partySize: number): BookingRequestBody {
  return { opportunityId, slotId, partySize, companyName: null, teamName: null, volunteerMessage: null };
}

async function race(calls: (() => Promise<unknown>)[], expectedCode: string) {
  const outcome = { succeeded: 0, refused: 0, otherFailures: 0 };
  await Promise.all(
    calls.map(async (call) => {
      try {
        await call();
        outcome.succeeded++;
      } catch (error) {
        if (error instanceof ApiException && error.code === expectedCode) outcome.refused++;
        else outcome.otherFailures++;
      }
    }),
  );
  return outcome;
}

describe('booking concurrency', () => {
  const ctx = useTestApp();

  beforeEach(async () => {
    await truncate('booking', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
  });

  async function scene(name: string, capacity: number) {
    const organisation = await ctx.factory.verifiedOrganisation(`${name} Trust`);
    const staff = await ctx.factory.volunteer(`${name.toLowerCase().replace(/ /g, '-')}-staff@example.com`);
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, `${name} day`);
    const slot = await ctx.factory.slot(opportunity, daysFromToday(21), '09:00:00', '16:00:00', capacity);
    return { staff, opportunity, slot };
  }

  it('never exceeds the slot capacity under concurrent acceptances', async () => {
    // Capacity 4, with four competing requests of three people each. At most one can fit.
    const { staff, opportunity, slot } = await scene('Concurrency', 4);
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const volunteer = await ctx.factory.volunteer(`racer${i}@example.com`);
      ids.push((await ctx.factory.booking(opportunity, slot, volunteer, 3, 'REQUESTED')).id);
    }
    const outcome = await race(
      ids.map((id) => () => bookingService.accept(staff.id, id, null)),
      'booking.slot_full',
    );
    expect(outcome).toEqual({ succeeded: 1, refused: 3, otherFailures: 0 });
    // The committed state is what really matters.
    expect(await sumAcceptedPartySize(slot.id)).toBe(3);
  });

  it('frees capacity when a confirmed booking is cancelled', async () => {
    const { staff, opportunity, slot } = await scene('Capacity', 4);
    const first = await ctx.factory.booking(opportunity, slot, await ctx.factory.volunteer('first@example.com'), 4, 'REQUESTED');
    const second = await ctx.factory.booking(opportunity, slot, await ctx.factory.volunteer('second@example.com'), 4, 'REQUESTED');
    await bookingService.accept(staff.id, first.id, null);
    expect(await sumAcceptedPartySize(slot.id)).toBe(4);
    await expect(bookingService.accept(staff.id, second.id, null)).rejects.toThrow(/full/);
    await bookingService.cancel(staff.id, first.id, 'Weather');
    expect(await sumAcceptedPartySize(slot.id)).toBe(0);
    // With the capacity released, the second request now fits.
    await bookingService.accept(staff.id, second.id, null);
    expect(await sumAcceptedPartySize(slot.id)).toBe(4);
  });

  it('gives one volunteer only one live booking on a date, however many requests race', async () => {
    const { opportunity, slot } = await scene('Double Click', 20);
    const volunteer = await ctx.factory.volunteer('doubleclicker@example.com');
    // A double-clicked button or a retrying client: the database constraint must hold.
    const outcome = await race(
      Array.from({ length: 5 }, () => () => bookingService.request(volunteer.id, bookingRequest(opportunity.id, slot.id, 1))),
      'booking.duplicate',
    );
    expect(outcome).toEqual({ succeeded: 1, refused: 4, otherFailures: 0 });
    expect(
      await scalar('select count(*) from booking where slot_id = $1 and organiser_user_id = $2', [slot.id, volunteer.id]),
    ).toBe(1);
  });

  it('refuses a request for more places than remain up front, not at acceptance', async () => {
    const { staff, opportunity, slot } = await scene('Nearly Full', 6);
    // Four of the six places are taken by an accepted booking.
    const accepted = await ctx.factory.booking(opportunity, slot, await ctx.factory.volunteer('incumbent@example.com'), 4, 'REQUESTED');
    await bookingService.accept(staff.id, accepted.id, null);
    const latecomer = await ctx.factory.volunteer('latecomer@example.com');
    await expect(bookingService.request(latecomer.id, bookingRequest(opportunity.id, slot.id, 3))).rejects.toThrow(/2 places/);
    // Asking for exactly what is left still works - the check must not be off by one.
    expect(await bookingService.request(latecomer.id, bookingRequest(opportunity.id, slot.id, 2))).toBeDefined();
  });
});
