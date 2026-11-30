import { beforeEach, describe, expect, it } from 'vitest';
import { findById, query, queryOne, scalar } from '../../src/db/db.js';
import type { AppUserRow, OpportunityRow, OrganisationRow } from '../../src/domain/rows.js';
import { runBookingReminders } from '../../src/service/bookingReminderScheduler.js';
import { runFreshnessCheck } from '../../src/service/opportunityFreshnessScheduler.js';
import { confirmAvailability } from '../../src/service/opportunityService.js';
import { daysFromToday } from '../support/factory.js';
import { truncate, useTestApp } from '../support/testApp.js';

/**
 * The scheduled jobs for booking reminders and opportunity freshness. Each is driven
 * directly rather than through cron, and each is run more than once to prove the
 * deduplication holds - a reminder that fires every night is worse than none at all.
 */
describe('scheduled jobs', () => {
  const ctx = useTestApp();
  let organisation: OrganisationRow;
  let volunteer: AppUserRow;
  let staff: AppUserRow;

  beforeEach(async () => {
    await truncate(
      'booking_reminder',
      'opportunity_reconfirm_reminder',
      'notification',
      'booking',
      'opportunity_slot',
      'opportunity',
      'organisation_member',
      'organisation',
      'app_user',
    );
    organisation = await ctx.factory.verifiedOrganisation('Scheduler Trust');
    volunteer = await ctx.factory.volunteer('scheduled@example.com');
    staff = await ctx.factory.volunteer('staff-sched@example.com');
    await ctx.factory.member(organisation, staff, 'ADMIN');
  });

  /** Backdates the freshness clock without going through the service. */
  async function setConfirmedDaysAgo(opportunityId: string, days: number) {
    const when = new Date(Date.now() - days * 86_400_000);
    await query('update opportunity set last_availability_confirmed_at = $2, published_at = $2 where id = $1', [
      opportunityId,
      when,
    ]);
  }

  const statusOf = async (id: string) => (await findById<OpportunityRow>('opportunity', id))!.moderationStatus;

  it('sends booking reminders at the configured lead times, exactly once each', async () => {
    const opportunity = await ctx.factory.approvedOpportunity(organisation, 'Reminder day');
    // The default lead times are 7 and 1 days.
    const inSevenDays = await ctx.factory.slot(opportunity, daysFromToday(7), '09:00:00', '12:00:00', 5);
    const tomorrow = await ctx.factory.slot(opportunity, daysFromToday(1), '09:00:00', '12:00:00', 5);
    const inThreeDays = await ctx.factory.slot(opportunity, daysFromToday(3), '09:00:00', '12:00:00', 5);
    await ctx.factory.booking(opportunity, inSevenDays, volunteer, 1, 'ACCEPTED');
    await ctx.factory.booking(opportunity, tomorrow, volunteer, 1, 'ACCEPTED');
    // Not a lead time, so this one must not be reminded about.
    await ctx.factory.booking(opportunity, inThreeDays, volunteer, 1, 'ACCEPTED');
    // A request that was never accepted must not produce a reminder either.
    const alsoTomorrow = await ctx.factory.slot(opportunity, daysFromToday(1), '14:00:00', '16:00:00', 5);
    await ctx.factory.booking(opportunity, alsoTomorrow, volunteer, 1, 'REQUESTED');

    await runBookingReminders();
    expect(await scalar('select count(*) from booking_reminder')).toBe(2);
    // Running again the same day must not send a second reminder.
    await runBookingReminders();
    expect(await scalar('select count(*) from booking_reminder')).toBe(2);
  });

  it('leaves an opportunity confirmed recently alone', async () => {
    const fresh = await ctx.factory.approvedOpportunity(organisation, 'Recently confirmed');
    await setConfirmedDaysAgo(fresh.id, 10);
    await runFreshnessCheck();
    expect(await statusOf(fresh.id)).toBe('APPROVED');
    expect(await scalar('select count(*) from opportunity_reconfirm_reminder')).toBe(0);
  });

  it('reminds once, not nightly, about an opportunity approaching staleness', async () => {
    // Stale after 90 days, remind 14 days before: 80 days ago is inside the window.
    const approaching = await ctx.factory.approvedOpportunity(organisation, 'Getting old');
    await setConfirmedDaysAgo(approaching.id, 80);
    await runFreshnessCheck();
    expect(await scalar('select count(*) from opportunity_reconfirm_reminder')).toBe(1);
    expect(await statusOf(approaching.id)).toBe('APPROVED');
    await runFreshnessCheck();
    await runFreshnessCheck();
    expect(await scalar('select count(*) from opportunity_reconfirm_reminder'), 'the dedupe row must stop a nightly repeat').toBe(1);
  });

  it('takes a stale opportunity out of public search and tells the organisation', async () => {
    const stale = await ctx.factory.approvedOpportunity(organisation, 'Long forgotten');
    await setConfirmedDaysAgo(stale.id, 95);
    await runFreshnessCheck();
    expect(await statusOf(stale.id)).toBe('NEEDS_RECONFIRMATION');
    expect(await queryOne(`select id from notification where type = 'OPPORTUNITY_NEEDS_RECONFIRMATION'`)).toBeDefined();
  });

  it('resets the clock and restores the listing when availability is confirmed', async () => {
    const stale = await ctx.factory.approvedOpportunity(organisation, 'Revivable');
    await setConfirmedDaysAgo(stale.id, 95);
    await runFreshnessCheck();
    expect(await statusOf(stale.id)).toBe('NEEDS_RECONFIRMATION');

    await confirmAvailability(staff.id, stale.id);
    const revived = (await findById<OpportunityRow>('opportunity', stale.id))!;
    expect(revived.moderationStatus).toBe('APPROVED');
    expect(new Date(revived.lastAvailabilityConfirmedAt!).getTime()).toBeGreaterThan(Date.now() - 60_000);
    // And a second sweep now leaves it alone.
    await runFreshnessCheck();
    expect(await statusOf(stale.id)).toBe('APPROVED');
  });
});
