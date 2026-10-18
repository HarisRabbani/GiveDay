package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingReminderRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.OpportunityReconfirmReminderRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The three scheduled jobs: booking reminders and opportunity freshness.
 *
 * <p>Each is driven directly rather than through cron, and each is run twice to prove the
 * deduplication actually holds — a reminder that fires every night would be worse than no
 * reminder at all.
 */
@Import(TestDataFactory.class)
class SchedulerIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private BookingReminderScheduler bookingReminderScheduler;
    @Autowired
    private OpportunityFreshnessScheduler freshnessScheduler;
    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private BookingReminderRepository reminderRepository;
    @Autowired
    private OpportunityReconfirmReminderRepository reconfirmReminderRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private NotificationRepository notificationRepository;

    private Organisation organisation;
    private AppUser volunteer;

    @BeforeEach
    void setUp() {
        reminderRepository.deleteAll();
        reconfirmReminderRepository.deleteAll();
        notificationRepository.deleteAll();
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        organisation = fixtures.verifiedOrganisation("Scheduler Trust");
        volunteer = fixtures.volunteer("scheduled@example.com");
        fixtures.member(organisation, fixtures.volunteer("staff-sched@example.com"),
                OrganisationRole.ADMIN);
    }

    @Test
    @DisplayName("Booking reminders fire at the configured lead times, exactly once each")
    void bookingRemindersAreSentOnceAtEachLeadTime() {
        Opportunity opportunity = fixtures.approvedOpportunity(organisation, "Reminder day");

        // The default lead times are 7 and 1 days.
        OpportunitySlot inSevenDays = fixtures.slot(opportunity, LocalDate.now().plusDays(7),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        OpportunitySlot tomorrow = fixtures.slot(opportunity, LocalDate.now().plusDays(1),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        OpportunitySlot inThreeDays = fixtures.slot(opportunity, LocalDate.now().plusDays(3),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 5);

        fixtures.booking(opportunity, inSevenDays, volunteer, 1, BookingStatus.ACCEPTED);
        fixtures.booking(opportunity, tomorrow, volunteer, 1, BookingStatus.ACCEPTED);
        // Not a lead time, so this one must not be reminded about.
        fixtures.booking(opportunity, inThreeDays, volunteer, 1, BookingStatus.ACCEPTED);
        // A request that was never accepted must not produce a reminder either.
        OpportunitySlot alsoTomorrow = fixtures.slot(opportunity, LocalDate.now().plusDays(1),
                LocalTime.of(14, 0), LocalTime.of(16, 0), 5);
        fixtures.booking(opportunity, alsoTomorrow, volunteer, 1, BookingStatus.REQUESTED);

        bookingReminderScheduler.run();
        assertThat(reminderRepository.count()).isEqualTo(2);

        // Running again the same day must not send a second reminder.
        bookingReminderScheduler.run();
        assertThat(reminderRepository.count()).isEqualTo(2);
    }

    @Test
    @DisplayName("An opportunity confirmed recently is left alone")
    void freshOpportunityIsUntouched() {
        Opportunity fresh = fixtures.approvedOpportunity(organisation, "Recently confirmed");
        setConfirmedDaysAgo(fresh.getId(), 10);

        freshnessScheduler.run();

        assertThat(opportunityRepository.findById(fresh.getId()).orElseThrow()
                .getModerationStatus()).isEqualTo(ModerationStatus.APPROVED);
        assertThat(reconfirmReminderRepository.count()).isZero();
    }

    @Test
    @DisplayName("An opportunity approaching staleness gets one reminder, not one a night")
    void approachingStalenessRemindsOnce() {
        // Stale after 90 days, remind 14 days before: 80 days ago is inside the window.
        Opportunity approaching = fixtures.approvedOpportunity(organisation, "Getting old");
        setConfirmedDaysAgo(approaching.getId(), 80);

        freshnessScheduler.run();
        assertThat(reconfirmReminderRepository.count()).isEqualTo(1);
        assertThat(opportunityRepository.findById(approaching.getId()).orElseThrow()
                .getModerationStatus()).isEqualTo(ModerationStatus.APPROVED);

        freshnessScheduler.run();
        freshnessScheduler.run();
        assertThat(reconfirmReminderRepository.count())
                .as("the dedupe row must stop a nightly repeat")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("A stale opportunity leaves public search and can be brought back by confirming")
    void staleOpportunityNeedsReconfirmation() {
        Opportunity stale = fixtures.approvedOpportunity(organisation, "Long forgotten");
        setConfirmedDaysAgo(stale.getId(), 95);

        freshnessScheduler.run();

        Opportunity after = opportunityRepository.findById(stale.getId()).orElseThrow();
        assertThat(after.getModerationStatus()).isEqualTo(ModerationStatus.NEEDS_RECONFIRMATION);

        // The organisation was told about it.
        assertThat(notificationRepository.findAll().stream()
                .anyMatch(n -> n.getType().equals("OPPORTUNITY_NEEDS_RECONFIRMATION"))).isTrue();
    }

    @Test
    @DisplayName("Confirming availability resets the clock and restores the listing")
    void confirmingAvailabilityRestoresTheListing() {
        Opportunity stale = fixtures.approvedOpportunity(organisation, "Revivable");
        setConfirmedDaysAgo(stale.getId(), 95);
        freshnessScheduler.run();
        assertThat(opportunityRepository.findById(stale.getId()).orElseThrow()
                .getModerationStatus()).isEqualTo(ModerationStatus.NEEDS_RECONFIRMATION);

        AppUser staff = memberRepository.findByOrganisationId(organisation.getId(),
                PageRequest.of(0, 1)).getContent().get(0).getUser();
        opportunityServiceConfirm(staff.getId(), stale.getId());

        Opportunity revived = opportunityRepository.findById(stale.getId()).orElseThrow();
        assertThat(revived.getModerationStatus()).isEqualTo(ModerationStatus.APPROVED);
        assertThat(revived.getLastAvailabilityConfirmedAt()).isAfter(Instant.now().minusSeconds(60));

        // And a second sweep now leaves it alone.
        freshnessScheduler.run();
        assertThat(opportunityRepository.findById(stale.getId()).orElseThrow()
                .getModerationStatus()).isEqualTo(ModerationStatus.APPROVED);
    }

    @Autowired
    private OpportunityService opportunityService;

    private void opportunityServiceConfirm(java.util.UUID staffId, java.util.UUID opportunityId) {
        opportunityService.confirmAvailability(staffId, opportunityId);
    }

    /** Backdates the freshness clock without going through the service. */
    @Transactional
    protected void setConfirmedDaysAgo(java.util.UUID opportunityId, int days) {
        Opportunity opportunity = opportunityRepository.findById(opportunityId).orElseThrow();
        Instant when = Instant.now().minus(days, ChronoUnit.DAYS);
        opportunity.setLastAvailabilityConfirmedAt(when);
        opportunity.setPublishedAt(when);
        opportunityRepository.save(opportunity);
    }
}
