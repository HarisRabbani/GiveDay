package com.giveday.dto;

import java.util.UUID;

/** Just enough about an opportunity to label a booking, message or invitation. */
public record OpportunitySummaryDto(
        UUID id,
        String title,
        String summary,
        String city,
        String postcode,
        String venueName,
        boolean remote,
        UUID primaryImageMediaId) {
}
