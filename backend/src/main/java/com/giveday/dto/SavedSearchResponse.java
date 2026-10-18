package com.giveday.dto;

import com.giveday.domain.CostFilter;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.TimeOfDay;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record SavedSearchResponse(
        UUID id,
        String name,
        String textQuery,
        String locationLabel,
        BigDecimal latitude,
        BigDecimal longitude,
        Integer radiusKm,
        LocalDate dateFrom,
        LocalDate dateTo,
        TimeOfDay timeOfDay,
        Integer groupSize,
        CostFilter costFilter,
        EnvironmentType environment,
        PhysicalLevelDto physicalLevel,
        Boolean corporateFriendly,
        Boolean wheelchairAccessible,
        Boolean dbsRequired,
        Boolean remoteOnly,
        Integer minDurationMinutes,
        Integer maxDurationMinutes,
        List<ActivityTypeDto> activityTypes,
        List<CauseTypeDto> causeTypes,
        boolean alertsEnabled,
        Instant lastNotifiedAt,
        Instant createdAt,
        Instant updatedAt) {
}
