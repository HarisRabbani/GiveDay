package com.giveday.dto;

import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * A volunteer availability post as it appears in an organisation's discovery results.
 *
 * <p>Carries no residential address (only {@code locationLabel}, {@code postcodeArea} and
 * an approximate coordinate) and no contact details for the creator beyond their display
 * name via {@link VolunteerSummaryDto} — an organisation reaches a volunteer by inviting
 * them, never directly.
 */
public record AvailabilityPostCardResponse(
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
        Double distanceKm,
        LocalDate availableFrom,
        LocalDate availableTo,
        Set<Integer> weekdays,
        LocalTime earliestStartTime,
        LocalTime latestFinishTime,
        BudgetPreference budgetPreference,
        EnvironmentPreference environmentPreference,
        PhysicalPreference physicalPreference,
        String introduction,
        ContactPreference contactPreference,
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        List<String> skills) {
}
