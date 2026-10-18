package com.giveday.service;

import com.giveday.admin.ModerationAudit;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Opportunity;
import com.giveday.domain.Organisation;
import com.giveday.domain.ReviewDirection;
import com.giveday.dto.ReviewRequest;
import com.giveday.mapper.BookingMapper;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.mapper.ReviewMapper;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The decisions {@code ReviewService.create} makes before it writes anything.
 *
 * <p>Deliberately a unit test with no Spring context and no database. Its companion,
 * {@code ReviewEligibilityIntegrationTest}, proves the same rules hold end to end against
 * real PostgreSQL; this one exists because the branching is what rots, and a test that runs
 * in milliseconds gets run. The value is in asserting that a refused review writes
 * <b>nothing</b> — which a mock can prove directly and a database test can only infer.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ReviewEligibilityUnitTest {

    @Mock private ReviewRepository reviewRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private OrganisationRepository organisationRepository;
    @Mock private OpportunityRepository opportunityRepository;
    @Mock private OrganisationMemberRepository memberRepository;
    @Mock private VolunteerProfileRepository volunteerProfileRepository;
    @Mock private AppUserRepository userRepository;
    @Mock private OrganisationAccess access;
    @Mock private ReviewMapper mapper;
    @Mock private BookingMapper bookingMapper;
    @Mock private OpportunityMapper opportunityMapper;
    @Mock private NotificationDispatcher notifications;
    @Mock private ModerationAudit moderationAudit;

    @InjectMocks private ReviewService reviewService;

    private Booking bookingWith(BookingStatus status, AppUser organiser) {
        Organisation organisation = new Organisation();
        organisation.setId(UUID.randomUUID());

        Opportunity opportunity = new Opportunity();
        opportunity.setId(UUID.randomUUID());
        opportunity.setOrganisation(organisation);

        Booking booking = new Booking();
        booking.setId(UUID.randomUUID());
        booking.setStatus(status);
        booking.setOrganiser(organiser);
        booking.setOpportunity(opportunity);
        return booking;
    }

    private AppUser user() {
        AppUser user = new AppUser();
        user.setId(UUID.randomUUID());
        return user;
    }

    private ReviewRequest request(UUID bookingId, ReviewDirection direction) {
        return new ReviewRequest(bookingId, direction, 5, 5, 5, 5, null, null, "Thank you");
    }

    @Test
    @DisplayName("A booking that was never completed cannot be reviewed")
    void anIncompleteBookingCannotBeReviewed() {
        AppUser organiser = user();
        Booking booking = bookingWith(BookingStatus.ACCEPTED, organiser);
        when(bookingRepository.findById(booking.getId())).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> reviewService.create(organiser.getId(),
                request(booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("completed");

        // The refusal must stop the write, not merely precede it.
        verify(reviewRepository, never()).saveAndFlush(any());
        verify(reviewRepository, never()).save(any());
    }

    @Test
    @DisplayName("A booking already reviewed in that direction cannot be reviewed again")
    void aSecondReviewInTheSameDirectionIsRefused() {
        AppUser organiser = user();
        Booking booking = bookingWith(BookingStatus.COMPLETED, organiser);
        when(bookingRepository.findById(booking.getId())).thenReturn(Optional.of(booking));
        when(reviewRepository.existsByBookingIdAndDirection(
                booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION)).thenReturn(true);

        assertThatThrownBy(() -> reviewService.create(organiser.getId(),
                request(booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("already been reviewed");

        verify(reviewRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("Only the volunteer who booked may review the organisation")
    void aStrangerCannotReviewSomebodyElsesBooking() {
        AppUser organiser = user();
        AppUser stranger = user();
        Booking booking = bookingWith(BookingStatus.COMPLETED, organiser);
        when(bookingRepository.findById(booking.getId())).thenReturn(Optional.of(booking));
        when(reviewRepository.existsByBookingIdAndDirection(any(), any())).thenReturn(false);

        assertThatThrownBy(() -> reviewService.create(stranger.getId(),
                request(booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not yours to review");

        verify(reviewRepository, never()).saveAndFlush(any());
        // And nobody is told about a review that was never written.
        verify(notifications, never()).dispatch(any());
    }

    @Test
    @DisplayName("A stranger is refused before the booking's state is revealed to them")
    void aStrangerLearnsNothingAboutTheBookingState() {
        // The state check used to run first, which made this endpoint an oracle: anyone
        // holding a booking id could tell a completed booking from an uncompleted one by
        // whether they got "only a completed booking can be reviewed" back.
        AppUser organiser = user();
        AppUser stranger = user();
        Booking booking = bookingWith(BookingStatus.ACCEPTED, organiser);
        when(bookingRepository.findById(booking.getId())).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> reviewService.create(stranger.getId(),
                request(booking.getId(), ReviewDirection.VOLUNTEER_TO_ORGANISATION)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("not yours to review")
                .hasMessageNotContaining("completed");
    }

    @Test
    @DisplayName("A booking that does not exist is reported as missing, not as ineligible")
    void anUnknownBookingIsNotFound() {
        UUID unknown = UUID.randomUUID();
        when(bookingRepository.findById(unknown)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> reviewService.create(UUID.randomUUID(),
                request(unknown, ReviewDirection.VOLUNTEER_TO_ORGANISATION)))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Booking");
    }
}
