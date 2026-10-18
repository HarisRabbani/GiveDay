package com.giveday.dto;

import java.math.BigDecimal;
import java.util.UUID;

/** Enough about the owning organisation to render an opportunity card or detail header. */
public record OrganisationSummaryDto(
        UUID id,
        String name,
        String slug,
        boolean verified,
        UUID logoMediaId,
        BigDecimal ratingAverage,
        int ratingCount) {
}
