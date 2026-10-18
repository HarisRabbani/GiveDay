package com.giveday.dto;

import com.giveday.domain.CostType;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.ScheduleType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Every structured field of an opportunity, shared by the create and update requests.
 * Business rules (cost/group-size consistency, remote/location consistency) are enforced
 * in {@code OpportunityService}, not here — they depend on more than one field at once.
 */
public record OpportunityDetailsRequest(
        @NotBlank @Size(max = 200) String title,
        @NotBlank @Size(max = 500) String summary,
        @NotBlank String description,
        String whatYouWillDo,
        String impactDescription,
        @NotEmpty Set<UUID> activityTypeIds,
        @NotEmpty Set<UUID> causeTypeIds,
        @Valid List<OpportunitySkillRequest> skills,
        boolean corporateFriendly,
        @NotNull ScheduleType scheduleType,
        @NotNull EnvironmentType environment,
        @NotBlank String physicalLevelCode,
        @Min(0) @Max(120) int minimumAge,
        boolean under18WithAdult,
        boolean dbsRequired,
        boolean trainingRequired,
        @Size(max = 1000) String trainingDetails,
        @Size(max = 1000) String equipmentProvided,
        @Size(max = 1000) String whatToBring,
        @Size(max = 1000) String whatWeProvide,
        @Size(max = 1000) String refreshmentsInfo,
        @Size(max = 500) String toiletsInfo,
        @Size(max = 1000) String accessibilityInfo,
        boolean wheelchairAccessible,
        @Size(max = 500) String parkingInfo,
        boolean parkingAvailable,
        @Size(max = 500) String publicTransportInfo,
        boolean publicTransportNearby,
        boolean weatherDependent,
        @Size(max = 1000) String expensesInfo,
        boolean expensesCovered,
        @NotNull CostType costType,
        BigDecimal costAmount,
        @Size(max = 500) String costDescription,
        @Min(1) int minGroupSize,
        @Min(1) int maxGroupSize,
        @Min(0) int minNoticeDays,
        boolean contactViaPlatform,
        @Size(max = 200) String venueName,
        @Size(max = 200) String addressLine1,
        @Size(max = 200) String addressLine2,
        @Size(max = 120) String city,
        @Size(max = 16) String postcode,
        BigDecimal latitude,
        BigDecimal longitude,
        boolean remote) {
}
