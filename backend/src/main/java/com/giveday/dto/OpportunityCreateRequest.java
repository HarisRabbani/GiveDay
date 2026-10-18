package com.giveday.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record OpportunityCreateRequest(
        @NotNull UUID organisationId,
        @Valid @NotNull OpportunityDetailsRequest details) {
}
