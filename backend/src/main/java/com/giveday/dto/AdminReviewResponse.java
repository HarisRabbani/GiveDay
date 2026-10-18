package com.giveday.dto;

import com.giveday.domain.ReviewDirection;
import com.giveday.domain.ReviewStatus;

import java.time.Instant;
import java.util.UUID;

public record AdminReviewResponse(
        UUID id,
        UUID bookingId,
        ReviewDirection direction,
        String authorDisplayName,
        String organisationName,
        String opportunityTitle,
        String subjectDisplayName,
        Integer overallRating,
        Integer communicationRating,
        Integer organisationRating,
        Integer accuracyRating,
        Integer reliabilityRating,
        Integer preparednessRating,
        String comment,
        ReviewStatus status,
        String moderationReason,
        boolean reported,
        Instant createdAt) {
}
