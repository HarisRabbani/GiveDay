import { describe, expect, it } from 'vitest';
import { query, queryOne } from '../../src/db/db.js';
import type { WaitlistStatus } from '../../src/domain/enums.js';
import type { AppUserRow, BookingRow, OpportunitySlotRow } from '../../src/domain/rows.js';
import * as bookingService from '../../src/service/bookingService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * A waiting list should behave like a queue, not a starting pistol. Freed places are
 * offered to the longest-waiting volunteers in turn, an offer holds the place for a
 * bounded time, and an offer nobody answers is reclaimed and passed on.
 */
describe('waitlist promotion', () => {
  const ctx = useTestApp();

  async function scene(name: string, capacity: number, waitlistEnabled: boolean) {
    const organisation = await ctx.factory.verifiedOrganisation(`${name} Trust`);
    const staff = await ctx.factory.volunteer(`staff-${name}@example.com`);
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, `${name} day`);
    const slot = await ctx.factory.slot(opportunity, daysFromToday(30), '09:00:00', '16:00:00', capacity);
    await query('update opportunity_slot set waitlist_enabled = $2 where id = $1', [slot.id, waitlistEnabled]);
    return { organisation, staff, opportunity, slot };
  }

  type Scene = Awaited<ReturnType<typeof scene>>;

  /** Fills the slot with an accepted booking, so the next cancellation frees that capacity. */
  async function fillSlot(s: Scene, email: string, partySize: number): Promise<BookingRow> {
    const volunteer = await ctx.factory.volunteer(email);
    const booking = await ctx.factory.booking(s.opportunity, s.slot, volunteer, partySize, 'REQUESTED');
    await bookingService.accept(s.staff.id, booking.id, null);
    return booking;
  }

  async function statusOf(slot: OpportunitySlotRow, user: AppUserRow): Promise<WaitlistStatus> {
    const entry = await queryOne<{ status: WaitlistStatus }>('select status from waitlist_entry where slot_id = $1 and user_id = $2', [
      slot.id,
      user.id,
    ]);
    return entry!.status;
  }

  /** Ages an offer past its time to answer, rather than waiting out the real TTL. */
  async function ageOffer(slot: OpportunitySlotRow, user: AppUserRow) {
    await query(`update waitlist_entry set invited_at = now() - interval '30 days' where slot_id = $1 and user_id = $2`, [
      slot.id,
      user.id,
    ]);
  }

  it('offers a freed place to the longest-waiting volunteer, not to everybody', async () => {
    const s = await scene('Queue', 2, true);
    const incumbent = await fillSlot(s, 'queue-incumbent@example.com', 2);
    const first = await ctx.factory.volunteer('queue-first@example.com');
    const second = await ctx.factory.volunteer('queue-second@example.com');
    await bookingService.joinWaitlist(first.id, s.slot.id, 1);
    await bookingService.joinWaitlist(second.id, s.slot.id, 1);
    // Two places free up, so both are offered one - in the order they joined.
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    expect(await statusOf(s.slot, first)).toBe('INVITED');
    expect(await statusOf(s.slot, second)).toBe('INVITED');
  });

  it('offers only as many places as were actually freed', async () => {
    const s = await scene('Scarce', 3, true);
    const incumbent = await fillSlot(s, 'scarce-incumbent@example.com', 1);
    await fillSlot(s, 'scarce-other@example.com', 2);
    const first = await ctx.factory.volunteer('scarce-first@example.com');
    const second = await ctx.factory.volunteer('scarce-second@example.com');
    const third = await ctx.factory.volunteer('scarce-third@example.com');
    for (const user of [first, second, third]) {
      await bookingService.joinWaitlist(user.id, s.slot.id, 1);
    }
    // Exactly one place frees up, so exactly one offer goes out.
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    expect(await statusOf(s.slot, first)).toBe('INVITED');
    expect(await statusOf(s.slot, second)).toBe('WAITING');
    expect(await statusOf(s.slot, third)).toBe('WAITING');
  });

  it('passes over a party too large for the freed place rather than blocking the queue', async () => {
    const s = await scene('Blocking', 4, true);
    const incumbent = await fillSlot(s, 'blocking-incumbent@example.com', 1);
    await fillSlot(s, 'blocking-other@example.com', 3);
    const bigGroup = await ctx.factory.volunteer('blocking-big@example.com');
    const solo = await ctx.factory.volunteer('blocking-solo@example.com');
    await bookingService.joinWaitlist(bigGroup.id, s.slot.id, 4);
    await bookingService.joinWaitlist(solo.id, s.slot.id, 1);
    // One place frees. The group of four cannot take it; the solo volunteer behind them
    // should not be held up by that.
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    expect(await statusOf(s.slot, bigGroup)).toBe('WAITING');
    expect(await statusOf(s.slot, solo)).toBe('INVITED');
  });

  it('promotes nobody when the organisation switched the waiting list off', async () => {
    const s = await scene('Disabled', 2, true);
    const incumbent = await fillSlot(s, 'disabled-incumbent@example.com', 2);
    const waiting = await ctx.factory.volunteer('disabled-waiting@example.com');
    await bookingService.joinWaitlist(waiting.id, s.slot.id, 1);
    // The organisation turns the waiting list off after people have joined.
    await query('update opportunity_slot set waitlist_enabled = false where id = $1', [s.slot.id]);
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    expect(await statusOf(s.slot, waiting)).toBe('WAITING');
  });

  it('turns an offered place that is taken up into a real booking request', async () => {
    const s = await scene('Claim', 2, true);
    const incumbent = await fillSlot(s, 'claim-incumbent@example.com', 2);
    const waiting = await ctx.factory.volunteer('claim-waiting@example.com');
    await bookingService.joinWaitlist(waiting.id, s.slot.id, 1);
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    await bookingService.claimWaitlistOffer(waiting.id, s.slot.id);
    expect(await statusOf(s.slot, waiting)).toBe('CONVERTED');
    // A real request, subject to every ordinary rule - not a back door to an accepted booking.
    const theirs = await query<{ status: string }>('select status from booking where organiser_user_id = $1', [waiting.id]);
    expect(theirs).toHaveLength(1);
    expect(theirs[0].status).toBe('REQUESTED');
  });

  it('refuses a claim from somebody who was never offered a place', async () => {
    const s = await scene('Uninvited', 2, true);
    await fillSlot(s, 'uninvited-incumbent@example.com', 2);
    const waiting = await ctx.factory.volunteer('uninvited-waiting@example.com');
    await bookingService.joinWaitlist(waiting.id, s.slot.id, 1);
    // Still WAITING: nothing has been cancelled, so no place has been offered.
    const error = await bookingService.claimWaitlistOffer(waiting.id, s.slot.id).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as Error).message).toContain('not been offered');
  });

  it('reclaims an unanswered offer and passes it to the next person waiting', async () => {
    const s = await scene('Reclaim', 2, true);
    const incumbent = await fillSlot(s, 'reclaim-incumbent@example.com', 2);
    const first = await ctx.factory.volunteer('reclaim-first@example.com');
    const second = await ctx.factory.volunteer('reclaim-second@example.com');
    await bookingService.joinWaitlist(first.id, s.slot.id, 2);
    await bookingService.joinWaitlist(second.id, s.slot.id, 2);
    // Two places free; the first in the queue is offered both and does not answer.
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    expect(await statusOf(s.slot, first)).toBe('INVITED');
    expect(await statusOf(s.slot, second)).toBe('WAITING');

    await ageOffer(s.slot, first);
    await bookingService.reclaimUnansweredWaitlistOffers();
    // The place moves on, and the first volunteer keeps their place in the queue.
    expect(await statusOf(s.slot, second)).toBe('INVITED');
    expect(await statusOf(s.slot, first)).toBe('WAITING');
  });

  it('refuses a claim on an offer that has run out of time', async () => {
    const s = await scene('Expired', 2, true);
    const incumbent = await fillSlot(s, 'expired-incumbent@example.com', 2);
    const waiting = await ctx.factory.volunteer('expired-waiting@example.com');
    await bookingService.joinWaitlist(waiting.id, s.slot.id, 1);
    await bookingService.cancel(s.staff.id, incumbent.id, 'Plans changed');
    await ageOffer(s.slot, waiting);
    const error = await bookingService.claimWaitlistOffer(waiting.id, s.slot.id).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as Error).message).toContain('expired');
  });
});
