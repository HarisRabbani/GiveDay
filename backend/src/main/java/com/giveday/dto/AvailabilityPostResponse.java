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
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Everything about a volunteer's availability post.
 *
 * <p>{@code creator} carries a display name only ({@link VolunteerSummaryDto}) — this
 * response is returned to the owner, a verified organisation member and a platform admin
 * alike, and none of them is ever shown the creator's email or telephone.
 */
public record AvailabilityPostResponse(
        UUID id,
        VolunteerSummaryDto creator,
        AvailabilityPostType postType,
        String companyName,
        String teamName,
        int volunteerCount,
        String locationLabel,
        String postcodeArea,
        BigDecimal latitude,
        BigDecimal longitude,
        int travelRadiusKm,
        LocalDate availableFrom,
        LocalDate availableTo,
        Set<Integer> weekdays,
        LocalTime earliestStartTime,
        LocalTime latestFinishTime,
        String transportNotes,
        BudgetPreference budgetPreference,
        EnvironmentPreference environmentPreference,
        PhysicalPreference physicalPreference,
        String introduction,
        ContactPreference contactPreference,
        LocalDate expiresAt,
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        List<String> skills,
        AvailabilityPostStatus status,
        String moderationReason,
        Instant submittedAt,
        Instant approvedAt,
        Instant createdAt,
        Instant updatedAt) {
}
