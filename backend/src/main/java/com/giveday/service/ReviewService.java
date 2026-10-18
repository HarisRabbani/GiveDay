package com.giveday.service;

import com.giveday.admin.ModerationAudit;
import com.giveday.domain.AppUser;
import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.MembershipStatus;
import com.giveday.domain.ModerationActionType;
import com.giveday.domain.OrganisationStatus;
import com.giveday.domain.Review;
import com.giveday.domain.ReviewDirection;
import com.giveday.domain.ReviewStatus;
import com.giveday.domain.VolunteerProfile;
import com.giveday.dto.PageResponse;
import com.giveday.dto.PendingReviewResponse;
import com.giveday.dto.RatingBreakdownResponse;
import com.giveday.dto.ReviewRequest;
import com.giveday.dto.ReviewResponse;
import com.giveday.dto.ReviewsPageResponse;
import com.giveday.mapper.BookingMapper;
import com.giveday.mapper.OpportunityMapper;
import com.giveday.mapper.ReviewMapper;
import com.giveday.notification.NotificationDispatcher;
import com.giveday.notification.NotificationType;
import com.giveday.repository.AppUserRepository;
import com.giveday.repository.BookingRepository;
import com.giveday.repository.OpportunityRepository;
import com.giveday.repository.OrganisationMemberRepository;
import com.giveday.repository.OrganisationRepository;
import com.giveday.repository.ReviewRepository;
import com.giveday.repository.VolunteerProfileRepository;
import com.giveday.support.ApiException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

/**
 * Reviews of a completed booking, in either direction.
 *
 * <p>Eligibility is the point of this class: a review can only be written from a
 * {@code COMPLETED} booking, only by the right party, and only once per (booking,
 * direction). The organisation-to-volunteer direction is a private reputation signal —
 * it is never surfaced by a public endpoint, and is only ever shown to a verified
 * organisation, and only when the volunteer has opted in to participating.
 */
@Service
public class ReviewService {

    private final ReviewRepository reviewRepository;
    private final BookingRepository bookingRepository;
    private final OrganisationRepository organisationRepository;
    private final OpportunityRepository opportunityRepository;
    private final OrganisationMemberRepository memberRepository;
    private final VolunteerProfileRepository volunteerProfileRepository;
    private final AppUserRepository userRepository;
    private final OrganisationAccess access;
    private final ReviewMapper mapper;
    private final BookingMapper bookingMapper;
    private final OpportunityMapper opportunityMapper;
    private final NotificationDispatcher notifications;
    private final ModerationAudit moderationAudit;

    public ReviewService(ReviewRepository reviewRepository,
                         BookingRepository bookingRepository,
                         OrganisationRepository organisationRepository,
                         OpportunityRepository opportunityRepository,
                         OrganisationMemberRepository memberRepository,
                         VolunteerProfileRepository volunteerProfileRepository,
                         AppUserRepository userRepository,
                         OrganisationAccess access,
                         ReviewMapper mapper,
                         BookingMapper bookingMapper,
                         OpportunityMapper opportunityMapper,
                         NotificationDispatcher notifications,
                         ModerationAudit moderationAudit) {
        this.reviewRepository = reviewRepository;
        this.bookingRepository = bookingRepository;
        this.organisationRepository = organisationRepository;
        this.opportunityRepository = opportunityRepository;
        this.memberRepository = memberRepository;
        this.volunteerProfileRepository = volunteerProfileRepository;
        this.userRepository = userRepository;
        this.access = access;
        this.mapper = mapper;
        this.bookingMapper = bookingMapper;
        this.opportunityMapper = opportunityMapper;
        this.notifications = notifications;
        this.moderationAudit = moderationAudit;
    }

    // ------------------------------------------------------------------ create

    /**
     * The caller is either the volunteer who booked, or a member of the organisation that
     * hosted it. Anyone else gets 403 and learns nothing else about the booking.
     */
    private void requireInvolvement(UUID userId, Booking booking) {
        boolean organiser = booking.getOrganiser().getId().equals(userId);
        boolean hosted = access.isMember(userId,
                booking.getOpportunity().getOrganisation().getId());
        if (!organiser && !hosted) {
            throw ApiException.forbidden("This booking is not yours to review");
        }
    }

    @Transactional
    public ReviewResponse create(UUID userId, ReviewRequest request) {
        Booking booking = bookingRepository.findById(request.bookingId())
                .orElseThrow(() -> ApiException.notFound("Booking"));

        // Establish that the caller has anything to do with this booking before saying a
        // word about its state. Checking the state first turns the endpoint into an
        // oracle: anyone holding a booking id learns whether it is completed, whoever it
        // belongs to. The direction-specific checks below then confirm they hold the
        // particular role this review requires.
        requireInvolvement(userId, booking);

        if (booking.getStatus() != BookingStatus.COMPLETED) {
            throw ApiException.conflict("review.not_completed",
                    "Only a completed booking can be reviewed");
        }
        if (reviewRepository.existsByBookingIdAndDirection(booking.getId(), request.direction())) {
            throw ApiException.conflict("review.duplicate", "This booking has already been reviewed");
        }

        Review review = new Review();
        review.setBooking(booking);
        review.setDirection(request.direction());
        review.setOrganisation(booking.getOpportunity().getOrganisation());
        review.setOpportunity(booking.getOpportunity());
        review.setStatus(ReviewStatus.PUBLISHED);
        review.setComment(blankToNull(request.comment()));

        if (request.direction() == ReviewDirection.VOLUNTEER_TO_ORGANISATION) {
            if (!booking.getOrganiser().getId().equals(userId)) {
                throw ApiException.forbidden("Only the person who booked this session can review it");
            }
            requireRating(request.overallRating(), "an overall rating");
            requireRating(request.communicationRating(), "a communication rating");
            requireRating(request.organisationRating(), "an organisation rating");
            requireRating(request.accuracyRating(), "an accuracy rating");

            review.setAuthor(booking.getOrganiser());
            review.setOverallRating(request.overallRating());
            review.setCommunicationRating(request.communicationRating());
            review.setOrganisationRating(request.organisationRating());
            review.setAccuracyRating(request.accuracyRating());
        } else {
            UUID organisationId = booking.getOpportunity().getOrganisation().getId();
            if (!access.isMember(userId, organisationId)) {
                throw ApiException.forbidden(
                        "Only a member of this organisation can review the volunteer");
            }
            requireRating(request.communicationRating(), "a communication rating");
            requireRating(request.reliabilityRating(), "a reliability rating");
            requireRating(request.preparednessRating(), "a preparedness rating");

            AppUser author = userRepository.getReferenceById(userId);
            review.setAuthor(author);
            review.setSubject(booking.getOrganiser());
            review.setCommunicationRating(request.communicationRating());
            review.setReliabilityRating(request.reliabilityRating());
            review.setPreparednessRating(request.preparednessRating());
        }

        try {
            reviewRepository.saveAndFlush(review);
        } catch (DataIntegrityViolationException e) {
            // A concurrent request won the race against the pre-check above.
            throw ApiException.conflict("review.duplicate", "This booking has already been reviewed");
        }

        recomputeRatings(review.getOrganisation().getId(), review.getOpportunity().getId());
        notifySubject(review);
        return mapper.toResponse(review);
    }

    // ------------------------------------------------------------------ moderation

    /** Mirrors {@code OpportunityService.applyModerationDecision}. */
    @Transactional
    public void applyModerationDecision(UUID adminUserId, UUID reviewId,
                                        ModerationActionType action, String reason) {
        Review review = require(reviewId);
        ReviewStatus previous = review.getStatus();
        ReviewStatus next = switch (action) {
            case APPROVE, RESTORE -> ReviewStatus.PUBLISHED;
            case SUSPEND -> ReviewStatus.SUSPENDED;
            case REJECT, ARCHIVE -> ReviewStatus.REMOVED;
            case REQUEST_CHANGES, GRANT_ROLE, REVOKE_ROLE -> throw ApiException.badRequest("review.unsupported_action",
                    "A review can only be published, suspended or removed");
        };

        review.setStatus(next);
        review.setModerationReason(reason);
        moderationAudit.record(adminUserId, "REVIEW", reviewId, action, previous.name(), next.name(), reason);
        recomputeRatings(review.getOrganisation().getId(), review.getOpportunity().getId());
    }

    @Transactional
    public void delete(UUID userId, boolean isAdmin, UUID reviewId) {
        Review review = require(reviewId);
        if (!isAdmin && !review.getAuthor().getId().equals(userId)) {
            throw ApiException.forbidden("You cannot delete this review");
        }
        UUID organisationId = review.getOrganisation().getId();
        UUID opportunityId = review.getOpportunity().getId();
        reviewRepository.delete(review);
        reviewRepository.flush();
        recomputeRatings(organisationId, opportunityId);
    }

    // ------------------------------------------------------------------ reads

    @Transactional(readOnly = true)
    public ReviewsPageResponse listForOpportunity(UUID opportunityId, Pageable pageable) {
        Page<Review> page = reviewRepository.findByOpportunityIdAndDirectionAndStatus(
                opportunityId, ReviewDirection.VOLUNTEER_TO_ORGANISATION, ReviewStatus.PUBLISHED, pageable);
        RatingBreakdownResponse rating = mapper.toBreakdown(
                reviewRepository.opportunityRating(opportunityId),
                reviewRepository.opportunityRatingBreakdown(opportunityId));
        return new ReviewsPageResponse(PageResponse.of(page, mapper::toResponse), rating);
    }

    @Transactional(readOnly = true)
    public ReviewsPageResponse listForOrganisation(UUID organisationId, Pageable pageable) {
        Page<Review> page = reviewRepository.findByOrganisationIdAndDirectionAndStatus(
                organisationId, ReviewDirection.VOLUNTEER_TO_ORGANISATION, ReviewStatus.PUBLISHED, pageable);
        RatingBreakdownResponse rating = mapper.toBreakdown(
                reviewRepository.organisationRating(organisationId),
                reviewRepository.organisationRatingBreakdown(organisationId));
        return new ReviewsPageResponse(PageResponse.of(page, mapper::toResponse), rating);
    }

    @Transactional(readOnly = true)
    public PageResponse<ReviewResponse> listMine(UUID userId, Pageable pageable) {
        return PageResponse.of(reviewRepository.findByAuthorIdOrderByCreatedAtDesc(userId, pageable),
                mapper::toResponse);
    }

    @Transactional(readOnly = true)
    public List<PendingReviewResponse> listPending(UUID userId) {
        return bookingRepository.findAwaitingVolunteerReview(userId).stream()
                .map(booking -> new PendingReviewResponse(
                        booking.getId(),
                        booking.getReference(),
                        bookingMapper.toOpportunitySummary(booking.getOpportunity()),
                        opportunityMapper.toOrganisationSummary(booking.getOpportunity().getOrganisation()),
                        booking.getSlot().getSlotDate()))
                .toList();
    }

    /** Private reputation: visible only to a member of a verified organisation. */
    @Transactional(readOnly = true)
    public PageResponse<ReviewResponse> listAboutVolunteer(UUID callerId, UUID subjectUserId, Pageable pageable) {
        requireVerifiedOrganisationMember(callerId);

        VolunteerProfile profile = volunteerProfileRepository.findById(subjectUserId).orElse(null);
        if (profile != null && !profile.isParticipateInReputation()) {
            return PageResponse.empty(pageable.getPageNumber(), pageable.getPageSize());
        }

        Page<Review> page = reviewRepository.findBySubjectIdAndDirectionAndStatus(
                subjectUserId, ReviewDirection.ORGANISATION_TO_VOLUNTEER, ReviewStatus.PUBLISHED, pageable);
        return PageResponse.of(page, mapper::toResponse);
    }

    // ------------------------------------------------------------------ internals

    private void requireVerifiedOrganisationMember(UUID userId) {
        List<UUID> organisationIds = access.organisationIdsFor(userId);
        boolean verifiedMember = !organisationIds.isEmpty()
                && organisationRepository.findAllById(organisationIds).stream()
                        .anyMatch(organisation -> organisation.getStatus() == OrganisationStatus.VERIFIED);
        if (!verifiedMember) {
            throw ApiException.forbidden(
                    "Only a member of a verified organisation can see volunteer reputation");
        }
    }

    private void requireRating(Integer value, String what) {
        if (value == null || value < 1 || value > 5) {
            throw ApiException.unprocessable("review.rating_required", "Give " + what + " from 1 to 5");
        }
    }

    /**
     * Recomputes and stores the average and count shown on the organisation and the
     * opportunity, from PUBLISHED VOLUNTEER_TO_ORGANISATION reviews only.
     */
    private void recomputeRatings(UUID organisationId, UUID opportunityId) {
        var organisation = organisationRepository.getReferenceById(organisationId);
        applyAggregate(reviewRepository.organisationRating(organisationId),
                organisation::setRatingAverage, organisation::setRatingCount);

        var opportunity = opportunityRepository.getReferenceById(opportunityId);
        applyAggregate(reviewRepository.opportunityRating(opportunityId),
                opportunity::setRatingAverage, opportunity::setRatingCount);
    }

    private void applyAggregate(List<Object[]> row, Consumer<BigDecimal> averageSetter, IntConsumer countSetter) {
        double average = 0;
        long count = 0;
        if (!row.isEmpty()) {
            average = ((Number) row.get(0)[0]).doubleValue();
            count = ((Number) row.get(0)[1]).longValue();
        }
        averageSetter.accept(count == 0 ? null : BigDecimal.valueOf(average).setScale(2, RoundingMode.HALF_UP));
        countSetter.accept((int) count);
    }

    private void notifySubject(Review review) {
        if (review.getDirection() == ReviewDirection.ORGANISATION_TO_VOLUNTEER) {
            notifications.dispatch(new NotificationDispatcher.Request(
                    review.getSubject().getId(), NotificationType.REVIEW_RECEIVED,
                    "You have a new review",
                    review.getOrganisation().getName() + " reviewed your volunteering on "
                            + review.getOpportunity().getTitle(),
                    "/my/reviews", "REVIEW", review.getId()));
            return;
        }
        memberRepository.findByOrganisationIdAndStatus(review.getOrganisation().getId(), MembershipStatus.ACTIVE)
                .forEach(member -> notifications.dispatch(new NotificationDispatcher.Request(
                        member.getUser().getId(), NotificationType.REVIEW_RECEIVED,
                        "You have a new review",
                        review.getAuthor().getDisplayName() + " reviewed " + review.getOpportunity().getTitle(),
                        "/org/" + review.getOrganisation().getId() + "/reviews", "REVIEW", review.getId())));
    }

    private Review require(UUID reviewId) {
        return reviewRepository.findById(reviewId).orElseThrow(() -> ApiException.notFound("Review"));
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
