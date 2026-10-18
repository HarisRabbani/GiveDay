package com.giveday.service;

import com.giveday.AbstractPostgresTest;
import com.giveday.TestDataFactory;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.Opportunity;
import com.giveday.domain.OpportunitySlot;
import com.giveday.domain.Organisation;
import com.giveday.domain.OrganisationRole;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.ReviewDirection;
import com.giveday.dto.ReviewRequest;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OpportunitySlotRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Review eligibility.
 *
 * <p>Reviews are the marketplace's trust signal, so they may only come from a booking that
 * actually happened, only from the people who were part of it, and only once. Everything
 * here is an attempt to write a review that should not exist.
 */
@Import(TestDataFactory.class)
class ReviewEligibilityIntegrationTest extends AbstractPostgresTest {

    @Autowired
    private ReviewService reviewService;
    @Autowired
    private TestDataFactory fixtures;

    @Autowired
    private ReviewRepository reviewRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private OpportunitySlotRepository slotRepository;
    @Autowired
    private OpportunityRepository opportunityRepository;
    @Autowired
    private OrganisationMemberRepository memberRepository;
    @Autowired
    private OrganisationRepository organisationRepository;
    @Autowired
    private AppUserRepository userRepository;

    private Organisation organisation;
    private AppUser staff;
    private AppUser volunteer;
    private AppUser stranger;
    private Opportunity opportunity;
    private Booking completed;

    @BeforeEach
    void setUp() {
        reviewRepository.deleteAll();
        bookingRepository.deleteAll();
        slotRepository.deleteAll();
        opportunityRepository.deleteAll();
        memberRepository.deleteAll();
        organisationRepository.deleteAll();
        userRepository.deleteAll();

        organisation = fixtures.verifiedOrganisation("Reviewed Trust");
        staff = fixtures.volunteer("review-staff@example.com");
        fixtures.member(organisation, staff, OrganisationRole.ADMIN);
        volunteer = fixtures.volunteer("reviewer@example.com");
        stranger = fixtures.volunteer("stranger-review@example.com");

        opportunity = fixtures.approvedOpportunity(organisation, "Reviewable day");
        OpportunitySlot past = fixtures.slot(opportunity, LocalDate.now().minusDays(7),
                LocalTime.of(9, 0), LocalTime.of(15, 0), 10);
        completed = fixtures.booking(opportunity, past, volunteer, 2, BookingStatus.COMPLETED);
    }

    private ReviewRequest volunteerReview(UUID bookingId, int overall) {
        return new ReviewRequest(bookingId, ReviewDirection.VOLUNTEER_TO_ORGANISATION,
                overall, 5, 5, 5, null, null, "Well organised and genuinely useful.");
    }

    private ReviewRequest organisationReview(UUID bookingId) {
        return new ReviewRequest(bookingId, ReviewDirection.ORGANISATION_TO_VOLUNTEER,
                null, 5, null, null, 5, 5, "Turned up on time and worked hard.");
    }

    @Test
    @DisplayName("The organiser of a completed booking can review the organisation")
    void organiserCanReviewAfterCompletion() {
        var review = reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 5));

        assertThat(review.id()).isNotNull();
        assertThat(reviewRepository.count()).isEqualTo(1);

        // The organisation's public rating is recomputed from it.
        Organisation rated = organisationRepository.findById(organisation.getId()).orElseThrow();
        assertThat(rated.getRatingCount()).isEqualTo(1);
        assertThat(rated.getRatingAverage()).isNotNull();
        assertThat(rated.getRatingAverage().doubleValue()).isEqualTo(5.0);
    }

    @Test
    @DisplayName("A booking that has not been completed cannot be reviewed")
    void cannotReviewAnIncompleteBooking() {
        OpportunitySlot future = fixtures.slot(opportunity, LocalDate.now().plusDays(14),
                LocalTime.of(9, 0), LocalTime.of(12, 0), 5);
        Booking pending = fixtures.booking(opportunity, future, volunteer, 1, BookingStatus.ACCEPTED);

        assertThatThrownBy(() -> reviewService.create(volunteer.getId(), volunteerReview(pending.getId(), 5)))
                .isInstanceOf(ApiException.class);
        assertThat(reviewRepository.count()).isZero();
    }

    @Test
    @DisplayName("Somebody who was not part of the booking cannot review it")
    void strangerCannotReview() {
        assertThatThrownBy(() -> reviewService.create(stranger.getId(), volunteerReview(completed.getId(), 5)))
                .isInstanceOf(ApiException.class);
        assertThat(reviewRepository.count()).isZero();
    }

    @Test
    @DisplayName("The same booking cannot be reviewed twice in the same direction")
    void noDuplicateReviews() {
        reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 5));

        assertThatThrownBy(() -> reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 4)))
                .isInstanceOf(ApiException.class);
        assertThat(reviewRepository.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Both directions may exist for one booking, and they are different reviews")
    void bothDirectionsAreIndependent() {
        reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 5));
        reviewService.create(staff.getId(), organisationReview(completed.getId()));

        assertThat(reviewRepository.count()).isEqualTo(2);
    }

    @Test
    @DisplayName("A volunteer cannot write the organisation's private review of themselves")
    void volunteerCannotWriteReputationReview() {
        assertThatThrownBy(() -> reviewService.create(volunteer.getId(), organisationReview(completed.getId())))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("Private volunteer reputation is not readable by an unverified organisation")
    void reputationIsRestrictedToVerifiedOrganisations() {
        reviewService.create(staff.getId(), organisationReview(completed.getId()));

        // A member of a verified organisation may read it.
        assertThat(reviewService.listAboutVolunteer(staff.getId(), volunteer.getId(),
                PageRequest.of(0, 10)).totalItems()).isEqualTo(1);

        // Somebody with no verified organisation may not.
        assertThatThrownBy(() -> reviewService.listAboutVolunteer(stranger.getId(), volunteer.getId(),
                PageRequest.of(0, 10)))
                .isInstanceOf(ApiException.class);

        Organisation unverified = fixtures.organisation("Unverified Reviewer",
                OrganisationStatus.PENDING_VERIFICATION, 53.48, -2.24, "Manchester");
        AppUser unverifiedStaff = fixtures.volunteer("unverified-reviewer@example.com");
        fixtures.member(unverified, unverifiedStaff, OrganisationRole.ADMIN);

        assertThatThrownBy(() -> reviewService.listAboutVolunteer(unverifiedStaff.getId(),
                volunteer.getId(), PageRequest.of(0, 10)))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("Private reputation never appears among an organisation's public reviews")
    void reputationIsNotPublic() {
        reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 4));
        reviewService.create(staff.getId(), organisationReview(completed.getId()));

        var publicReviews = reviewService.listForOrganisation(organisation.getId(), PageRequest.of(0, 10));
        assertThat(publicReviews.reviews().totalItems())
                .as("only the volunteer's public review is listed")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("Suspending a review removes it from the public rating")
    void suspendedReviewsDoNotCountTowardsRating() {
        var first = reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 5));
        assertThat(organisationRepository.findById(organisation.getId()).orElseThrow()
                .getRatingCount()).isEqualTo(1);

        AppUser admin = fixtures.admin("rating-admin@example.com");
        reviewService.applyModerationDecision(admin.getId(), first.id(),
                ModerationActionType.SUSPEND, "Suspended by the test");

        Organisation after = organisationRepository.findById(organisation.getId()).orElseThrow();
        assertThat(after.getRatingCount()).isZero();
    }

    @Test
    @DisplayName("Completed bookings awaiting a review are offered to the volunteer")
    void pendingReviewsAreListed() {
        assertThat(reviewService.listPending(volunteer.getId())).hasSize(1);

        reviewService.create(volunteer.getId(), volunteerReview(completed.getId(), 5));
        assertThat(reviewService.listPending(volunteer.getId())).isEmpty();
    }
}
