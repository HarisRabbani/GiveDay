import { config, type Period } from '../config.js';
import { exists, insert, query, transaction, update } from '../db/db.js';
import type { OpportunityRow } from '../domain/rows.js';
import { activeMemberIds } from '../mapper/bookingMapper.js';
import { dispatch } from '../notification/notificationDispatcher.js';
import type { NotificationType } from '../notification/notificationType.js';
import { now } from '../support/clock.js';
import { getLogger } from '../support/log.js';
import { dateIn, plusDays, plusMonths, plusYears, startOfDay, type LocalDate } from '../support/time.js';

const log = getLogger('OpportunityFreshnessScheduler');

/**
 * Keeps stale listings out of public search.
 *
 * Out-of-date opportunities are corrosive to a marketplace: a volunteer who turns up to
 * something that stopped running a year ago does not come back. Every approved opportunity
 * therefore has to be reconfirmed periodically. Two passes run each night: the first warns
 * organisations whose listings are approaching the staleness threshold; the second moves
 * anything past it to NEEDS_RECONFIRMATION, which removes it from public search.
 */

function minusPeriod(date: LocalDate, period: Period): LocalDate {
  return plusDays(plusMonths(plusYears(date, -period.years), -period.months), -period.days);
}

function plusPeriod(date: LocalDate, period: Period): LocalDate {
  return plusDays(plusMonths(plusYears(date, period.years), period.months), period.days);
}

export async function runFreshnessCheck(): Promise<void> {
  await transaction(async () => {
    const instant = now();
    const today = dateIn(instant);
    const { staleAfter, remindBefore } = config().freshness;
    // Anything confirmed before this is stale; anything before the reminder cut-off is close
    // enough to stale to be worth warning about.
    const staleCutoff = startOfDay(minusPeriod(today, staleAfter));
    const remindCutoff = startOfDay(plusPeriod(minusPeriod(today, staleAfter), remindBefore));
    const reminded = await remindPass(remindCutoff, staleCutoff, instant);
    const expired = await stalePass(staleCutoff);
    if (reminded > 0 || expired > 0) {
      log.info('Opportunity freshness: {} reminders sent, {} moved to NEEDS_RECONFIRMATION', reminded, expired);
    }
  });
}

const CONFIRMATION_POINT = 'coalesce(last_availability_confirmed_at, published_at, created_at)';

async function remindPass(remindCutoff: Date, staleCutoff: Date, instant: Date): Promise<number> {
  const approaching = await query<OpportunityRow>(
    `select * from opportunity where moderation_status = 'APPROVED'
        and ${CONFIRMATION_POINT} < $1 and ${CONFIRMATION_POINT} >= $2 order by created_at, id`,
    [remindCutoff, staleCutoff],
  );
  let sent = 0;
  for (const opportunity of approaching) {
    // Deriving the cycle from the confirmation date means a fresh confirmation starts a new
    // cycle, and the unique constraint stops repeats within one.
    const cycle = `REMIND-${dateIn(confirmationPoint(opportunity))}`;
    if (
      await exists('select 1 from opportunity_reconfirm_reminder where opportunity_id = $1 and reminder_cycle = $2', [
        opportunity.id,
        cycle,
      ])
    ) {
      continue;
    }
    await notifyOrganisation(
      opportunity,
      'OPPORTUNITY_FRESHNESS_REMINDER',
      'Is this opportunity still running?',
      `"${opportunity.title}" will stop appearing in search unless you confirm the availability is still accurate.`,
    );
    await insert('opportunity_reconfirm_reminder', { opportunityId: opportunity.id, reminderCycle: cycle, sentAt: instant });
    sent++;
  }
  return sent;
}

async function stalePass(staleCutoff: Date): Promise<number> {
  const stale = await query<OpportunityRow>(
    `select * from opportunity where moderation_status = 'APPROVED' and ${CONFIRMATION_POINT} < $1 order by created_at, id`,
    [staleCutoff],
  );
  for (const opportunity of stale) {
    opportunity.moderationStatus = 'NEEDS_RECONFIRMATION';
    await update('opportunity', opportunity);
    await notifyOrganisation(
      opportunity,
      'OPPORTUNITY_NEEDS_RECONFIRMATION',
      'An opportunity has been paused',
      `"${opportunity.title}" has been removed from search because its availability has not been confirmed recently. Confirm it to bring it back.`,
    );
  }
  return stale.length;
}

/** The point the freshness clock is measured from. */
function confirmationPoint(opportunity: OpportunityRow): Date {
  return opportunity.lastAvailabilityConfirmedAt ?? opportunity.publishedAt ?? opportunity.createdAt;
}

async function notifyOrganisation(
  opportunity: OpportunityRow,
  type: NotificationType,
  title: string,
  body: string,
): Promise<void> {
  for (const memberId of await activeMemberIds(opportunity.organisationId)) {
    await dispatch({
      recipientUserId: memberId,
      type,
      title,
      body,
      linkPath: `/org/${opportunity.organisationId}/freshness`,
      entityType: 'OPPORTUNITY',
      entityId: opportunity.id,
    });
  }
}
