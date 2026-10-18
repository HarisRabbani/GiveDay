package com.giveday.service;

import com.giveday.config.GiveDayProperties;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunityReconfirmReminder;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.OpportunityReconfirmReminderRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * Keeps stale listings out of public search.
 *
 * <p>Out-of-date opportunities are corrosive to a marketplace: a volunteer who turns up to
 * something that stopped running a year ago does not come back. Every approved opportunity
 * therefore has to be reconfirmed periodically.
 *
 * <p>Two passes run each night. The first warns organisations whose listings are
 * approaching the staleness threshold; the second moves anything past it to
 * {@code NEEDS_RECONFIRMATION}, which removes it from public search because search only
 * ever returns {@code APPROVED} listings.
 */
@Component
public class OpportunityFreshnessScheduler {

    private static final Logger log = LoggerFactory.getLogger(OpportunityFreshnessScheduler.class);
    private static final ZoneId UK = ZoneId.of("Europe/London");
    private static final DateTimeFormatter CYCLE_DATE = DateTimeFormatter.ISO_LOCAL_DATE;

    private final OpportunityRepository opportunityRepository;
    private final OpportunityReconfirmReminderRepository reminderRepository;
    private final OrganisationMemberRepository memberRepository;
    private final NotificationDispatcher notifications;
    private final GiveDayProperties properties;
    private final Clock clock;

    public OpportunityFreshnessScheduler(OpportunityRepository opportunityRepository,
                                         OpportunityReconfirmReminderRepository reminderRepository,
                                         OrganisationMemberRepository memberRepository,
                                         NotificationDispatcher notifications,
                                         GiveDayProperties properties,
                                         Clock clock) {
        this.opportunityRepository = opportunityRepository;
        this.reminderRepository = reminderRepository;
        this.memberRepository = memberRepository;
        this.notifications = notifications;
        this.properties = properties;
        this.clock = clock;
    }

    @Scheduled(cron = "${giveday.freshness.check-cron}")
    @Transactional
    public void run() {
        Instant now = Instant.now(clock);
        LocalDate today = LocalDate.ofInstant(now, UK);

        // Anything confirmed before this is stale; anything before the reminder cut-off is
        // close enough to stale to be worth warning about.
        Instant staleCutoff = today.minus(properties.freshness().staleAfter())
                .atStartOfDay(UK).toInstant();
        Instant remindCutoff = today.minus(properties.freshness().staleAfter())
                .plus(properties.freshness().remindBefore())
                .atStartOfDay(UK).toInstant();

        int reminded = remindPass(remindCutoff, staleCutoff, now);
        int expired = stalePass(staleCutoff);

        if (reminded > 0 || expired > 0) {
            log.info("Opportunity freshness: {} reminders sent, {} moved to NEEDS_RECONFIRMATION",
                    reminded, expired);
        }
    }

    private int remindPass(Instant remindCutoff, Instant staleCutoff, Instant now) {
        List<Opportunity> approaching =
                opportunityRepository.findApprovedNeedingReminder(remindCutoff, staleCutoff);
        int sent = 0;

        for (Opportunity opportunity : approaching) {
            // Deriving the cycle from the confirmation date means a fresh confirmation
            // starts a new cycle, and the unique constraint stops repeats within one.
            String cycle = "REMIND-" + CYCLE_DATE.format(
                    LocalDate.ofInstant(confirmationPoint(opportunity), UK));

            if (reminderRepository.existsByOpportunityIdAndReminderCycle(opportunity.getId(), cycle)) {
                continue;
            }

            notifyOrganisation(opportunity, NotificationType.OPPORTUNITY_FRESHNESS_REMINDER,
                    "Is this opportunity still running?",
                    "\"" + opportunity.getTitle() + "\" will stop appearing in search unless you "
                            + "confirm the availability is still accurate.");

            OpportunityReconfirmReminder reminder = new OpportunityReconfirmReminder();
            reminder.setOpportunity(opportunity);
            reminder.setReminderCycle(cycle);
            reminder.setSentAt(now);
            reminderRepository.save(reminder);
            sent++;
        }
        return sent;
    }

    private int stalePass(Instant staleCutoff) {
        List<Opportunity> stale = opportunityRepository.findApprovedConfirmedBefore(staleCutoff);
        for (Opportunity opportunity : stale) {
            opportunity.setModerationStatus(ModerationStatus.NEEDS_RECONFIRMATION);
            notifyOrganisation(opportunity, NotificationType.OPPORTUNITY_NEEDS_RECONFIRMATION,
                    "An opportunity has been paused",
                    "\"" + opportunity.getTitle() + "\" has been removed from search because its "
                            + "availability has not been confirmed recently. Confirm it to bring it back.");
        }
        return stale.size();
    }

    /** The point the freshness clock is measured from. */
    private Instant confirmationPoint(Opportunity opportunity) {
        if (opportunity.getLastAvailabilityConfirmedAt() != null) {
            return opportunity.getLastAvailabilityConfirmedAt();
        }
        return opportunity.getPublishedAt() != null
                ? opportunity.getPublishedAt() : opportunity.getCreatedAt();
    }

    private void notifyOrganisation(Opportunity opportunity, NotificationType type,
                                    String title, String body) {
        memberRepository.findByOrganisationIdAndStatus(
                        opportunity.getOrganisation().getId(), MembershipStatus.ACTIVE)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), type, title, body,
                        "/org/" + opportunity.getOrganisation().getId() + "/freshness",
                        "OPPORTUNITY", opportunity.getId())));
    }
}
