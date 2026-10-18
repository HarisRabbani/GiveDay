package com.giveday.api;

import com.giveday.domain.CostFilter;
import com.giveday.domain.EnvironmentType;
import com.giveday.domain.TimeOfDay;
import com.giveday.support.ApiException;
import com.giveday.dto.OpportunityCardResponse;
import com.giveday.dto.OpportunityMapPinResponse;
import com.giveday.dto.OpportunitySearchResponse;
import com.giveday.search.OpportunitySearchCriteria;
import com.giveday.search.OpportunitySearchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Public opportunity discovery: list, map and the homepage strip.
 */
@RestController
@RequestMapping("/api/opportunities")
@Tag(name = "Search", description = "Finding volunteering opportunities")
public class OpportunitySearchController {

    /** Comfortably larger than the United Kingdom, and small enough to stay meaningful. */
    private static final int MAX_RADIUS_KM = 1000;

    private final OpportunitySearchService searchService;

    public OpportunitySearchController(OpportunitySearchService searchService) {
        this.searchService = searchService;
    }

    @GetMapping("/search")
    @Operation(summary = "Search approved opportunities")
    public OpportunitySearchResponse search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) BigDecimal lat,
            @RequestParam(required = false) BigDecimal lng,
            @RequestParam(required = false) Integer radiusKm,
            @RequestParam(required = false) String bbox,
            @RequestParam(required = false) Boolean remote,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate beforeDate,
            @RequestParam(required = false) List<TimeOfDay> timeOfDay,
            @RequestParam(required = false) Integer groupSize,
            @RequestParam(required = false) List<UUID> activityTypeIds,
            @RequestParam(required = false) List<UUID> causeTypeIds,
            @RequestParam(required = false) List<CostFilter> cost,
            @RequestParam(required = false) Integer minDurationMinutes,
            @RequestParam(required = false) Integer maxDurationMinutes,
            @RequestParam(required = false) List<EnvironmentType> environment,
            @RequestParam(required = false) List<String> physicalLevel,
            @RequestParam(required = false) Boolean corporateFriendly,
            @RequestParam(required = false) Boolean wheelchairAccessible,
            @RequestParam(required = false) Boolean dbsRequired,
            @RequestParam(required = false) Boolean trainingRequired,
            @RequestParam(required = false) Integer maxMinimumAge,
            @RequestParam(required = false) List<String> skills,
            @RequestParam(required = false) Boolean hasSpaces,
            @RequestParam(required = false) Boolean noticeCompatible,
            @RequestParam(required = false) Boolean parking,
            @RequestParam(required = false) Boolean publicTransport,
            @RequestParam(required = false) OpportunitySearchCriteria.SortOrder sort,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "0") int pageSize) {

        OpportunitySearchCriteria criteria = build(q, location, lat, lng, radiusKm, bbox, remote,
                date, dateFrom, dateTo, beforeDate, timeOfDay, groupSize, activityTypeIds, causeTypeIds,
                cost, minDurationMinutes, maxDurationMinutes, environment, physicalLevel,
                corporateFriendly, wheelchairAccessible, dbsRequired, trainingRequired, maxMinimumAge,
                skills, hasSpaces, noticeCompatible, parking, publicTransport, sort);

        return searchService.search(criteria, page, pageSize);
    }

    @GetMapping("/map")
    @Operation(summary = "Map pins for the same filters")
    public List<OpportunityMapPinResponse> map(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) BigDecimal lat,
            @RequestParam(required = false) BigDecimal lng,
            @RequestParam(required = false) Integer radiusKm,
            @RequestParam(required = false) String bbox,
            @RequestParam(required = false) Boolean remote,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(required = false) List<TimeOfDay> timeOfDay,
            @RequestParam(required = false) Integer groupSize,
            @RequestParam(required = false) List<UUID> activityTypeIds,
            @RequestParam(required = false) List<UUID> causeTypeIds,
            @RequestParam(required = false) List<CostFilter> cost,
            @RequestParam(required = false) List<EnvironmentType> environment,
            @RequestParam(required = false) List<String> physicalLevel,
            @RequestParam(required = false) Boolean corporateFriendly,
            @RequestParam(required = false) Boolean wheelchairAccessible,
            @RequestParam(required = false) Boolean hasSpaces,
            @RequestParam(defaultValue = "300") int limit) {

        OpportunitySearchCriteria criteria = build(q, location, lat, lng, radiusKm, bbox, remote,
                null, dateFrom, dateTo, null, timeOfDay, groupSize, activityTypeIds, causeTypeIds,
                cost, null, null, environment, physicalLevel, corporateFriendly, wheelchairAccessible,
                null, null, null, null, hasSpaces, null, null, null,
                OpportunitySearchCriteria.SortOrder.SOONEST);

        return searchService.mapPins(criteria, limit);
    }

    @GetMapping("/by-organisation/{organisationId}")
    @Operation(summary = "The live opportunities of one organisation")
    public com.giveday.dto.PageResponse<OpportunityCardResponse> byOrganisation(
            @org.springframework.web.bind.annotation.PathVariable UUID organisationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "0") int pageSize) {
        return searchService.publicListForOrganisation(organisationId, page, pageSize);
    }

    @GetMapping("/featured")
    @Operation(summary = "A short list of soonest-starting opportunities for the homepage")
    public List<OpportunityCardResponse> featured(@RequestParam(defaultValue = "6") int limit) {
        return searchService.featured(limit);
    }

    /** Normalises the query string into the criteria the search engine consumes. */
    private OpportunitySearchCriteria build(
            String q, String location, BigDecimal lat, BigDecimal lng, Integer radiusKm, String bbox,
            Boolean remote, LocalDate date, LocalDate dateFrom, LocalDate dateTo, LocalDate beforeDate,
            List<TimeOfDay> timeOfDay, Integer groupSize, List<UUID> activityTypeIds,
            List<UUID> causeTypeIds, List<CostFilter> cost, Integer minDurationMinutes,
            Integer maxDurationMinutes, List<EnvironmentType> environment, List<String> physicalLevel,
            Boolean corporateFriendly, Boolean wheelchairAccessible, Boolean dbsRequired,
            Boolean trainingRequired, Integer maxMinimumAge, List<String> skills, Boolean hasSpaces,
            Boolean noticeCompatible, Boolean parking, Boolean publicTransport,
            OpportunitySearchCriteria.SortOrder sort) {

        validateGeo(lat, lng, radiusKm);

        // An exact date is shorthand for a single-day range; "before" caps the range.
        LocalDate from = date != null ? date : dateFrom;
        LocalDate to = date != null ? date : (beforeDate != null ? beforeDate : dateTo);

        return new OpportunitySearchCriteria(
                q, location, lat, lng, radiusKm,
                OpportunitySearchCriteria.BoundingBox.parse(bbox), remote,
                from, to, toSet(timeOfDay), minDurationMinutes, maxDurationMinutes,
                groupSize, toSet(activityTypeIds), toSet(causeTypeIds), toSet(cost),
                toSet(environment), toSet(physicalLevel), skills,
                corporateFriendly, wheelchairAccessible, dbsRequired, trainingRequired, maxMinimumAge,
                parking, publicTransport, hasSpaces, noticeCompatible, sort);
    }

    /**
     * Rejects coordinates and radii that cannot describe anywhere.
     *
     * <p>Left unchecked these silently behave as "matches nothing nearby", which looks
     * identical to a genuine empty result - so a client with a units bug or a swapped
     * lat/lng gets a plausible empty page instead of being told what is wrong. There is
     * no injection risk either way: every value is bound as a named parameter.
     */
    private void validateGeo(BigDecimal lat, BigDecimal lng, Integer radiusKm) {
        if (lat != null && (lat.compareTo(new BigDecimal("-90")) < 0
                || lat.compareTo(new BigDecimal("90")) > 0)) {
            throw ApiException.badRequest("search.latitude", "Latitude must be between -90 and 90");
        }
        if (lng != null && (lng.compareTo(new BigDecimal("-180")) < 0
                || lng.compareTo(new BigDecimal("180")) > 0)) {
            throw ApiException.badRequest("search.longitude", "Longitude must be between -180 and 180");
        }
        if (radiusKm != null && (radiusKm < 1 || radiusKm > MAX_RADIUS_KM)) {
            throw ApiException.badRequest("search.radius",
                    "Radius must be between 1 and " + MAX_RADIUS_KM + " km");
        }
    }

    private <T> Set<T> toSet(List<T> values) {
        return values == null || values.isEmpty() ? null : new LinkedHashSet<>(values);
    }
}
