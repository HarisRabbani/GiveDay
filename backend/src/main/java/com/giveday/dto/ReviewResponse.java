package com.giveday.dto;

import com.giveday.domain.ReviewDirection;
import com.giveday.domain.ReviewStatus;

import java.time.Instant;
import java.util.UUID;

/** One review, in either direction. */
public record ReviewResponse(
        UUID id,
        UUID bookingId,
        String bookingReference,
        ReviewDirection direction,
        UUID authorUserId,
        String authorDisplayName,
        UUID organisationId,
        String organisationName,
        UUID opportunityId,
        String opportunityTitle,
        UUID subjectUserId,
        String subjectDisplayName,
        Integer overallRating,
        Integer communicationRating,
        Integer organisationRating,
        Integer accuracyRating,
        Integer reliabilityRating,
        Integer preparednessRating,
        String comment,
        ReviewStatus status,
        Instant createdAt) {
}
