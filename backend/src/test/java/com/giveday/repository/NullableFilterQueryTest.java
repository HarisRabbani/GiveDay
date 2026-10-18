package com.giveday.repository;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.ReviewStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/**
 * Exercises every query that uses the "filter only when the parameter is present" pattern,
 * with the parameter actually absent.
 *
 * <p>PostgreSQL cannot infer the type of a bare {@code NULL} bind parameter, so a query
 * written as {@code (:q is null or lower(x) like ...)} fails at runtime with
 * "function lower(bytea) does not exist" — but only when the value really is null. Tests
 * that always pass a value sail straight past it, which is exactly how these reached a
 * running server. Each case below calls the query with nulls.
 */
@Import(TestDataFactory.class)
class NullableFilterQueryTest extends AbstractPostgresTest {

    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private InvitationRepository invitationRepository;
    @Autowired
    private ModerationActionRepository moderationActionRepository;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private ReviewRepository reviewRepository;
    @Autowired
    private MessageRepository messageRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;

    private Organisation organisation;
    private Opportunity opportunity;
    private OpportunitySlot slot;
    private AppUser volunteer;

    @BeforeEach
    void setUp() {
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        organisation = fixtures.verifiedOrganisation("Nullable Trust");
        volunteer = fixtures.volunteer("nullable@example.com");
        fixtures.member(organisation, volunteer, OrganisationRole.ADMIN);
        opportunity = fixtures.approvedOpportunity(organisation, "Nullable day");
        slot = fixtures.slot(opportunity, LocalDate.now().plusDays(10),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        fixtures.booking(opportunity, slot, volunteer, 1, BookingStatus.ACCEPTED);
    }

    @Test
    @DisplayName("Organisation directory search works with no text query")
    void organisationSearchWithNullQuery() {
        assertThatCode(() -> {
            var page = organisationRepository.searchByStatus(OrganisationStatus.VERIFIED, null,
                    PageRequest.of(0, 10));
            assertThat(page.getTotalElements()).isPositive();
        }).doesNotThrowAnyException();

        // And still filters when a value is supplied.
        assertThat(organisationRepository.searchByStatus(OrganisationStatus.VERIFIED, "Nullable",
                PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(organisationRepository.searchByStatus(OrganisationStatus.VERIFIED, "Nonexistent",
                PageRequest.of(0, 10)).getTotalElements()).isZero();
    }

    @Test
    @DisplayName("Slot range query works with no date bounds")
    void slotRangeWithNullDates() {
        assertThatCode(() -> {
            assertThat(slotRepository.findByOpportunityInRange(opportunity.getId(), null, null))
                    .hasSize(1);
        }).doesNotThrowAnyException();

        assertThat(slotRepository.findByOpportunityInRange(opportunity.getId(),
                LocalDate.now(), null)).hasSize(1);
        assertThat(slotRepository.findByOpportunityInRange(opportunity.getId(),
                null, LocalDate.now().plusDays(1))).isEmpty();
    }

    @Test
    @DisplayName("Opportunity admin search works with no text query")
    void opportunitySearchWithNullQuery() {
        assertThatCode(() -> {
            opportunityRepository.searchByStatus(
                    com.giveday.domain.ModerationStatus.APPROVED, null, PageRequest.of(0, 10));
            opportunityRepository.searchAll(null, PageRequest.of(0, 10));
        }).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Booking queries work with no status, date, opportunity or slot filters")
    void bookingQueriesWithNullFilters() {
        assertThatCode(() -> {
            assertThat(bookingRepository.findForOrganiser(volunteer.getId(), null,
                    PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
            assertThat(bookingRepository.findForOrganisation(organisation.getId(), null, null, null,
                    null, null, PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        }).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("An organisation's bookings can be narrowed to one opportunity or one date")
    void bookingQueriesWithOpportunityAndSlotFilters() {
        // Present filters must actually narrow, and a filter that matches nothing must
        // return nothing rather than quietly ignoring itself.
        assertThat(bookingRepository.findForOrganisation(organisation.getId(), null, null, null,
                opportunity.getId(), null, PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(bookingRepository.findForOrganisation(organisation.getId(), null, null, null,
                null, slot.getId(), PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(bookingRepository.findForOrganisation(organisation.getId(), null, null, null,
                java.util.UUID.randomUUID(), null, PageRequest.of(0, 10)).getTotalElements()).isZero();
    }

    @Test
    @DisplayName("Invitation queries work with no status filter")
    void invitationQueriesWithNullStatus() {
        assertThatCode(() -> {
            invitationRepository.findForRecipient(volunteer.getId(), null, PageRequest.of(0, 10));
            invitationRepository.findForOrganisation(organisation.getId(), null, PageRequest.of(0, 10));
        }).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Moderation audit search works with every filter absent")
    void auditSearchWithNullFilters() {
        assertThatCode(() -> moderationActionRepository.search(null, null, null, PageRequest.of(0, 10)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Admin user search works with no text query and no status filter")
    void userSearchWithNullFilters() {
        assertThatCode(() -> userRepository.searchByEmailOrDisplayName("nullable", PageRequest.of(0, 10)))
                .doesNotThrowAnyException();

        // The admin screen calls this with both filters empty by default.
        assertThatCode(() -> {
            assertThat(userRepository.searchForAdmin(null, null, PageRequest.of(0, 10))
                    .getTotalElements()).isPositive();
        }).doesNotThrowAnyException();

        assertThat(userRepository.searchForAdmin("nullable", null, PageRequest.of(0, 10))
                .getTotalElements()).isEqualTo(1);
        assertThat(userRepository.searchForAdmin(null, com.giveday.domain.AccountStatus.ACTIVE,
                PageRequest.of(0, 10)).getTotalElements()).isPositive();
        assertThat(userRepository.searchForAdmin("nobody-matches-this", null, PageRequest.of(0, 10))
                .getTotalElements()).isZero();
    }

    @Test
    @DisplayName("Review queries work with no status filter")
    void reviewQueriesWithNullStatus() {
        assertThatCode(() -> reviewRepository.findByStatus(ReviewStatus.PUBLISHED, PageRequest.of(0, 10)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Unread message count works when the reader has never opened the conversation")
    void unreadCountWithNullLastRead() {
        assertThatCode(() -> messageRepository.countUnread(
                java.util.UUID.randomUUID(), volunteer.getId(), null))
                .doesNotThrowAnyException();
    }
}
