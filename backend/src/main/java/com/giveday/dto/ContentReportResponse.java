package com.giveday.dto;

import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportStatus;

import java.time.Instant;
import java.util.UUID;

public record ContentReportResponse(
        UUID id,
        ReportEntityType entityType,
        UUID entityId,
        String reasonCode,
        String reasonLabel,
        String details,
        ReportStatus status,
        String adminNotes,
        Instant handledAt,
        Instant createdAt) {
}
