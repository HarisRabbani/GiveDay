package com.giveday.dto;

import com.giveday.domain.CostFilter;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.TimeOfDay;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

/**
 * The structured filter values behind a saved search. Deliberately shaped like
 * {@code OpportunitySearchCriteria} rather than a URL, so a saved search survives changes
 * to the search UI and can be replayed by the alert scheduler.
 */
public record SavedSearchRequest(
        @NotBlank @Size(max = 120) String name,
        @Size(max = 255) String textQuery,
        @Size(max = 120) String locationLabel,
        BigDecimal latitude,
        BigDecimal longitude,
        Integer radiusKm,
        LocalDate dateFrom,
        LocalDate dateTo,
        TimeOfDay timeOfDay,
        Integer groupSize,
        CostFilter costFilter,
        EnvironmentType environment,
        String physicalLevelCode,
        Boolean corporateFriendly,
        Boolean wheelchairAccessible,
        Boolean dbsRequired,
        Boolean remoteOnly,
        Integer minDurationMinutes,
        Integer maxDurationMinutes,
        Set<UUID> activityTypeIds,
        Set<UUID> causeTypeIds,
        boolean alertsEnabled) {
}
