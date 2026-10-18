package com.giveday.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

public record OpportunityUpdateRequest(
        @Valid @NotNull OpportunityDetailsRequest details) {
}
