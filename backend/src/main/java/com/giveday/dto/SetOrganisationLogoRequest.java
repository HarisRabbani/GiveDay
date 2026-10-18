package com.giveday.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record SetOrganisationLogoRequest(@NotNull UUID mediaId) {
}
