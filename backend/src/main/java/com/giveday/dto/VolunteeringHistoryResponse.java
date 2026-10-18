package com.giveday.dto;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/** One completed session, as it appears in a volunteer's history and VTO evidence. */
public record VolunteeringHistoryResponse(
        UUID bookingId,
        String reference,
        String organisationName,
        UUID organisationId,
        String opportunityTitle,
        UUID opportunityId,
        LocalDate date,
        LocalTime startTime,
        LocalTime endTime,
        int partySize,
        double hours,
        double totalVolunteerHours,
        String companyName,
        String teamName,
        boolean reviewed) {
}
