package com.giveday.dto;

import com.giveday.domain.InvitationStatus;

import java.time.Instant;
import java.util.UUID;

/** An invitation as seen by the organisation that sent it or the volunteer who received it. */
public record InvitationResponse(
        UUID id,
        OrganisationSummaryDto organisation,
        OpportunitySummaryDto opportunity,
        UUID slotId,
        UUID availabilityPostId,
        VolunteerSummaryDto invitedBy,
        VolunteerSummaryDto recipient,
        String message,
        InvitationStatus status,
        UUID conversationId,
        UUID bookingId,
        Instant expiresAt,
        Instant respondedAt,
        Instant createdAt) {
}
