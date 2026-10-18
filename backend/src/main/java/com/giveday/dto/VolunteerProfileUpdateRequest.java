package com.giveday.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.Set;
import java.util.UUID;

/**
 * Everything a volunteer may change about themselves.
 *
 * <p>No precise address field exists by design. If coordinates are omitted the service
 * derives approximate ones from the town or postcode area.
 */
public record VolunteerProfileUpdateRequest(
        @NotBlank @Size(max = 120) String displayName,
        @Size(max = 40) String telephone,
        @Size(max = 120) String homeTown,
        @Size(max = 12) String postcodeArea,
        BigDecimal latitude,
        BigDecimal longitude,
        @NotNull @Min(1) @Max(500) Integer travelRadiusKm,
        @Size(max = 2000) String bio,
        @Size(max = 1000) String skills,
        @Size(max = 1000) String accessibilityNotes,
        boolean discoverable,
        boolean shareContactWithVerified,
        boolean participateInReputation,
        Set<UUID> activityTypeIds,
        Set<UUID> causeTypeIds) {
}
