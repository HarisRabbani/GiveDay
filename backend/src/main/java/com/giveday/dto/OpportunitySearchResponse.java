package com.giveday.dto;

/**
 * A page of search results plus the location the search was actually centred on.
 *
 * <p>{@code resolvedLocation} is null when no location was given, or when the text could
 * not be resolved — in which case the search ran without a distance filter rather than
 * returning nothing, and the UI can say so.
 */
public record OpportunitySearchResponse(
        PageResponse<OpportunityCardResponse> results,
        ResolvedLocation resolvedLocation,
        boolean locationUnresolved) {

    public record ResolvedLocation(String name, double latitude, double longitude, int radiusKm) {
    }
}
