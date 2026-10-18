package com.giveday.dto;

import java.time.LocalDate;
import java.util.UUID;

/** A completed booking the caller has not yet written a volunteer review for. */
public record PendingReviewResponse(
        UUID bookingId,
        String bookingReference,
        OpportunitySummaryDto opportunity,
        OrganisationSummaryDto organisation,
        LocalDate slotDate) {
}
