import { beforeEach, describe, expect, it } from 'vitest';
import type { OpportunityRow } from '../../src/domain/rows.js';
import { daysFromToday, defaultOptions } from '../support/factory.js';
import { truncate, useTestApp, type Client } from '../support/testApp.js';

/**
 * `bookable` is a promise to the caller, and the booking endpoint has to keep it. It must
 * account for the organisation's minimum notice period, or a date inside that window is
 * offered in the UI and then refused with 422 on submit. The property asserted here is
 * simply that the two agree.
 */
const NOTICE_DAYS = 3;

describe('slot bookability', () => {
  const ctx = useTestApp();
  let opportunity: OpportunityRow;
  let volunteerSession: Client;

  beforeEach(async () => {
    await truncate('booking', 'opportunity_slot', 'opportunity', 'organisation_member', 'organisation', 'app_user');
    const organisation = await ctx.factory.verifiedOrganisation('Notice Period Trust');
    await ctx.factory.member(organisation, await ctx.factory.volunteer('notice-staff@example.com'), 'ADMIN');
    opportunity = await ctx.factory.opportunity(
      organisation,
      'Needs three days notice',
      defaultOptions({ minNoticeDays: NOTICE_DAYS }),
    );
    const volunteer = await ctx.factory.volunteer('notice-volunteer@example.com');
    volunteerSession = await ctx.signIn(volunteer.email);
  });

  const slots = async () => {
    const response = await (await ctx.anonymous()).get(`/api/opportunities/${opportunity.id}/slots`);
    expect(response.status).toBe(200);
    return response.body as { id: string; bookable: boolean; notBookableReason?: string; remainingCapacity: number }[];
  };

  it('reports a date inside the notice window as not bookable, with the reason', async () => {
    // Tomorrow, against a three-day notice period.
    await ctx.factory.slot(opportunity, daysFromToday(1), '09:00:00', '14:00:00', 10);
    const [slot] = await slots();
    expect(slot.bookable).toBe(false);
    expect(slot.notBookableReason).toBe('TOO_SOON');
    // Not "full": there is plenty of room, it is simply too late to ask.
    expect(slot.remainingCapacity).toBe(10);
  });

  it('reports a date beyond the notice window as bookable, with no reason', async () => {
    await ctx.factory.slot(opportunity, daysFromToday(NOTICE_DAYS + 5), '09:00:00', '14:00:00', 10);
    const [slot] = await slots();
    expect(slot.bookable).toBe(true);
    expect(slot.notBookableReason ?? null).toBeNull();
  });

  it('lets every slot reported as bookable actually be booked', async () => {
    // A spread either side of the notice boundary, including the boundary itself.
    for (const days of [1, 2, NOTICE_DAYS, NOTICE_DAYS + 1, 10]) {
      await ctx.factory.slot(opportunity, daysFromToday(days), '09:00:00', '14:00:00', 10);
    }
    const ids = (await slots()).filter((slot) => slot.bookable).map((slot) => slot.id);
    expect(ids.length, 'the fixture should produce some bookable dates').toBeGreaterThan(0);
    // One volunteer may hold only one live booking per date, so each attempt uses a fresh account.
    let i = 0;
    for (const slotId of ids) {
      const session = await ctx.signIn((await ctx.factory.volunteer(`bookable-${i++}@example.com`)).email);
      const response = await session.post('/api/bookings', { opportunityId: opportunity.id, slotId, partySize: 1 });
      expect(response.status).toBe(201);
    }
  });

  it('refuses on booking a slot the API declines to advertise', async () => {
    const tooSoon = await ctx.factory.slot(opportunity, daysFromToday(1), '09:00:00', '14:00:00', 10);
    const response = await volunteerSession.post('/api/bookings', {
      opportunityId: opportunity.id,
      slotId: tooSoon.id,
      partySize: 1,
    });
    expect(response.status).toBe(422);
    expect(response.body.code).toBe('booking.notice_period');
  });
});
