package com.giveday.dto;

import com.giveday.domain.WaitlistStatus;

import java.time.Instant;
import java.util.UUID;

public record WaitlistEntryResponse(
        UUID id,
        UUID slotId,
        VolunteerSummaryDto volunteer,
        int partySize,
        WaitlistStatus status,
        Instant notifiedAt,
        Instant createdAt) {
}
