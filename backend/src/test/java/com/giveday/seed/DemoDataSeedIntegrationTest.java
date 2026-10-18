package com.giveday.seed;

import com.giveday.AbstractPostgresTest;
import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.Booking;
import com.giveday.domain.ReviewDirection;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.ModerationAction;
import com.giveday.domain.ModerationStatus;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.ReportStatus;
import com.giveday.repository.AppSeedRunRepository;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.AvailabilityPostRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.ContentReportRepository;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.FavouriteOpportunityRepository;
import com.giveday.repository.InvitationRepository;
import com.giveday.repository.MessageRepository;
import com.giveday.repository.NotificationRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.repository.SavedSearchRepository;
import com.giveday.repository.WaitlistEntryRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;

import java.util.List;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Exercises the demo dataset end to end: it generates, it is comprehensive enough to
 * demonstrate every screen, the documented credentials work, and running it twice does not
 * duplicate anything.
 */
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class DemoDataSeedIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private DemoDataGenerator generator;

    @Autowired
    private DemoDataSeeder seeder;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    @Autowired
    private AppSeedRunRepository seedRunRepository;
    @Autowired
    private AppUserRepository userRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private AvailabilityPostRepository availabilityPostRepository;
    @Autowired
    private InvitationRepository invitationRepository;
    @Autowired
    private ConversationRepository conversationRepository;
    @Autowired
    private MessageRepository messageRepository;
    @Autowired
    private ReviewRepository reviewRepository;
    @Autowired
    private FavouriteOpportunityRepository favouriteRepository;
    @Autowired
    private SavedSearchRepository savedSearchRepository;
    @Autowired
    private NotificationRepository notificationRepository;
    @Autowired
    private ContentReportRepository reportRepository;
    @Autowired
    private com.giveday.repository.ModerationActionRepository moderationActionRepository;
    @Autowired
    private WaitlistEntryRepository waitlistRepository;

    /**
     * Empties every application table, leaving the Flyway-managed reference data alone.
     *
     * <p>Other test classes in the same JVM share this database, so the seed has to start
     * from a genuinely clean slate — which is also the scenario the product actually
     * supports: seeding a brand new database.
     */
    private void emptyApplicationTables() {
        jdbcTemplate.execute("""
                TRUNCATE TABLE
                    saved_search_match, saved_search_activity_type, saved_search_cause_type, saved_search,
                    favourite_opportunity, favourite_organisation,
                    review, content_report, moderation_action, notification,
                    message, conversation_participant, conversation, user_block,
                    invitation,
                    availability_post_skill, availability_post_weekday,
                    availability_post_activity_type, availability_post_cause_type, availability_post,
                    booking_reminder, waitlist_entry, booking,
                    opportunity_reconfirm_reminder, opportunity_image, opportunity_skill,
                    opportunity_activity_type, opportunity_cause_type, opportunity_slot, opportunity,
                    organisation_image, organisation_member, organisation,
                    volunteer_profile_activity_type, volunteer_profile_cause_type, volunteer_profile,
                    email_verification_token, password_reset_token,
                    user_notification_preference, user_platform_role, app_user,
                    media_asset, app_seed_run
                RESTART IDENTITY CASCADE
                """);
    }

    @Test
    @Order(1)
    @DisplayName("Seeding produces a dataset big enough to demonstrate every screen")
    void seedProducesAComprehensiveDataset() {
        emptyApplicationTables();
        generator.generate();

        assertThat(organisationRepository.count()).isEqualTo(25);
        assertThat(userRepository.count()).isGreaterThanOrEqualTo(81);
        assertThat(opportunityRepository.count()).isBetween(60L, 100L);
        assertThat(slotRepository.count()).isGreaterThanOrEqualTo(200);
        assertThat(bookingRepository.count()).isGreaterThanOrEqualTo(40);
        assertThat(availabilityPostRepository.count()).isBetween(15L, 25L);
        assertThat(reviewRepository.count()).isGreaterThanOrEqualTo(20);
        assertThat(invitationRepository.count()).isGreaterThanOrEqualTo(5);
        assertThat(conversationRepository.count()).isGreaterThanOrEqualTo(5);
        assertThat(messageRepository.count()).isGreaterThanOrEqualTo(10);
        assertThat(favouriteRepository.count()).isGreaterThanOrEqualTo(10);
        assertThat(savedSearchRepository.count()).isGreaterThanOrEqualTo(5);
        assertThat(notificationRepository.count()).isGreaterThanOrEqualTo(10);
        assertThat(reportRepository.count()).isGreaterThanOrEqualTo(4);
        assertThat(waitlistRepository.count()).isGreaterThanOrEqualTo(1);
    }

    @Test
    @Order(2)
    @DisplayName("Every moderation queue has something in it")
    void moderationQueuesArePopulated() {
        assertThat(organisationRepository.countByStatus(OrganisationStatus.PENDING_VERIFICATION))
                .isPositive();
        assertThat(opportunityRepository.countByModerationStatus(ModerationStatus.PENDING_APPROVAL))
                .isPositive();
        assertThat(availabilityPostRepository.countByStatus(AvailabilityPostStatus.PENDING_APPROVAL))
                .isPositive();
        assertThat(reportRepository.countByStatus(ReportStatus.OPEN)).isPositive();

        // And a spread of other states, so every UI state is reachable.
        assertThat(opportunityRepository.countByModerationStatus(ModerationStatus.APPROVED)).isPositive();
        assertThat(opportunityRepository.countByModerationStatus(ModerationStatus.CHANGES_REQUESTED))
                .isPositive();
        assertThat(opportunityRepository.countByModerationStatus(ModerationStatus.NEEDS_RECONFIRMATION))
                .isPositive();
        assertThat(organisationRepository.countByStatus(OrganisationStatus.SUSPENDED)).isPositive();
    }

    @Test
    @Order(2)
    @DisplayName("The audit trail is populated, so the admin history screen is not empty")
    void moderationHistoryIsSeeded() {
        // Every organisation, opportunity and post the seed moderated reached its status
        // through a decision, and the trail is the record of that. Without it the audit
        // screen demonstrates as blank, which misrepresents what the product does.
        List<ModerationAction> actions = moderationActionRepository.findAll();
        assertThat(actions).isNotEmpty();

        assertThat(actions.stream().map(ModerationAction::getEntityType).distinct())
                .contains("ORGANISATION", "OPPORTUNITY", "AVAILABILITY_POST");

        // A decision that records neither what it was nor what it produced is not an audit
        // trail, so both ends of every transition must be present.
        assertThat(actions).allSatisfy(action -> {
            assertThat(action.getAction()).isNotNull();
            assertThat(action.getNewState()).isNotBlank();
            assertThat(action.getAdmin()).isNotNull();
            assertThat(action.getCreatedAt()).isNotNull();
        });
    }

    @Test
    @Order(2)
    @DisplayName("Some completed sessions are left unreviewed, so the review screen is demonstrable")
    void someSessionsAwaitAReview() {
        // If the seed reviewed every completed booking, a volunteer's "leave a review" screen
        // would always be empty and that whole journey would be invisible in the demo.
        // Counted per booking rather than by total rows: the seed writes reviews in both
        // directions, so the row count says nothing about how many sessions are still open.
        List<Booking> completed = bookingRepository.findAll().stream()
                .filter(booking -> booking.getStatus() == BookingStatus.COMPLETED)
                .toList();
        assertThat(completed).isNotEmpty();

        long awaiting = completed.stream()
                .filter(booking -> !reviewRepository.existsByBookingIdAndDirection(
                        booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION))
                .count();
        long reviewed = completed.size() - awaiting;

        assertThat(reviewed).as("most sessions should carry a review").isPositive();
        assertThat(awaiting).as("some sessions should still be awaiting one").isPositive();
    }

    @Test
    @Order(3)
    @DisplayName("Bookings cover the full range of statuses, including completed history")
    void bookingsCoverEveryStatus() {
        for (BookingStatus status : BookingStatus.values()) {
            assertThat(bookingRepository.countByStatus(status))
                    .as("bookings with status %s", status)
                    .isPositive();
        }
    }

    @Test
    @Order(4)
    @DisplayName("Slots are generated relative to today, so the dataset never goes stale")
    void slotsAreRelativeToToday() {
        LocalDate today = LocalDate.now();
        long future = slotRepository.findAll().stream()
                .filter(slot -> !slot.getSlotDate().isBefore(today)).count();
        long past = slotRepository.findAll().stream()
                .filter(slot -> slot.getSlotDate().isBefore(today)).count();

        assertThat(future).as("future slots").isGreaterThanOrEqualTo(200);
        assertThat(past).as("past slots, so history and reviews have something to hang on").isPositive();
    }

    @Test
    @Order(5)
    @DisplayName("The documented demo accounts can sign in")
    void demoCredentialsWork() throws Exception {
        signIn(DemoDataGenerator.ADMIN_EMAIL, DemoDataGenerator.ADMIN_PASSWORD, "PLATFORM_ADMIN");
        signIn(DemoDataGenerator.VOLUNTEER_EMAIL, DemoDataGenerator.VOLUNTEER_PASSWORD, "VOLUNTEER");
        signIn(DemoDataGenerator.ORGANISATION_EMAIL, DemoDataGenerator.ORGANISATION_PASSWORD,
                "ORGANISATION");
    }

    @Test
    @Order(6)
    @DisplayName("Seeded opportunities are publicly searchable")
    void seededOpportunitiesAreSearchable() throws Exception {
        mockMvc.perform(get("/api/opportunities/search").param("pageSize", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results.totalItems").value(org.hamcrest.Matchers.greaterThan(0)))
                .andExpect(jsonPath("$.results.items[0].organisation.verified").value(true));

        mockMvc.perform(get("/api/opportunities/featured"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThan(0)));

        // A realistic product query: a team of three near Manchester.
        mockMvc.perform(get("/api/opportunities/search")
                        .param("location", "Manchester")
                        .param("groupSize", "3")
                        .param("radiusKm", "40"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resolvedLocation.name").value("Manchester"));
    }

    @Test
    @Order(7)
    @DisplayName("Seeding again does not duplicate anything")
    void seedingIsIdempotent() {
        assertThat(seedRunRepository.existsBySeedId("demo-data-v1")).isTrue();

        long organisations = organisationRepository.count();
        long opportunities = opportunityRepository.count();
        long users = userRepository.count();
        long bookings = bookingRepository.count();

        // The seeder is what the application actually runs at startup; it must notice the
        // marker and do nothing.
        seeder.run(new org.springframework.boot.DefaultApplicationArguments());
        seeder.run(new org.springframework.boot.DefaultApplicationArguments());

        assertThat(organisationRepository.count()).isEqualTo(organisations);
        assertThat(opportunityRepository.count()).isEqualTo(opportunities);
        assertThat(userRepository.count()).isEqualTo(users);
        assertThat(bookingRepository.count()).isEqualTo(bookings);
        assertThat(seedRunRepository.findAll()).hasSize(1);
    }

    private void signIn(String email, String password, String expectedRole) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mockMvc.perform(post("/api/auth/login").with(csrf()).session(session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", email, "password", password))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.roles", org.hamcrest.Matchers.hasItem(expectedRole)));

        mockMvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk());
    }
}
