package com.giveday.dto;

import com.giveday.domain.ReportEntityType;
import com.giveday.domain.ReportStatus;

import java.time.Instant;
import java.util.UUID;

/**
 * A report queue entry, including a resolved, human-readable summary of whatever was
 * reported so an administrator does not need a second screen to identify it.
 */
public record AdminReportResponse(
        UUID id,
        ReportEntityType entityType,
        UUID entityId,
        String reportedEntitySummary,
        String reasonCode,
        String reasonLabel,
        String details,
        String reporterDisplayName,
        ReportStatus status,
        String adminNotes,
        String handledByDisplayName,
        Instant handledAt,
        Instant createdAt) {
}
