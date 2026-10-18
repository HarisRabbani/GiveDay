package com.giveday.dto;

/**
 * A page of availability post search results plus the location the search was actually
 * centred on, mirroring {@link OpportunitySearchResponse}.
 */
public record AvailabilityPostSearchResponse(
        PageResponse<AvailabilityPostCardResponse> results,
        ResolvedLocation resolvedLocation,
        boolean locationUnresolved) {

    public record ResolvedLocation(String name, double latitude, double longitude, int radiusKm) {
    }
}
