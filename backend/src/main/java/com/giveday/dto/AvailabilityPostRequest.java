package com.giveday.dto;

import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.ContactPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Every structured field of a volunteer availability post, shared by the create and
 * update requests. Cross-field rules (date ordering, team size, radius, expiry) are
 * enforced in {@code AvailabilityPostService}, not here.
 */
public record AvailabilityPostRequest(
        @NotNull AvailabilityPostType postType,
        @Size(max = 200) String companyName,
        @Size(max = 200) String teamName,
        @Min(1) int volunteerCount,
        @NotBlank @Size(max = 120) String locationLabel,
        @Size(max = 12) String postcodeArea,
        BigDecimal latitude,
        BigDecimal longitude,
        @Min(1) @Max(500) int travelRadiusKm,
        @NotNull LocalDate availableFrom,
        @NotNull LocalDate availableTo,
        @NotEmpty Set<Integer> weekdays,
        LocalTime earliestStartTime,
        LocalTime latestFinishTime,
        @Size(max = 1000) String transportNotes,
        @NotNull BudgetPreference budgetPreference,
        @NotNull EnvironmentPreference environmentPreference,
        @NotNull PhysicalPreference physicalPreference,
        @Size(max = 2000) String introduction,
        @NotNull ContactPreference contactPreference,
        @NotNull LocalDate expiresAt,
        @NotEmpty Set<UUID> activityTypeIds,
        Set<UUID> causeTypeIds,
        List<@NotBlank @Size(max = 120) String> skills) {
}
