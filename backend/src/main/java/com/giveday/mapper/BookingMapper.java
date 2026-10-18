package com.giveday.mapper;

import com.giveday.domain.Booking;
import com.giveday.domain.BookingStatus;
import com.giveday.domain.Opportunity;
import com.giveday.dto.BookingResponse;
import com.giveday.dto.OpportunitySummaryDto;
import com.giveday.dto.VolunteerSummaryDto;
import com.giveday.dto.VolunteeringHistoryResponse;
import com.giveday.repository.ConversationRepository;
import com.giveday.repository.OpportunityImageRepository;
import com.giveday.repository.ReviewRepository;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Turns bookings into API responses, including the "what can I do next" flags the UI uses
 * to decide which buttons to show. The backend still re-checks every transition, so these
 * are a convenience, never the control.
 */
@Component
public class BookingMapper {

    private final OpportunityMapper opportunityMapper;
    private final OpportunityImageRepository imageRepository;
    private final ConversationRepository conversationRepository;
    private final ReviewRepository reviewRepository;

    public BookingMapper(OpportunityMapper opportunityMapper,
                         OpportunityImageRepository imageRepository,
                         ConversationRepository conversationRepository,
                         ReviewRepository reviewRepository) {
        this.opportunityMapper = opportunityMapper;
        this.imageRepository = imageRepository;
        this.conversationRepository = conversationRepository;
        this.reviewRepository = reviewRepository;
    }

    public BookingResponse toResponse(Booking booking, int bookedOnSlot, LocalDate today,
                                      boolean isOrganiser, boolean isOrganisation) {
        BookingStatus status = booking.getStatus();
        boolean sessionHasHappened = !booking.getSlot().getSlotDate().isAfter(today);

        boolean alreadyReviewed = reviewRepository.existsByBookingIdAndDirection(booking.getId(),
                com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION);

        return new BookingResponse(
                booking.getId(),
                booking.getReference(),
                status,
                toOpportunitySummary(booking.getOpportunity()),
                opportunityMapper.toOrganisationSummary(booking.getOpportunity().getOrganisation()),
                opportunityMapper.toSlotResponse(booking.getSlot(), bookedOnSlot, today),
                new VolunteerSummaryDto(booking.getOrganiser().getId(),
                        booking.getOrganiser().getDisplayName()),
                booking.getPartySize(),
                booking.getCompanyName(),
                booking.getTeamName(),
                booking.getVolunteerMessage(),
                booking.getOrganisationResponse(),
                booking.getCancellationReason(),
                hoursOf(booking),
                isOrganiser && status == BookingStatus.REQUESTED,
                (isOrganiser || isOrganisation) && status == BookingStatus.ACCEPTED,
                isOrganisation && status == BookingStatus.REQUESTED,
                isOrganisation && status == BookingStatus.REQUESTED,
                isOrganisation && status == BookingStatus.ACCEPTED && sessionHasHappened,
                isOrganiser && status == BookingStatus.COMPLETED && !alreadyReviewed,
                conversationRepository.findByBookingId(booking.getId())
                        .map(conversation -> conversation.getId()).orElse(null),
                booking.getRequestedAt(),
                booking.getAcceptedAt(),
                booking.getDeclinedAt(),
                booking.getWithdrawnAt(),
                booking.getCancelledAt(),
                booking.getCompletedAt());
    }

    public VolunteeringHistoryResponse toHistory(Booking booking) {
        double hours = hoursOf(booking);
        return new VolunteeringHistoryResponse(
                booking.getId(),
                booking.getReference(),
                booking.getOpportunity().getOrganisation().getName(),
                booking.getOpportunity().getOrganisation().getId(),
                booking.getOpportunity().getTitle(),
                booking.getOpportunity().getId(),
                booking.getSlot().getSlotDate(),
                booking.getSlot().getStartTime(),
                booking.getSlot().getEndTime(),
                booking.getPartySize(),
                hours,
                hours * booking.getPartySize(),
                booking.getCompanyName(),
                booking.getTeamName(),
                reviewRepository.existsByBookingIdAndDirection(booking.getId(),
                        com.giveday.domain.ReviewDirection.VOLUNTEER_TO_ORGANISATION));
    }

    public OpportunitySummaryDto toOpportunitySummary(Opportunity opportunity) {
        List<UUID> ids = List.of(opportunity.getId());
        UUID primaryImage = imageRepository.findCardImages(ids).stream()
                .findFirst()
                .map(image -> image.getMedia().getId())
                .orElse(null);

        return new OpportunitySummaryDto(
                opportunity.getId(),
                opportunity.getTitle(),
                opportunity.getSummary(),
                opportunity.getCity(),
                opportunity.getPostcode(),
                opportunity.getVenueName(),
                opportunity.isRemote(),
                primaryImage);
    }

    /** Session length in hours, to one decimal place. */
    public static double hoursOf(Booking booking) {
        long minutes = Duration.between(booking.getSlot().getStartTime(),
                booking.getSlot().getEndTime()).toMinutes();
        return Math.round(minutes / 60.0 * 10.0) / 10.0;
    }
}
