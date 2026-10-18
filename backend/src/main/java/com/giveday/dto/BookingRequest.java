package com.giveday.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * A volunteer asking for a place on a date.
 *
 * <p>Only the organiser needs an account: {@code partySize} covers everyone coming, so a
 * workplace team does not have to register one by one.
 */
public record BookingRequest(
        @NotNull UUID opportunityId,
        @NotNull UUID slotId,
        @Min(1) int partySize,
        @Size(max = 200) String companyName,
        @Size(max = 200) String teamName,
        @Size(max = 2000) String volunteerMessage) {
}
