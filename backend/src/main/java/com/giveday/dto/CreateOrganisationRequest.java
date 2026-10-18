package com.giveday.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Minimal input to start a DRAFT organisation. Everything else is filled in via update. */
public record CreateOrganisationRequest(
        @NotBlank @Size(max = 200) String name,
        @Size(max = 4000) String description) {
}
