import { config } from '../config.js';
import { exists, insert, query, transaction } from '../db/db.js';
import type { BookingRow } from '../domain/rows.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import { now, today } from '../support/clock.js';
import { getLogger } from '../support/log.js';
import { javaTimeString, plusDays } from '../support/time.js';

const log = getLogger('BookingReminderScheduler');

/**
 * Reminds volunteers about confirmed bookings before the day arrives.
 *
 * Lead times are configurable (7 and 1 days by default). A `booking_reminder` row records
 * each send, and its unique constraint on (booking, kind) is what makes a duplicate
 * reminder impossible even if the job runs twice in a day.
 */
export async function runBookingReminders(): Promise<void> {
  await transaction(async () => {
    const date = today();
    let sent = 0;
    for (const daysBefore of config().reminders.daysBefore) {
      if (daysBefore === null || daysBefore < 0) {
        continue;
      }
      const target = plusDays(date, daysBefore);
      const kind = `REMINDER_${daysBefore}D`;
      const bookings = await query<
        BookingRow & { title: string; organisationName: string; slotDate: string; startTime: string }
      >(
        `select b.*, o.title, org.name as organisation_name, s.slot_date, s.start_time
           from booking b join opportunity_slot s on s.id = b.slot_id
           join opportunity o on o.id = b.opportunity_id join organisation org on org.id = o.organisation_id
          where b.status = 'ACCEPTED' and s.slot_date = $1 order by b.created_at, b.id`,
        [target],
      );
      for (const booking of bookings) {
        if (await exists('select 1 from booking_reminder where booking_id = $1 and reminder_kind = $2', [booking.id, kind])) {
          continue;
        }
        await dispatch({
          recipientUserId: booking.organiserUserId,
          type: 'BOOKING_REMINDER',
          title: daysBefore === 1 ? 'Your volunteering is tomorrow' : `Your volunteering is in ${daysBefore} days`,
          body:
            `${booking.title} with ${booking.organisationName} on ${booking.slotDate} at ` +
            `${javaTimeString(booking.startTime)}. Reference ${booking.reference}.`,
          linkPath: '/my/bookings',
          entityType: 'BOOKING',
          entityId: booking.id,
        });
        await insert('booking_reminder', { bookingId: booking.id, reminderKind: kind, sentAt: now() });
        sent++;
      }
    }
    if (sent > 0) {
      log.info('Sent {} booking reminders', sent);
    }
  });
}
