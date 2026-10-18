package com.giveday.dto;

import com.giveday.domain.BookingStatus;

import java.time.Instant;
import java.util.UUID;

/** A booking as shown to the volunteer or the organisation. */
public record BookingResponse(
        UUID id,
        String reference,
        BookingStatus status,
        OpportunitySummaryDto opportunity,
        OrganisationSummaryDto organisation,
        OpportunitySlotResponse slot,
        VolunteerSummaryDto organiser,
        int partySize,
        String companyName,
        String teamName,
        String volunteerMessage,
        String organisationResponse,
        String cancellationReason,
        double hours,
        boolean canWithdraw,
        boolean canCancel,
        boolean canAccept,
        boolean canDecline,
        boolean canComplete,
        boolean canReview,
        UUID conversationId,
        Instant requestedAt,
        Instant acceptedAt,
        Instant declinedAt,
        Instant withdrawnAt,
        Instant cancelledAt,
        Instant completedAt) {
}
