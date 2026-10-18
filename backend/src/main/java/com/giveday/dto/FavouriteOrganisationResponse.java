package com.giveday.dto;

import java.time.Instant;

/** One favourited organisation, with enough detail to render a card. */
public record FavouriteOrganisationResponse(
        PublicOrganisationResponse organisation,
        Instant favouritedAt) {
}
