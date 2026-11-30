import type { GiveDayConfig } from './config.js';
import { expireOverduePosts } from './service/availabilityPostService.js';
import { runBookingReminders } from './service/bookingReminderScheduler.js';
import { reclaimUnansweredWaitlistOffers } from './service/bookingService.js';
import { expireOverdueInvitations } from './service/invitationService.js';
import { runFreshnessCheck } from './service/opportunityFreshnessScheduler.js';
import { runSavedSearchAlerts } from './service/savedSearchAlertScheduler.js';

export interface ScheduledJob {
  name: string;
  cron: string;
  run: () => Promise<unknown>;
}

/** Every scheduled job, with the cron expression configured for it. */
export function scheduledJobs(settings: GiveDayConfig): ScheduledJob[] {
  return [
    { name: 'opportunity-freshness', cron: settings.freshness.checkCron, run: runFreshnessCheck },
    { name: 'booking-reminders', cron: settings.reminders.bookingCron, run: runBookingReminders },
    { name: 'saved-search-alerts', cron: settings.savedSearch.alertCron, run: runSavedSearchAlerts },
    { name: 'availability-post-expiry', cron: settings.availability.expiryCron, run: expireOverduePosts },
    { name: 'invitation-expiry', cron: settings.invitations.expiryCron, run: expireOverdueInvitations },
    { name: 'waitlist-reclaim', cron: settings.waitlist.reclaimCron, run: reclaimUnansweredWaitlistOffers },
  ];
}
