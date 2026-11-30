import { describe, expect, it } from 'vitest';
import { findById } from '../../src/db/db.js';
import type { BookingStatus } from '../../src/domain/enums.js';
import type { BookingRow } from '../../src/domain/rows.js';
import * as records from '../../src/service/volunteeringRecordService.js';
import { ApiException } from '../../src/support/apiException.js';
import { daysFromToday, unique } from '../support/factory.js';
import { useTestApp } from '../support/testApp.js';

/**
 * The two downloads a volunteer takes away from a session: the calendar entry and the
 * employer confirmation, exercised through the service rather than the writers alone, so
 * the wiring that loads the booking's context is covered too.
 */
describe('volunteering records', () => {
  const ctx = useTestApp();

  /** A booking in the given state. */
  async function scene(name: string, status: BookingStatus) {
    const organisation = await ctx.factory.verifiedOrganisation(`${name} Trust`);
    const staff = await ctx.factory.volunteer(unique(`${name}-staff`));
    await ctx.factory.member(organisation, staff, 'ADMIN');
    const opportunity = await ctx.factory.approvedOpportunity(organisation, `${name} session`);
    const slot = await ctx.factory.slot(opportunity, daysFromToday(21), '09:30:00', '16:00:00', 10);
    const volunteer = await ctx.factory.volunteer(unique(`${name}-volunteer`));
    const booking = await ctx.factory.booking(opportunity, slot, volunteer, 2, status);
    return { volunteer, staff, booking };
  }

  it('yields a real calendar file for a confirmed booking', async () => {
    const { volunteer, booking } = await scene('Calendar', 'ACCEPTED');
    const download = await records.calendarFor(volunteer.id, booking.id);
    const ics = download.content.toString('utf8');
    // Enough structure that a calendar application would actually accept it.
    for (const part of ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'END:VEVENT', 'END:VCALENDAR', 'DTSTART', 'DTEND']) {
      expect(ics).toContain(part);
    }
    // And it describes this booking rather than being an empty shell.
    expect(ics).toContain('Calendar session');
    expect(ics).toContain('Calendar Trust');
    expect(download.filename.endsWith('.ics')).toBe(true);
    expect(download.filename).toContain(booking.reference);
  });

  it('yields a real PDF confirmation for a completed booking', async () => {
    const { volunteer, booking } = await scene('Confirmation', 'COMPLETED');
    const download = await records.confirmationFor(volunteer.id, booking.id);
    expect(download.content.subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(download.content.length).toBeGreaterThan(500);
    expect(download.filename.endsWith('.pdf')).toBe(true);
    expect(download.filename).toContain(booking.reference);
  });

  it('refuses a confirmation until the session has actually happened', async () => {
    const { volunteer, booking } = await scene('Premature', 'ACCEPTED');
    await expect(records.confirmationFor(volunteer.id, booking.id)).rejects.toThrow(/complete/);
  });

  it('refuses a calendar entry for a booking nobody has confirmed', async () => {
    const { volunteer, booking } = await scene('Unconfirmed', 'REQUESTED');
    await expect(records.calendarFor(volunteer.id, booking.id)).rejects.toThrow(/confirmed/);
  });

  it("keeps both downloads away from somebody else's booking", async () => {
    const { booking } = await scene('Private', 'COMPLETED');
    const stranger = await ctx.factory.volunteer(unique('record-stranger'));
    await expect(records.confirmationFor(stranger.id, booking.id)).rejects.toBeInstanceOf(ApiException);
    await expect(records.calendarFor(stranger.id, booking.id)).rejects.toBeInstanceOf(ApiException);
  });

  it('lists completed sessions in the volunteering history', async () => {
    const { volunteer, booking } = await scene('History', 'COMPLETED');
    const history = await records.history(volunteer.id, { page: 0, pageSize: 10 });
    expect(history.items.length).toBeGreaterThan(0);
    expect((await findById<BookingRow>('booking', booking.id))!.status).toBe('COMPLETED');
  });
});
