package com.giveday.dto;

import com.giveday.domain.OrganisationStatus;

import java.util.UUID;

/** The minimum an admin needs to judge an organisation while reviewing something it owns. */
public record AdminOrganisationRefResponse(
        UUID id,
        String name,
        OrganisationStatus status) {
}
