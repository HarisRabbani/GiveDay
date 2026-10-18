package com.giveday.search;

import com.giveday.domain.CostFilter;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.TimeOfDay;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Every filter the opportunity search understands.
 *
 * <p>All fields are optional; a null or empty value means "do not filter on this". The
 * criteria object is deliberately a plain record so the same shape can be produced by the
 * public search endpoint, by a saved search, and by the saved-search alert job.
 */
public record OpportunitySearchCriteria(
        String textQuery,

        // Location. Explicit coordinates win over a typed location; a viewport wins over a radius.
        String location,
        BigDecimal latitude,
        BigDecimal longitude,
        Integer radiusKm,
        BoundingBox viewport,
        Boolean remote,

        // Dates and times, matched against real open slots.
        LocalDate dateFrom,
        LocalDate dateTo,
        Set<TimeOfDay> timesOfDay,
        Integer minDurationMinutes,
        Integer maxDurationMinutes,

        Integer groupSize,
        Set<UUID> activityTypeIds,
        Set<UUID> causeTypeIds,
        Set<CostFilter> costs,
        Set<EnvironmentType> environments,
        Set<String> physicalLevels,
        List<String> skills,

        Boolean corporateFriendly,
        Boolean wheelchairAccessible,
        Boolean dbsRequired,
        Boolean trainingRequired,
        Integer maxMinimumAge,
        Boolean parking,
        Boolean publicTransport,

        Boolean hasSpaces,
        Boolean noticeCompatible,

        SortOrder sort) {

    /** A map viewport, used by the "search this area" interaction. */
    public record BoundingBox(double minLongitude, double minLatitude,
                              double maxLongitude, double maxLatitude) {

        /** Parses the {@code minLng,minLat,maxLng,maxLat} form used on the query string. */
        public static BoundingBox parse(String raw) {
            if (raw == null || raw.isBlank()) {
                return null;
            }
            String[] parts = raw.split(",");
            if (parts.length != 4) {
                throw com.giveday.support.ApiException.badRequest("search.invalid_bbox",
                        "A map area must be given as minLng,minLat,maxLng,maxLat");
            }
            try {
                double minLng = Double.parseDouble(parts[0].trim());
                double minLat = Double.parseDouble(parts[1].trim());
                double maxLng = Double.parseDouble(parts[2].trim());
                double maxLat = Double.parseDouble(parts[3].trim());
                return new BoundingBox(Math.min(minLng, maxLng), Math.min(minLat, maxLat),
                        Math.max(minLng, maxLng), Math.max(minLat, maxLat));
            } catch (NumberFormatException e) {
                throw com.giveday.support.ApiException.badRequest("search.invalid_bbox",
                        "A map area must be given as four numbers");
            }
        }
    }

    public enum SortOrder {
        /** The opportunity whose next open date comes first. */
        SOONEST,
        DISTANCE,
        NEWEST,
        RATING,
        /** Best match for the text query; only meaningful when one was given. */
        RELEVANCE
    }

    public boolean hasCoordinates() {
        return latitude != null && longitude != null;
    }

    /**
     * The sort actually applied.
     *
     * <p>When the caller says nothing, a text query implies they want the best match first —
     * ordering "beach clean" results by whichever happens to run soonest buries the obvious
     * answers. Without a text query there is no relevance to sort by, so the soonest date
     * remains the default.
     *
     * <p>{@code RELEVANCE} asked for without a text query degrades to {@code SOONEST} rather
     * than failing: there is nothing to rank against, and refusing a harmless combination
     * would be unhelpful.
     */
    public SortOrder effectiveSort() {
        boolean hasText = textQuery != null && !textQuery.isBlank();
        if (sort == null) {
            return hasText ? SortOrder.RELEVANCE : SortOrder.SOONEST;
        }
        if (sort == SortOrder.RELEVANCE && !hasText) {
            return SortOrder.SOONEST;
        }
        return sort;
    }
}
