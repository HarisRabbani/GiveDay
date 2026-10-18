package com.giveday.dto;

import com.giveday.domain.AvailabilityPostStatus;
import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * Everything an administrator needs to decide on an availability post. Carries the
 * creator's display name only — never their email — matching the public volunteer profile.
 */
public record AdminAvailabilityPostResponse(
        UUID id,
        AvailabilityPostType postType,
        int volunteerCount,
        String locationLabel,
        String postcodeArea,
        BigDecimal latitude,
        BigDecimal longitude,
        int travelRadiusKm,
        LocalDate availableFrom,
        LocalDate availableTo,
        LocalTime earliestStartTime,
        LocalTime latestFinishTime,
        BudgetPreference budgetPreference,
        EnvironmentPreference environmentPreference,
        PhysicalPreference physicalPreference,
        String introduction,
        ContactPreference contactPreference,
        LocalDate expiresAt,
        AvailabilityPostStatus status,
        String moderationReason,
        Instant submittedAt,
        Instant approvedAt,
        String creatorDisplayName,
        Instant createdAt) {
}
