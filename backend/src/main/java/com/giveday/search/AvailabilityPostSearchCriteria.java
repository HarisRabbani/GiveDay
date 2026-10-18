package com.giveday.search;

import com.giveday.domain.AvailabilityPostType;
import com.giveday.domain.BudgetPreference;
import com.giveday.domain.EnvironmentPreference;
import com.giveday.domain.PhysicalPreference;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Every filter an organisation can apply when browsing volunteer availability. All fields
 * are optional; a null or empty value means "do not filter on this".
 */
public record AvailabilityPostSearchCriteria(
        String textQuery,

        // Location. Explicit coordinates win over a typed location.
        String location,
        BigDecimal latitude,
        BigDecimal longitude,
        Integer radiusKm,

        LocalDate dateFrom,
        LocalDate dateTo,
        Set<Integer> weekdays,

        Integer minVolunteers,
        Integer maxVolunteers,

        Set<UUID> activityTypeIds,
        Set<UUID> causeTypeIds,
        List<String> skills,

        BudgetPreference budgetPreference,
        EnvironmentPreference environmentPreference,
        PhysicalPreference physicalPreference,

        LocalTime earliestStartBefore,
        LocalTime latestFinishAfter,
        AvailabilityPostType postType,

        SortOrder sort) {

    public enum SortOrder {
        /** The post whose availability starts soonest. */
        SOONEST,
        DISTANCE,
        NEWEST,
        GROUP_SIZE
    }

    public boolean hasCoordinates() {
        return latitude != null && longitude != null;
    }

    public SortOrder effectiveSort() {
        return sort == null ? SortOrder.SOONEST : sort;
    }
}
