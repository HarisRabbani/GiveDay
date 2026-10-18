package com.giveday.dto;

import com.giveday.domain.ReviewDirection;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * A review of one side of a completed booking.
 *
 * <p>Which rating fields are required depends on {@code direction}: a volunteer reviewing
 * an organisation gives overall/communication/organisation/accuracy, while an organisation
 * reviewing a volunteer gives communication/reliability/preparedness. That cross-field rule
 * cannot be expressed with bean validation alone, so {@code ReviewService} checks it.
 */
public record ReviewRequest(
        @NotNull UUID bookingId,
        @NotNull ReviewDirection direction,
        Integer overallRating,
        Integer communicationRating,
        Integer organisationRating,
        Integer accuracyRating,
        Integer reliabilityRating,
        Integer preparednessRating,
        @Size(max = 4000) String comment) {
}
